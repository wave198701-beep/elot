// 指标口径表（M2-1）：每个指标的定义、单位、来源数据、多天怎么合并。AI 和日报只能引用这里的指标。
// 计算是纯函数：输入数据库按天汇总的结果（DailyTotals），输出每天的值和整段时间的合计。
import type { Provenance } from "./provenance.js";

export type MetricUnit = "人" | "次" | "元" | "件" | "单" | "%";
/** 数值变大是好事（访客）、是坏事（退款占比），还是无所谓。异常检测和告警按它判断方向。 */
export type MetricDirection = "up_good" | "down_good" | "neutral";

export interface MetricDefinition {
  id: string;
  label: string;
  unit: MetricUnit;
  /** 统计口径，给人和 AI 看。 */
  definition: string;
  /** 从哪个数据集算。 */
  dataset: "shop_daily" | "orders";
  /** 数据从哪里来（导入的表、采集的页面）。 */
  sources: string;
  direction: MetricDirection;
  /** 小数位数。 */
  digits: number;
}

export const METRICS: readonly MetricDefinition[] = [
  {
    id: "visitors",
    label: "访客数",
    unit: "人",
    definition:
      "当天进入店铺任一页面的去重人数（平台口径）。多天合计为各天相加（同一人跨天会重复计）。",
    dataset: "shop_daily",
    sources: "生意参谋核心指标采集；导入的店铺日报「访客数」列",
    direction: "up_good",
    digits: 0,
  },
  {
    id: "pageViews",
    label: "浏览量",
    unit: "次",
    definition: "当天店铺页面被浏览的次数（平台口径）。多天合计为各天相加。",
    dataset: "shop_daily",
    sources: "生意参谋核心指标采集；导入的店铺日报「浏览量」列",
    direction: "up_good",
    digits: 0,
  },
  {
    id: "payAmount",
    label: "支付金额",
    unit: "元",
    definition: "当天买家实际支付的金额合计，含运费，未扣退款（平台口径）。多天合计为各天相加。",
    dataset: "shop_daily",
    sources: "生意参谋核心指标采集；导入的店铺日报「支付金额」列",
    direction: "up_good",
    digits: 2,
  },
  {
    id: "payBuyers",
    label: "支付买家数",
    unit: "人",
    definition: "当天完成支付的去重买家数（平台口径）。多天合计为各天相加。",
    dataset: "shop_daily",
    sources: "生意参谋核心指标采集；导入的店铺日报「支付买家数」列",
    direction: "up_good",
    digits: 0,
  },
  {
    id: "payItems",
    label: "支付件数",
    unit: "件",
    definition: "当天支付的商品件数（平台口径）。多天合计为各天相加。",
    dataset: "shop_daily",
    sources: "生意参谋核心指标采集；导入的店铺日报「支付件数」列",
    direction: "up_good",
    digits: 0,
  },
  {
    id: "conversionRate",
    label: "支付转化率",
    unit: "%",
    definition:
      "支付买家数 ÷ 访客数 × 100。当天有平台给出的值时用平台值；多天时用合计的支付买家数 ÷ 合计访客数。",
    dataset: "shop_daily",
    sources: "生意参谋核心指标采集；导入的店铺日报；或由支付买家数和访客数算出",
    direction: "up_good",
    digits: 2,
  },
  {
    id: "avgOrderValue",
    label: "客单价",
    unit: "元",
    definition:
      "支付金额 ÷ 支付买家数。当天有平台给出的值时用平台值；多天时用合计的支付金额 ÷ 合计支付买家数。",
    dataset: "shop_daily",
    sources: "生意参谋核心指标采集；导入的店铺日报；或由支付金额和支付买家数算出",
    direction: "up_good",
    digits: 2,
  },
  {
    id: "orderCount",
    label: "订单数",
    unit: "单",
    definition: "按下单日期（北京时间）统计的订单条数，来自导入的订单表。多天合计为各天相加。",
    dataset: "orders",
    sources: "导入的订单表",
    direction: "up_good",
    digits: 0,
  },
  {
    id: "orderAmount",
    label: "订单实付金额",
    unit: "元",
    definition:
      "按下单日期统计的订单实付金额合计，来自导入的订单表（和平台「支付金额」口径不同：按下单日而不是支付日）。",
    dataset: "orders",
    sources: "导入的订单表「实付金额」列",
    direction: "up_good",
    digits: 2,
  },
  {
    id: "refundOrderRate",
    label: "退款订单占比",
    unit: "%",
    definition:
      "订单状态里含「退款」的订单数 ÷ 订单数 × 100，按下单日期统计。没有「订单状态」列时算不出。",
    dataset: "orders",
    sources: "导入的订单表「订单状态」列",
    direction: "down_good",
    digits: 2,
  },
];

