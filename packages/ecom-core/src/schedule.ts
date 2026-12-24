// 定时与补跑（M2-5）：每天到点（北京时间）生成前一天的日报；电脑关着错过的，开机后补跑最近几天。
// 纯函数：只算「现在该生成哪些日期」，不读写文件、不开定时器。
import { z } from "zod";
import { ALERT_RULE_LABELS, type AlertRuleId, type AlertSettings } from "./alerts.js";
import { shiftDate } from "./anomaly.js";
import { beijingDay } from "./metrics.js";

export interface ScheduleSettings {
  /** 是否每天自动生成日报。 */
  enabled: boolean;
  /** 每天几点生成（北京时间，HH:mm）。 */
  time: string;
}

export const DEFAULT_SCHEDULE: ScheduleSettings = { enabled: false, time: "09:00" };
/** 最多补跑几天。 */
export const MAX_CATCH_UP_DAYS = 7;

export const scheduleTimeRe = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 北京时间的「HH:mm」。 */
export function beijingTime(now: Date): string {
  return new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(11, 16);
}

/**
 * 该生成日报的日期（从旧到新）。
 * - 到点后（含）最新一份是昨天；没到点是前天。
 * - lastRunDate 是上次自动生成的日报日期；没有（刚打开开关）时只生成最新一份，不往回补。
 * - 已经有日报文件的日期跳过（手动生成过的不覆盖）。
 */
export function dueReportDates(input: {
  now: Date;
  settings: ScheduleSettings;
  lastRunDate?: string;
  existingDates: ReadonlySet<string>;
  maxCatchUp?: number;
}): string[] {
  if (!input.settings.enabled || !scheduleTimeRe.test(input.settings.time)) return [];
  const latest = beijingDay(input.now, beijingTime(input.now) >= input.settings.time ? -1 : -2);
  const max = input.maxCatchUp ?? MAX_CATCH_UP_DAYS;
  let start = shiftDate(latest, -(max - 1));
  if (input.lastRunDate === undefined) start = latest;
  else if (shiftDate(input.lastRunDate, 1) > start) start = shiftDate(input.lastRunDate, 1);
  const dates: string[] = [];
  for (let day = start; day <= latest; day = shiftDate(day, 1)) {
    if (!input.existingDates.has(day)) dates.push(day);
  }
  return dates;
}

/** 界面能改的自动化设置。 */
export interface AutomationSettings {
  schedule: ScheduleSettings;
  alerts: AlertSettings;
}

const ruleIds = Object.keys(ALERT_RULE_LABELS) as [AlertRuleId, ...AlertRuleId[]];

/** 界面改设置时传的部分字段（也用来校验存下来的文件）。 */
export const automationPatchSchema = z.object({
  schedule: z
    .object({ enabled: z.boolean(), time: z.string().regex(scheduleTimeRe) })
    .partial()
    .optional(),
  alerts: z
    .object({
      lowStock: z.number().int().min(0).max(1_000_000),
      priceDropPct: z.number().min(1).max(100),
      disabled: z.array(z.enum(ruleIds)).max(ruleIds.length),
    })
    .partial()
    .optional(),
});
