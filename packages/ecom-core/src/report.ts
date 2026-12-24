// 日报（M2-4）：多店汇总 + 单店明细 + 告警 + 缺数据 + 来源。数字全部按规则算，不经过 AI；
// AI 在这份日报之上写分析（工具 ecom_daily_report），每个结论都能对回这里的数字和来源。
import type { Alert } from "./alerts.js";
import { type AnomalyFinding, detectAnomaly, shiftDate, sortFindings } from "./anomaly.js";
import type { MetricDefinition } from "./metrics.js";

/** 多店汇总里能直接相加的指标。 */
export const REPORT_SUMMARY_METRICS = [
  "visitors",
  "payAmount",
  "payBuyers",
  "orderCount",
  "orderAmount",
] as const;

export interface ReportShopInput {
  shopId: string;
  shopName: string;
  /** 指标 → 日期 → 值（含 date 和前 7 天）。 */
  metrics: ReadonlyMap<string, ReadonlyMap<string, number | null>>;
  sources: readonly string[];
}

export interface ReportSummaryRow {
  metricId: string;
  label: string;
  unit: string;
  value: number | null;
  previousDay: number | null;
  changePct: number | null;
  /** 有数据的店铺数 / 店铺总数。 */
  shopsWithData: number;
}

export interface ReportShop {
  shopId: string;
  shopName: string;
  hasData: boolean;
  findings: AnomalyFinding[];
  alerts: Alert[];
  sources: string[];
}

export interface DailyReport {
  version: 1;
  date: string;
  generatedAt: string;
  shopCount: number;
  summary: ReportSummaryRow[];
  alertCount: { alert: number; warn: number };
  shops: ReportShop[];
  /** 没有任何数据的店铺名。 */
  shopsWithoutData: string[];
}

const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;

export function buildDailyReport(input: {
  date: string;
  generatedAt: string;
  defs: readonly MetricDefinition[];
  shops: readonly ReportShopInput[];
  alerts: readonly Alert[];
}): DailyReport {
  const prev = shiftDate(input.date, -1);
  const summary: ReportSummaryRow[] = [];
  for (const id of REPORT_SUMMARY_METRICS) {
    const def = input.defs.find((d) => d.id === id);
    if (!def) continue;
    let value: number | null = null;
    let previous: number | null = null;
    let shopsWithData = 0;
    for (const shop of input.shops) {
      const series = shop.metrics.get(id);
      const today = series?.get(input.date);
      const before = series?.get(prev);
      if (today != null) {
        value = (value ?? 0) + today;
        shopsWithData += 1;
      }
      if (before != null) previous = (previous ?? 0) + before;
    }
    summary.push({
      metricId: id,
      label: def.label,
      unit: def.unit,
      value: value == null ? null : round(value, def.digits),
      previousDay: previous == null ? null : round(previous, def.digits),
      changePct: value != null && previous ? round(((value - previous) / previous) * 100, 1) : null,
      shopsWithData,
    });
  }
  const shops: ReportShop[] = input.shops.map((shop) => {
    const hasData = [...shop.metrics.values()].some((series) =>
      [...series.values()].some((v) => v != null),
    );
    return {
      shopId: shop.shopId,
      shopName: shop.shopName,
      hasData,
      findings: hasData
        ? sortFindings(
            input.defs.map((d) =>
              detectAnomaly(d, shop.metrics.get(d.id) ?? new Map(), input.date),
            ),
          )
        : [],
      alerts: input.alerts.filter((a) => a.shopId === shop.shopId),
      sources: [...shop.sources],
    };
  });
  return {
    version: 1,
    date: input.date,
    generatedAt: input.generatedAt,
    shopCount: input.shops.length,
    summary,
    alertCount: {
      alert: input.alerts.filter((a) => a.level === "alert").length,
      warn: input.alerts.filter((a) => a.level === "warn").length,
    },
    shops,
    shopsWithoutData: shops.filter((s) => !s.hasData).map((s) => s.shopName),
  };
}

const LEVEL_MARK: Record<string, string> = {
  alert: "🔴",
  warn: "🟡",
  missing: "⚪",
  low_base: "",
  ok: "",
};
const show = (v: number | null, unit: string) =>
  v == null
    ? "—"
    : unit === "%"
      ? `${v}%`
      : `${v.toLocaleString("zh-CN")}${unit === "元" ? " 元" : ""}`;
const change = (v: number | null) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v}%`);

/** 日报转 Markdown（保存、推送用）。来源集中列在最后。 */
export function renderReportMarkdown(report: DailyReport): string {
  const lines: string[] = [];
  lines.push(`# ${report.date} 店铺日报`, "");
  lines.push(
    `${report.shopCount} 个店铺；告警 ${report.alertCount.alert} 条红色、${report.alertCount.warn} 条黄色。生成于 ${new Date(Date.parse(report.generatedAt) + 8 * 3_600_000).toISOString().replace("T", " ").slice(0, 16)}（北京时间）。`,
    "",
  );
  lines.push(
    "## 汇总",
    "",
    "| 指标 | 当天 | 前一天 | 变化 | 有数据的店铺 |",
    "|---|---|---|---|---|",
  );
  for (const row of report.summary) {
    lines.push(
      `| ${row.label} | ${show(row.value, row.unit)} | ${show(row.previousDay, row.unit)} | ${change(row.changePct)} | ${row.shopsWithData}/${report.shopCount} |`,
    );
  }
  lines.push("");
  const allAlerts = report.shops.flatMap((s) => s.alerts);
  lines.push("## 告警", "");
  if (allAlerts.length === 0) lines.push("没有告警。");
  for (const a of allAlerts)
    lines.push(`- ${a.level === "alert" ? "🔴" : "🟡"} **${a.title}**：${a.detail}`);
  lines.push("");
  for (const shop of report.shops) {
    lines.push(`## ${shop.shopName}`, "");
    if (!shop.hasData) {
      lines.push("最近 8 天没有数据。请在「店铺」页导入表格，或在店铺窗口里采集。", "");
      continue;
    }
    lines.push("| 指标 | 当天 | 比前一天 | 比上周同日 | 判断 |", "|---|---|---|---|---|");
    for (const f of shop.findings) {
      if (f.level === "missing" && f.previousDay.value == null && f.lastWeek.value == null)
        continue;
      lines.push(
        `| ${f.label} | ${show(f.value, f.unit)} | ${change(f.previousDay.changePct)} | ${change(f.lastWeek.changePct)} | ${LEVEL_MARK[f.level] ?? ""} ${f.level === "missing" ? "没有数据" : f.level === "low_base" ? "数量太少" : f.level === "ok" ? "正常" : f.good === false ? "下滑" : "上升"} |`,
      );
    }
    lines.push("");
  }
  lines.push("## 数据来源", "");
  for (const shop of report.shops)
    for (const s of shop.sources) lines.push(`- ${shop.shopName}：${s}`);
  if (report.shops.every((s) => s.sources.length === 0)) lines.push("没有数据。");
  lines.push("");
  return lines.join("\n");
}