export const METRIC_IDS = METRICS.map((m) => m.id) as [string, ...string[]];

export function metricById(id: string): MetricDefinition | undefined {
  return METRICS.find((m) => m.id === id);
}

/** 数据库按天汇总的结果（一店一天一行）。 */
export interface DailyTotals {
  shopId: string;
  date: string;
  /** 这一天这个数据集有几条数据（订单数）。 */
  count: number;
  /** 各数值字段的合计；这一天没有任何一条带这个字段时为 null。 */
  sums: Record<string, number | null>;
  /** 满足筛选条件的条数（订单状态含「退款」）；没有状态列时为 null。 */
  matched: number | null;
  sources: Provenance[];
}

/** 每个数据集需要数据库汇总哪些字段。 */
export const METRIC_TOTALS_QUERIES = {
  shop_daily: {
    sumFields: [
      "visitors",
      "pageViews",
      "payAmount",
      "payBuyers",
      "payItems",
      "conversionRate",
      "avgOrderValue",
    ],
    countContains: null,
  },
  orders: { sumFields: ["paidAmount"], countContains: { field: "status", text: "退款" } },
} as const;

const round = (value: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};
const ratio = (num: number | null | undefined, den: number | null | undefined, scale = 1) =>
  num == null || den == null || den === 0 ? null : (num / den) * scale;

/** 一天的指标值；算不出为 null。 */
export function dailyMetricValue(metric: MetricDefinition, day: DailyTotals): number | null {
  const s = day.sums;
  let value: number | null;
  switch (metric.id) {
    case "conversionRate":
      value = s.conversionRate ?? ratio(s.payBuyers, s.visitors, 100);
      break;
    case "avgOrderValue":
      value = s.avgOrderValue ?? ratio(s.payAmount, s.payBuyers);
      break;
    case "orderCount":
      value = day.count;
      break;
    case "orderAmount":
      value = s.paidAmount ?? null;
      break;
    case "refundOrderRate":
      value = day.matched == null ? null : ratio(day.matched, day.count, 100);
      break;
    default:
      value = s[metric.id] ?? null;
  }
  return value == null ? null : round(value, metric.digits);
}

/** 一段时间的合计（同一店铺的多天）。比率类用合计的分子 ÷ 合计的分母；分母缺失时用各天平均。 */
export function periodMetricValue(
  metric: MetricDefinition,
  days: readonly DailyTotals[],
): number | null {
  if (days.length === 0) return null;
  const total = (pick: (d: DailyTotals) => number | null | undefined) => {
    let sum = 0;
    let seen = false;
    for (const d of days) {
      const v = pick(d);
      if (v != null) {
        sum += v;
        seen = true;
      }
    }
    return seen ? sum : null;
  };
  const mean = () => {
    const values = days
      .map((d) => dailyMetricValue(metric, d))
      .filter((v): v is number => v != null);
    return values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
  };
  let value: number | null;
  switch (metric.id) {
    case "conversionRate":
      value =
        ratio(
          total((d) => d.sums.payBuyers),
          total((d) => d.sums.visitors),
          100,
        ) ?? mean();
      break;
    case "avgOrderValue":
      value =
        ratio(
          total((d) => d.sums.payAmount),
          total((d) => d.sums.payBuyers),
        ) ?? mean();
      break;
    case "refundOrderRate": {
      const withStatus = days.filter((d) => d.matched != null);
      value =
        withStatus.length === 0
          ? null
          : ratio(
              withStatus.reduce((a, d) => a + (d.matched ?? 0), 0),
              withStatus.reduce((a, d) => a + d.count, 0),
              100,
            );
      break;
    }
    default:
      value = total((d) => dailyMetricValue(metric, d));
  }
  return value == null ? null : round(value, metric.digits);
}

/** from～to（含）之间的每一天，YYYY-MM-DD。最多 400 天。 */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let t = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  while (t <= end && out.length < 400) {
    out.push(new Date(t).toISOString().slice(0, 10));
    t += 86_400_000;
  }
  return out;
}

/** 北京时间的日期，offsetDays 为相对天数（-1 = 昨天）。 */
export function beijingDay(now: Date, offsetDays = 0): string {
  return new Date(now.getTime() + 8 * 3_600_000 + offsetDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
}
