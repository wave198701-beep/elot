// 异常检测（M2-2）：某天的指标和前一天、上周同一天比，变化超过阈值就标出来；没有数据也明确标出。
// 纯函数：输入每天的指标值，输出每个指标的判断和中文说明。阈值可按指标调整。
import type { MetricDefinition } from "./metrics.js";

export type AnomalyLevel = "ok" | "warn" | "alert" | "missing" | "low_base";

export interface AnomalyThreshold {
  /** 变化幅度（%）达到多少标黄。 */
  warnPct: number;
  /** 变化幅度（%）达到多少标红。 */
  alertPct: number;
  /** 对比的基数小于多少时不判断（样本太小，波动没有意义）。 */
  minBase: number;
}

export const DEFAULT_THRESHOLD: AnomalyThreshold = { warnPct: 20, alertPct: 40, minBase: 0 };

/** 按指标的默认阈值：计数类基数太小时不判断；比率类波动大，阈值放宽。 */
export const METRIC_THRESHOLDS: Readonly<Record<string, AnomalyThreshold>> = {
  visitors: { warnPct: 20, alertPct: 40, minBase: 50 },
  pageViews: { warnPct: 25, alertPct: 50, minBase: 100 },
  payAmount: { warnPct: 25, alertPct: 50, minBase: 100 },
  payBuyers: { warnPct: 25, alertPct: 50, minBase: 5 },
  payItems: { warnPct: 25, alertPct: 50, minBase: 5 },
  conversionRate: { warnPct: 25, alertPct: 50, minBase: 0.1 },
  avgOrderValue: { warnPct: 25, alertPct: 50, minBase: 1 },
  orderCount: { warnPct: 25, alertPct: 50, minBase: 5 },
  orderAmount: { warnPct: 25, alertPct: 50, minBase: 100 },
  refundOrderRate: { warnPct: 50, alertPct: 100, minBase: 1 },
};

export interface Comparison {
  date: string;
  value: number | null;
  /** 相对变化（%），保留一位小数；算不出为 null。 */
  changePct: number | null;
}

export interface AnomalyFinding {
  metricId: string;
  label: string;
  unit: string;
  date: string;
  value: number | null;
  previousDay: Comparison;
  lastWeek: Comparison;
  level: AnomalyLevel;
  /** 变化方向对经营是好是坏（按指标方向）；没有变化或无法判断为 null。 */
  good: boolean | null;
  /** 给人看的一句话。 */
  summary: string;
}

const LEVEL_ORDER: Record<AnomalyLevel, number> = {
  alert: 0,
  missing: 1,
  warn: 2,
  low_base: 3,
  ok: 4,
};

export function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function compare(value: number | null, base: number | null, date: string): Comparison {
  if (value == null || base == null || base === 0) return { date, value: base, changePct: null };
  return {
    date,
    value: base,
    changePct: Math.round(((value - base) / Math.abs(base)) * 1000) / 10,
  };
}

const fmt = (value: number, unit: string) =>
  unit === "%" ? `${value}%` : unit === "元" ? `${value} 元` : `${value} ${unit}`;
const pct = (n: number) => `${n > 0 ? "+" : ""}${n}%`;

/** 判断一个指标在某天是否异常。values：日期 → 值（缺数据的日期可以不放或放 null）。 */
export function detectAnomaly(
  metric: Pick<MetricDefinition, "id" | "label" | "unit" | "direction">,
  values: ReadonlyMap<string, number | null>,
  date: string,
  threshold: AnomalyThreshold = METRIC_THRESHOLDS[metric.id] ?? DEFAULT_THRESHOLD,
): AnomalyFinding {
  const value = values.get(date) ?? null;
  const prevDate = shiftDate(date, -1);
  const weekDate = shiftDate(date, -7);
  const previousDay = compare(value, values.get(prevDate) ?? null, prevDate);
  const lastWeek = compare(value, values.get(weekDate) ?? null, weekDate);
  const base = {
    metricId: metric.id,
    label: metric.label,
    unit: metric.unit,
    date,
    value,
    previousDay,
    lastWeek,
  };

  if (value == null) {
    return { ...base, level: "missing", good: null, summary: `${metric.label}：${date} 没有数据` };
  }
  const bases = [previousDay.value, lastWeek.value].filter((v): v is number => v != null);
  if (bases.length === 0) {
    return {
      ...base,
      level: "ok",
      good: null,
      summary: `${metric.label} ${fmt(value, metric.unit)}（没有可对比的前一天或上周同日数据）`,
    };
  }
  if (Math.max(...bases.map(Math.abs)) < threshold.minBase && Math.abs(value) < threshold.minBase) {
    return {
      ...base,
      level: "low_base",
      good: null,
      summary: `${metric.label} ${fmt(value, metric.unit)}（数量太少，不判断涨跌）`,
    };
  }
  // 取变化幅度更大的那个对比来定级。
  const changes = [previousDay, lastWeek].filter((c) => c.changePct != null);
  const main = changes.sort((a, b) => Math.abs(b.changePct!) - Math.abs(a.changePct!))[0];
  const change = main?.changePct ?? 0;
  const magnitude = Math.abs(change);
  const level: AnomalyLevel =
    magnitude >= threshold.alertPct ? "alert" : magnitude >= threshold.warnPct ? "warn" : "ok";
  const good =
    change === 0 || metric.direction === "neutral"
      ? null
      : change > 0 === (metric.direction === "up_good");
  const parts = [
    previousDay.changePct != null ? `比前一天 ${pct(previousDay.changePct)}` : null,
    lastWeek.changePct != null ? `比上周同日 ${pct(lastWeek.changePct)}` : null,
  ].filter(Boolean);
  const tag =
    level === "ok"
      ? ""
      : good === false
        ? "（异常下滑）"
        : good === true
          ? "（明显上升）"
          : "（明显变化）";
  return {
    ...base,
    level,
    good,
    summary: `${metric.label} ${fmt(value, metric.unit)}，${parts.join("，")}${tag}`,
  };
}

/** 按严重程度排序：标红 → 缺数据 → 标黄 → 样本太小 → 正常；同级里不好的在前。 */
export function sortFindings(findings: readonly AnomalyFinding[]): AnomalyFinding[] {
  return [...findings].sort(
    (a, b) =>
      LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] ||
      Number(a.good !== false) - Number(b.good !== false),
  );
}
