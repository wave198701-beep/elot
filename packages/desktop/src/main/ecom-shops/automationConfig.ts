// 自动化设置（M2-5）：定时生成日报、告警阈值，存在 <数据目录>/ecom/automation.json。
// 文件坏了或字段不对时用默认值，不让程序起不来。
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  type AlertSettings,
  type AutomationSettings,
  DEFAULT_ALERT_SETTINGS,
  DEFAULT_SCHEDULE,
  automationPatchSchema,
} from "@ecom/core";

interface StoredAutomation extends AutomationSettings {
  /** 上次自动生成的日报日期。 */
  lastRunDate?: string;
}

export class AutomationError extends Error {}

export function createAutomationConfig(options: { dataDir(): string }) {
  const file = () => join(options.dataDir(), "ecom", "automation.json");
  let cache: StoredAutomation | null = null;

  async function load(): Promise<StoredAutomation> {
    if (cache) return cache;
    let raw: unknown = {};
    try {
      raw = JSON.parse(await readFile(file(), "utf8"));
    } catch {
      raw = {};
    }
    const parsed = automationPatchSchema.safeParse(raw);
    const value = parsed.success ? parsed.data : {};
    const lastRunDate =
      typeof (raw as { lastRunDate?: unknown })?.lastRunDate === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test((raw as { lastRunDate: string }).lastRunDate)
        ? (raw as { lastRunDate: string }).lastRunDate
        : undefined;
    cache = {
      schedule: { ...DEFAULT_SCHEDULE, ...value.schedule },
      alerts: { ...DEFAULT_ALERT_SETTINGS, ...value.alerts },
      ...(lastRunDate ? { lastRunDate } : {}),
    };
    return cache;
  }

  async function save(next: StoredAutomation): Promise<void> {
    await mkdir(dirname(file()), { recursive: true });
    const tmp = `${file()}.tmp`;
    await writeFile(tmp, JSON.stringify(next, null, 2), "utf8");
    await rename(tmp, file());
    cache = next;
  }

  return {
    async get(): Promise<AutomationSettings> {
      const { lastRunDate: _ignored, ...settings } = await load();
      return settings;
    },
    /** 改一部分设置（界面调用）。 */
    async update(patch: unknown): Promise<AutomationSettings> {
      const parsed = automationPatchSchema.safeParse(patch);
      if (!parsed.success)
        throw new AutomationError("设置格式不对：时间要写成 09:00，阈值要是 0 以上的数字");
      const current = await load();
      const next: StoredAutomation = {
        ...current,
        schedule: { ...current.schedule, ...parsed.data.schedule },
        alerts: { ...current.alerts, ...parsed.data.alerts },
      };
      // 刚打开定时：从现在起算，不补以前的。
      if (!current.schedule.enabled && next.schedule.enabled) delete next.lastRunDate;
      await save(next);
      const { lastRunDate: _ignored, ...settings } = next;
      return settings;
    },
    async lastRunDate(): Promise<string | undefined> {
      return (await load()).lastRunDate;
    },
    async setLastRunDate(date: string): Promise<void> {
      await save({ ...(await load()), lastRunDate: date });
    },
    /** 同步读取当前告警设置（给 AI 工具用；还没读过文件时用默认值）。 */
    alertSettingsSync(): AlertSettings {
      return cache?.alerts ?? DEFAULT_ALERT_SETTINGS;
    },
  };
}
