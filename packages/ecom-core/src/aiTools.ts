// 给 AI 的电商工具（纯逻辑）：查店铺、看有哪些数据、按白名单查数据（每行带来源）、发起采集。
// 工具只读本地数据库或走采集运行时，不给 AI 任何 SQL、文件路径或登录信息；数据集和字段都来自白名单。
import { z } from "zod";
import {
  DEFAULT_THRESHOLD,
  detectAnomaly,
  METRIC_THRESHOLDS,
  shiftDate,
  sortFindings,
} from "./anomaly.js";
import {
  ALERT_RULE_LABELS,
  type Alert,
  type AlertSettings,
  DEFAULT_ALERT_SETTINGS,
  evaluateAlerts,
} from "./alerts.js";
import { type VisualToolPorts, visualTools } from "./aiVisualTools.js";
import { MARKET_ITEMS_DATASET } from "./collectDatasets.js";
import {
  type CompetitorSummary,
  type CompetitorWatch,
  parseCompetitorItemId,
  summarizeCompetitor,
} from "./competitors.js";
import { buildDailyReport, type DailyReport, renderReportMarkdown } from "./report.js";
import {
  beijingDay,
  type DailyTotals,
  dailyMetricValue,
  datesBetween,
  METRIC_IDS,
  METRIC_TOTALS_QUERIES,
  type MetricDefinition,
  METRICS,
  metricById,
  periodMetricValue,
} from "./metrics.js";
import { IMPORT_DATASETS } from "./importDatasets.js";
import { PLATFORM_LABELS } from "./platform.js";
import type { Provenance } from "./provenance.js";
import { REASON_LABELS, type ReasonCode } from "./reasons.js";
import { LOGIN_STATUS_LABELS, type Shop, type ShopLoginState } from "./shop.js";

/** 一个数据集在工具里的说明（字段 key → 中文名）。 */
export interface AiDatasetInfo {
  id: string;
  label: string;
  fields: Array<{ key: string; label: string }>;
}

export const AI_DATASETS: readonly AiDatasetInfo[] = [
  ...IMPORT_DATASETS.map((d) => ({
    id: d.id,
    label: d.label,
    fields: d.fields.map((f) => ({ key: f.key, label: f.label })),
  })),
  {
    id: MARKET_ITEMS_DATASET.id,
    label: MARKET_ITEMS_DATASET.label,
    fields: MARKET_ITEMS_DATASET.fields.map((f) => ({ ...f })),
  },
];

export interface AiRecordSummary {
  shopId: string;
  dataset: string;
  count: number;
  firstDate: string | null;
  lastDate: string | null;
  lastUpdatedAt: string;
}

export interface AiStoredRecord {
  shopId: string;
  dataset: string;
  recordKey: string;
  bizDate: string | null;
  data: unknown;
  provenance: Provenance;
}

export interface AiCollectOutcome {
  ok: boolean;
  reason?: ReasonCode;
  message?: string;
  recordCount?: number;
  dataset?: string;
}

export interface EcomToolPorts {
  listShops(): Array<{ shop: Shop; login: ShopLoginState; windowOpen: boolean }>;
  summarizeRecords(): AiRecordSummary[];
  queryRecords(query: {
    dataset: string;
    shopId?: string;
    fromDate?: string;
    toDate?: string;
    limit: number;
    newestFirst: boolean;
  }): AiStoredRecord[];
  /** 按店铺按天汇总（M2-1 指标计算）。 */
  dailyTotals(query: {
    dataset: string;
    shopId?: string;
    fromDate: string;
    toDate: string;
    sumFields: string[];
    countContains?: { field: string; text: string };
  }): DailyTotals[];
  /** 用户调过的告警设置（没有就用默认值）。 */
  alertSettings?(): Partial<AlertSettings>;
  /** 竞品关注列表（M2-7；没有接时不提供竞品工具）。 */
  competitors?: {
    list(shopId?: string): Promise<CompetitorWatch[]>;
    add(input: { shopId: string; itemId: string; label: string }): Promise<CompetitorWatch>;
    remove(shopId: string, itemId: string): Promise<boolean>;
  };
  /** 出图（M4-8）：AI 只能填草稿、看账单，不能生成（没有接时不提供出图工具）。 */
  visual?: VisualToolPorts;
  /** 在店铺窗口当前页面上采集一项内容（没有接采集时不提供）。 */
  /** trigger 不填为 agent（AI 发起）；数字员工定时采集传 schedule。 */
  collect?(input: {
    shopId: string;
    resourceId: string;
    trigger?: "schedule" | "agent";
  }): Promise<AiCollectOutcome>;
  now(): Date;
}

export interface EcomTool<I extends z.ZodType = z.ZodType> {
  name: string;
  title: string;
  description: string;
  input: I;
  run(ports: EcomToolPorts, input: z.infer<I>): Promise<unknown> | unknown;
}

const datasetIds = AI_DATASETS.map((d) => d.id) as [string, ...string[]];
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式应为 YYYY-MM-DD");

/** 给 AI 看的一句话来源。 */
export function describeSourceShort(p: Provenance): string {
  // 用北京时间显示（存的是 UTC），避免用户看到的时间差 8 小时。
  const at = (iso: string) => {
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return iso;
    return `${new Date(ms + 8 * 3600 * 1000).toISOString().replace("T", " ").slice(0, 16)} 北京时间`;
  };
  switch (p.kind) {
    case "file":
      return `导入的文件「${p.fileName}」（${at(p.importedAt)} 导入）`;
    case "page":
      return `店铺页面 ${p.url}（${at(p.collectedAt)} 采集，${p.adapterId}@${p.adapterVersion}）`;
    case "api":
      return `店铺后台接口 ${p.endpoint}（${at(p.collectedAt)} 采集，${p.adapterId}@${p.adapterVersion}）`;
  }
}

const ANSWER_RULE =
  "回答里用到的每个数字都要说明来源（哪个店铺、哪个文件或页面、什么时候的数据）；没有的数据就说没有，不要估算或编造。";

const listShopsTool: EcomTool = {
  name: "ecom_list_shops",
  title: "查看店铺",
  description:
    "列出用户添加的店铺：店铺 ID、名称、平台、登录状态、店铺窗口是否开着，以及每个店铺已有哪些数据（条数和日期范围）。查数据或发起采集前先调用它拿到店铺 ID。",
  input: z.object({}),
  run(ports) {
    const summaries = ports.summarizeRecords();
    const label = (id: string) => AI_DATASETS.find((d) => d.id === id)?.label ?? id;
    return {
      shops: ports.listShops().map(({ shop, login, windowOpen }) => ({
        shopId: shop.id,
        name: shop.name,
        platform: PLATFORM_LABELS[shop.platform],
        login: LOGIN_STATUS_LABELS[login.status],
        lastLoginAt: login.lastLoginAt,
        windowOpen,
        note: shop.note || undefined,
        data: summaries
          .filter((s) => s.shopId === shop.id)
          .map((s) => ({
            dataset: s.dataset,
            label: label(s.dataset),
            count: s.count,
            firstDate: s.firstDate,
            lastDate: s.lastDate,
            lastUpdatedAt: s.lastUpdatedAt,
          })),
      })),
      datasets: AI_DATASETS,
      today: ports.now().toISOString().slice(0, 10),
      rule: ANSWER_RULE,
    };
  },
};

const queryInput = z.object({
  dataset: z
    .enum(datasetIds)
    .describe(`数据集：${AI_DATASETS.map((d) => `${d.id}=${d.label}`).join("，")}`),
  shopId: z
    .string()
    .optional()
    .describe("只查这个店铺（ecom_list_shops 给的 shopId）；不填查所有店铺"),
  fromDate: dateSchema.optional().describe("业务日期起（含），YYYY-MM-DD，北京时间"),
  toDate: dateSchema.optional().describe("业务日期止（含），YYYY-MM-DD，北京时间"),
  limit: z.number().int().min(1).max(200).default(50).describe("最多返回几行，默认 50，最多 200"),
  newestFirst: z.boolean().default(true).describe("按日期从新到旧（默认 true）"),
});

const queryRecordsTool: EcomTool<typeof queryInput> = {
  name: "ecom_query_records",
  title: "查询店铺数据",
  description:
    "按数据集查询本地保存的店铺数据（来自用户导入的表格或采集）。每行带 source（来源说明），回答时必须引用。只能查白名单里的数据集和字段；结果被截断时 truncated 为 true，可缩小日期范围再查。",
  input: queryInput,
  run(ports, input) {
    const shops = new Map(ports.listShops().map((item) => [item.shop.id, item.shop.name]));
    if (input.shopId !== undefined && !shops.has(input.shopId)) {
      return { ok: false, message: "找不到这个店铺，请先用 ecom_list_shops 查看店铺 ID" };
    }
    const info = AI_DATASETS.find((d) => d.id === input.dataset);
    // 多取一行用来判断是否被截断。
    const rows = ports.queryRecords({
      dataset: input.dataset,
      shopId: input.shopId,
      fromDate: input.fromDate,
      toDate: input.toDate,
      limit: input.limit + 1,
      newestFirst: input.newestFirst,
    });
    const visible = rows.filter((row) => shops.has(row.shopId));
    return {
      ok: true,
      dataset: input.dataset,
      label: info?.label,
      fields: info?.fields,
      truncated: visible.length > input.limit,
      rows: visible.slice(0, input.limit).map((row) => ({
        shop: shops.get(row.shopId),
        shopId: row.shopId,
        date: row.bizDate ?? undefined,
        data: row.data,
        source: describeSourceShort(row.provenance),
      })),
      rule: ANSWER_RULE,
    };
  },
};

const metricsInput = z.object({
  metrics: z
    .array(z.enum(METRIC_IDS))
    .min(1)
    .max(METRIC_IDS.length)
    .optional()
    .describe(`要哪些指标，不填给全部：${METRICS.map((m) => `${m.id}=${m.label}`).join("，")}`),
  shopId: z.string().optional().describe("只看这个店铺；不填看所有店铺"),
  fromDate: dateSchema
    .optional()
    .describe("开始日期（含），YYYY-MM-DD，北京时间；默认到结束日期共 7 天"),
  toDate: dateSchema.optional().describe("结束日期（含）；默认昨天"),
  byDay: z.boolean().default(true).describe("是否给出每一天的值（false 只给整段合计）"),
});

const MAX_METRIC_DAYS = 92;

const metricsTool: EcomTool<typeof metricsInput> = {
  name: "ecom_metrics",
  title: "按口径算店铺指标",
  description:
    "按指标口径表算店铺指标（访客数、支付金额、转化率、客单价、订单数、退款订单占比……）：每天的值、整段时间的合计、缺数据的日期、数据来源。分析经营情况时优先用它，不要自己从原始数据里算。指标的定义以返回的 metrics 为准。",
  input: metricsInput,
  run(ports, input) {
    const shops = new Map(ports.listShops().map((item) => [item.shop.id, item.shop.name]));
    if (input.shopId !== undefined && !shops.has(input.shopId)) {
      return { ok: false, message: "找不到这个店铺，请先用 ecom_list_shops 查看店铺 ID" };
    }
    const now = ports.now();
    const toDate = input.toDate ?? beijingDay(now, -1);
    const fromDate =
      input.fromDate ??
      new Date(Date.parse(`${toDate}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
    if (fromDate > toDate) return { ok: false, message: "开始日期不能晚于结束日期" };
    const dates = datesBetween(fromDate, toDate);
    if (dates.length > MAX_METRIC_DAYS) {
      return { ok: false, message: `一次最多算 ${MAX_METRIC_DAYS} 天，请缩小日期范围` };
    }
    const defs = (input.metrics ?? METRIC_IDS)
      .map((id) => metricById(id))
      .filter((m): m is MetricDefinition => m !== undefined);
    const datasets = [...new Set(defs.map((d) => d.dataset))];
    const totals = new Map<string, DailyTotals[]>();
    for (const dataset of datasets) {
      const q = METRIC_TOTALS_QUERIES[dataset];
      totals.set(
        dataset,
        ports.dailyTotals({
          dataset,
          shopId: input.shopId,
          fromDate,
          toDate,
          sumFields: [...q.sumFields],
          countContains: q.countContains ?? undefined,
        }),
      );
    }
    const shopIds = input.shopId ? [input.shopId] : [...shops.keys()];
    return {
      ok: true,
      fromDate,
      toDate,
      metrics: defs.map(({ id, label, unit, definition, sources }) => ({
        id,
        label,
        unit,
        definition,
        sources,
      })),
      shops: shopIds.map((shopId) => {
        const byDataset = new Map(
          datasets.map((dataset) => [
            dataset,
            (totals.get(dataset) ?? []).filter((row) => row.shopId === shopId),
          ]),
        );
        const rowOn = (dataset: MetricDefinition["dataset"], date: string) =>
          byDataset.get(dataset)?.find((row) => row.date === date);
        const sources = new Set<string>();
        for (const rows of byDataset.values()) {
          for (const row of rows)
            for (const p of row.sources) if (sources.size < 10) sources.add(describeSourceShort(p));
        }
        const hasData = [...byDataset.values()].some((rows) => rows.length > 0);
        return {
          shopId,
          shop: shops.get(shopId),
          hasData,
          period: Object.fromEntries(
            defs.map((d) => [d.id, periodMetricValue(d, byDataset.get(d.dataset) ?? [])]),
          ),
          days: input.byDay
            ? dates.map((date) => ({
                date,
                values: Object.fromEntries(
                  defs.map((d) => {
                    const row = rowOn(d.dataset, date);
                    return [d.id, row ? dailyMetricValue(d, row) : null];
                  }),
                ),
              }))
            : undefined,
          missingDates: Object.fromEntries(
            datasets.map((dataset) => [dataset, dates.filter((date) => !rowOn(dataset, date))]),
          ),
          sources: [...sources],
        };
      }),
      rule: `${ANSWER_RULE}指标只能用 metrics 里的口径；某天值为 null 表示没有数据或算不出，要照实说。`,
    };
  },
};

/** 从数据库按天汇总，算出每店、每个指标、每天的值和来源说明（ecom_metrics、ecom_anomalies、日报共用）。 */
export function loadMetricValues(
  ports: Pick<EcomToolPorts, "dailyTotals">,
  defs: readonly MetricDefinition[],
  fromDate: string,
  toDate: string,
  shopId?: string,
): {
  byShop: Map<string, Map<string, Map<string, number | null>>>;
  totals: Map<string, DailyTotals[]>;
  sources: Map<string, Set<string>>;
} {
  const totals = new Map<string, DailyTotals[]>();
  for (const dataset of new Set(defs.map((d) => d.dataset))) {
    const q = METRIC_TOTALS_QUERIES[dataset];
    totals.set(
      dataset,
      ports.dailyTotals({
        dataset,
        shopId,
        fromDate,
        toDate,
        sumFields: [...q.sumFields],
        countContains: q.countContains ?? undefined,
      }),
    );
  }
  const byShop = new Map<string, Map<string, Map<string, number | null>>>();
  const sources = new Map<string, Set<string>>();
  for (const def of defs) {
    for (const row of totals.get(def.dataset) ?? []) {
      const shop = byShop.get(row.shopId) ?? new Map<string, Map<string, number | null>>();
      byShop.set(row.shopId, shop);
      const series = shop.get(def.id) ?? new Map<string, number | null>();
      shop.set(def.id, series);
      series.set(row.date, dailyMetricValue(def, row));
      const set = sources.get(row.shopId) ?? new Set<string>();
      sources.set(row.shopId, set);
      for (const p of row.sources) if (set.size < 10) set.add(describeSourceShort(p));
    }
  }
  return { byShop, totals, sources };
}

const anomaliesInput = z.object({
  date: dateSchema.optional().describe("看哪一天，YYYY-MM-DD，北京时间；默认昨天"),
  shopId: z.string().optional().describe("只看这个店铺；不填看所有店铺"),
  metrics: z
    .array(z.enum(METRIC_IDS))
    .min(1)
    .max(METRIC_IDS.length)
    .optional()
    .describe("只看这些指标；不填看全部"),
});

const anomaliesTool: EcomTool<typeof anomaliesInput> = {
  name: "ecom_anomalies",
  title: "找出异常指标",
  description:
    "检查某一天（默认昨天）每个店铺的指标：和前一天、上周同一天比，变化超过阈值的标黄（warn）或标红（alert），没有数据的标 missing，数量太少的不判断（low_base）。结果按严重程度排好。做日报、找问题时先用它。",
  input: anomaliesInput,
  run(ports, input) {
    const shops = new Map(ports.listShops().map((item) => [item.shop.id, item.shop.name]));
    if (input.shopId !== undefined && !shops.has(input.shopId)) {
      return { ok: false, message: "找不到这个店铺，请先用 ecom_list_shops 查看店铺 ID" };
    }
    const date = input.date ?? beijingDay(ports.now(), -1);
    const defs = (input.metrics ?? METRIC_IDS)
      .map((id) => metricById(id))
      .filter((m): m is MetricDefinition => m !== undefined);
    const values = loadMetricValues(ports, defs, shiftDate(date, -7), date, input.shopId);
    const shopIds = input.shopId ? [input.shopId] : [...shops.keys()];
    return {
      ok: true,
      date,
      thresholds: Object.fromEntries(
        defs.map((d) => [d.id, METRIC_THRESHOLDS[d.id] ?? DEFAULT_THRESHOLD]),
      ),
      shops: shopIds.map((shopId) => {
        const shopValues = values.byShop.get(shopId);
        const findings = sortFindings(
          defs.map((d) => detectAnomaly(d, shopValues?.get(d.id) ?? new Map(), date)),
        );
        return {
          shopId,
          shop: shops.get(shopId),
          hasData: shopValues !== undefined,
          counts: {
            alert: findings.filter((f) => f.level === "alert").length,
            warn: findings.filter((f) => f.level === "warn").length,
            missing: findings.filter((f) => f.level === "missing").length,
          },
          findings,
          sources: [...(values.sources.get(shopId) ?? [])],
        };
      }),
      rule: `${ANSWER_RULE}异常只按 findings 里的判断说，不要自己换阈值；missing 表示没有数据，要提醒用户补数据。`,
    };
  },
};

/** 算某天的告警（ecom_alerts 和日报共用）。 */
export function computeAlerts(
  ports: Pick<EcomToolPorts, "listShops" | "dailyTotals" | "queryRecords" | "alertSettings">,
  date: string,
  shopId?: string,
): Alert[] {
  const shops = ports.listShops().filter((item) => shopId === undefined || item.shop.id === shopId);
  const defs = METRICS;
  const values = loadMetricValues(ports, defs, shiftDate(date, -7), date, shopId);
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return evaluateAlerts({
    date,
    defs,
    settings: ports.alertSettings?.(),
    shops: shops.map(({ shop }) => {
      const products = ports
        .queryRecords({ dataset: "products", shopId: shop.id, limit: 1000, newestFirst: true })
        .map((row) => {
          const data = row.data as Record<string, unknown>;
          return {
            productId: text(data.productId) || row.recordKey,
            title: text(data.title) || row.recordKey,
            stock: typeof data.stock === "number" ? data.stock : undefined,
            source: describeSourceShort(row.provenance),
          };
        });
      const marketItems = ports
        .queryRecords({
          dataset: MARKET_ITEMS_DATASET.id,
          shopId: shop.id,
          fromDate: shiftDate(date, -30),
          toDate: date,
          limit: 1000,
          newestFirst: true,
        })
        .map((row) => {
          const data = row.data as Record<string, unknown>;
          return {
            date: row.bizDate ?? text(data.date),
            itemId: text(data.itemId),
            title: text(data.title),
            price: typeof data.price === "number" ? data.price : undefined,
            shopName: text(data.shopName) || undefined,
            source: describeSourceShort(row.provenance),
          };
        });
      return {
        shopId: shop.id,
        shopName: shop.name,
        metrics: values.byShop.get(shop.id) ?? new Map(),
        metricSources: [...(values.sources.get(shop.id) ?? [])],
        products,
        marketItems,
      };
    }),
  });
}

const alertsInput = z.object({
  date: dateSchema.optional().describe("看哪一天，YYYY-MM-DD，北京时间；默认昨天"),
  shopId: z.string().optional().describe("只看这个店铺；不填看所有店铺"),
});

const alertsTool: EcomTool<typeof alertsInput> = {
  name: "ecom_alerts",
  title: "查看告警",
  description:
    "按规则检查某一天（默认昨天）的告警：低库存、断货、指标异常下滑、退款突增、数据缺失、市场商品降价。每条带级别（alert 红、warn 黄）、说明和来源。做日报、回答「店里有什么问题」时用它。",
  input: alertsInput,
  run(ports, input) {
    const shops = new Map(ports.listShops().map((item) => [item.shop.id, item.shop.name]));
    if (input.shopId !== undefined && !shops.has(input.shopId)) {
      return { ok: false, message: "找不到这个店铺，请先用 ecom_list_shops 查看店铺 ID" };
    }
    const date = input.date ?? beijingDay(ports.now(), -1);
    const alerts = computeAlerts(ports, date, input.shopId);
    return {
      ok: true,
      date,
      settings: { ...DEFAULT_ALERT_SETTINGS, ...ports.alertSettings?.() },
      rules: ALERT_RULE_LABELS,
      count: {
        alert: alerts.filter((a) => a.level === "alert").length,
        warn: alerts.filter((a) => a.level === "warn").length,
      },
      alerts: alerts.map((a) => ({
        ...a,
        shop: shops.get(a.shopId),
        ruleLabel: ALERT_RULE_LABELS[a.rule],
      })),
      rule: `${ANSWER_RULE}告警只按 alerts 里的说；没有告警就说没有，不要自己编问题。`,
    };
  },
};

/** 生成某天的日报（不保存；日报服务和 ecom_daily_report 共用）。 */
export function computeDailyReport(
  ports: Pick<
    EcomToolPorts,
    "listShops" | "dailyTotals" | "queryRecords" | "alertSettings" | "now"
  >,
  date: string,
): DailyReport {
  const shops = ports.listShops();
  const values = loadMetricValues(ports, METRICS, shiftDate(date, -7), date);
  return buildDailyReport({
    date,
    generatedAt: ports.now().toISOString(),
    defs: METRICS,
    alerts: computeAlerts(ports, date),
    shops: shops.map(({ shop }) => ({
      shopId: shop.id,
      shopName: shop.name,
      metrics: values.byShop.get(shop.id) ?? new Map(),
      sources: [...(values.sources.get(shop.id) ?? [])],
    })),
  });
}

const reportInput = z.object({
  date: dateSchema.optional().describe("哪一天的日报，YYYY-MM-DD，北京时间；默认昨天"),
});

const reportTool: EcomTool<typeof reportInput> = {
  name: "ecom_daily_report",
  title: "生成日报",
  description:
    "生成某一天（默认昨天）的店铺日报：多店汇总、告警、各店指标和异常判断、缺数据的店铺、数据来源。用户要日报、要总结昨天经营情况时先调用它，再在它的数字上写分析。",
  input: reportInput,
  run(ports, input) {
    const date = input.date ?? beijingDay(ports.now(), -1);
    const report = computeDailyReport(ports, date);
    return {
      ok: true,
      date,
      alertCount: report.alertCount,
      shopsWithoutData: report.shopsWithoutData,
      markdown: renderReportMarkdown(report),
      rule: `${ANSWER_RULE}写分析时，每个结论都要对应日报里的数字，并说明来源；日报里没有的数字不要写。先说告警和异常，再说整体情况，最后给出可以做的事。`,
    };
  },
};

/** 关注的竞品各自的变化（AI 工具和界面共用）。 */
export async function computeCompetitors(
  ports: Pick<EcomToolPorts, "listShops" | "queryRecords" | "now" | "competitors">,
  shopId?: string,
): Promise<Array<{ shopId: string; shop: string; items: CompetitorSummary[] }>> {
  if (!ports.competitors) return [];
  const today = beijingDay(ports.now(), 0);
  const watches = await ports.competitors.list(shopId);
  const shops = ports.listShops().filter((item) => shopId === undefined || item.shop.id === shopId);
  const text = (v: unknown) => (typeof v === "string" ? v : undefined);
  const num = (v: unknown) => (typeof v === "number" ? v : undefined);
  return shops
    .map(({ shop }) => {
      const mine = watches.filter((w) => w.shopId === shop.id);
      if (mine.length === 0) return { shopId: shop.id, shop: shop.name, items: [] };
      const wanted = new Set(mine.map((w) => w.itemId));
      const rows = ports
        .queryRecords({
          dataset: MARKET_ITEMS_DATASET.id,
          shopId: shop.id,
          fromDate: shiftDate(today, -30),
          toDate: today,
          // 店铺最近 30 天的市场商品可能很多（搜索页一次 100 条）：取最新的，再按时间正序。
          limit: 1000,
          newestFirst: true,
        })
        .reverse()
        .filter((row) => wanted.has(String((row.data as Record<string, unknown>).itemId)));
      return {
        shopId: shop.id,
        shop: shop.name,
        items: mine.map((w) =>
          summarizeCompetitor(
            w,
            rows
              .filter((row) => (row.data as Record<string, unknown>).itemId === w.itemId)
              .map((row) => {
                const data = row.data as Record<string, unknown>;
                return {
                  date: row.bizDate ?? text(data.date) ?? "",
                  title: text(data.title) ?? "",
                  price: num(data.price),
                  salesText: text(data.salesText),
                  salesMin: num(data.salesMin),
                  shopName: text(data.shopName),
                  source: describeSourceShort(row.provenance),
                };
              }),
            today,
          ),
        ),
      };
    })
    .filter((group) => group.items.length > 0 || shopId !== undefined);
}

const competitorsInput = z.object({
  shopId: z.string().optional().describe("只看这个店铺关注的竞品；不填看所有店铺"),
});

const competitorsTool: EcomTool<typeof competitorsInput> = {
  name: "ecom_competitors",
  title: "查看竞品变化",
  description:
    "看店铺关注的竞品商品最近 30 天的价格、销量变化（来自店铺窗口里采集的商品页、搜索页）。数据旧了会标出来，可以提醒用户在店铺窗口打开商品页后用 ecom_collect 采集「商品详情」。",
  input: competitorsInput,
  async run(ports, input) {
    if (input.shopId !== undefined && !ports.listShops().some((s) => s.shop.id === input.shopId)) {
      return { ok: false, message: "找不到这个店铺，请先用 ecom_list_shops 查看店铺 ID" };
    }
    const groups = await computeCompetitors(ports, input.shopId);
    const count = groups.reduce((n, g) => n + g.items.length, 0);
    return {
      ok: true,
      count,
      shops: groups,
      rule:
        count === 0
          ? "还没有关注的竞品。可以让用户给出竞品商品链接，用 ecom_competitor_watch 添加。"
          : `${ANSWER_RULE}价格和销量只按 items 里的说；stale 为 true 的要提醒数据旧了。`,
    };
  },
};

const watchInput = z.object({
  action: z.enum(["add", "remove"]).describe("add 添加关注，remove 取消关注"),
  shopId: z.string().describe("哪个店铺关注（用 ecom_list_shops 查 ID）"),
  item: z.string().min(1).max(500).describe("竞品商品 ID，或淘宝/天猫商品链接"),
  label: z.string().max(40).optional().describe("备注，如：对手 A 的主推款"),
});

const watchTool: EcomTool<typeof watchInput> = {
  name: "ecom_competitor_watch",
  title: "关注 / 取消关注竞品",
  description:
    "把竞品商品加入或移出某个店铺的关注列表（每个店铺最多 50 个）。只是记下商品 ID，不会去打开或抓取网页。",
  input: watchInput,
  async run(ports, input) {
    if (!ports.competitors) return { ok: false, message: "当前版本没有竞品监控" };
    if (!ports.listShops().some((s) => s.shop.id === input.shopId)) {
      return { ok: false, message: "找不到这个店铺，请先用 ecom_list_shops 查看店铺 ID" };
    }
    const itemId = parseCompetitorItemId(input.item);
    if (itemId === null)
      return { ok: false, message: "认不出商品 ID，请给淘宝/天猫商品链接或数字 ID" };
    if (input.action === "remove") {
      const removed = await ports.competitors.remove(input.shopId, itemId);
      return removed
        ? { ok: true, message: `已取消关注 ${itemId}` }
        : { ok: false, message: "这个商品不在关注列表里" };
    }
    const watch = await ports.competitors.add({
      shopId: input.shopId,
      itemId,
      label: input.label?.trim() ?? "",
    });
    return {
      ok: true,
      watch,
      message: `已关注 ${itemId}。之后在店铺窗口打开它的商品页、采集「商品详情」，就能看到价格变化。`,
    };
  },
};

const collectInput = z.object({
  shopId: z.string().describe("店铺 ID（ecom_list_shops 给的）"),
  resourceId: z.string().describe("要采集的内容 ID（由当前页面的采集规则提供）"),
});

const collectTool: EcomTool<typeof collectInput> = {
  name: "ecom_collect",
  title: "采集店铺页面",
  description:
    "在店铺窗口当前打开的页面上采集一项内容并保存。需要店铺窗口已打开、停在有采集规则的页面，需要登录的页面要先由用户本人登录。不会替用户登录、输入验证码或扫码。失败时返回原因，照实告诉用户。",
  input: collectInput,
  async run(ports, input) {
    if (!ports.collect) return { ok: false, message: "当前版本还没有可用的采集规则" };
    const outcome = await ports.collect(input);
    if (outcome.ok) {
      return { ok: true, saved: outcome.recordCount ?? 0, dataset: outcome.dataset };
    }
    return {
      ok: false,
      reason: outcome.reason,
      message: [outcome.reason ? REASON_LABELS[outcome.reason] : "", outcome.message ?? ""]
        .filter(Boolean)
        .join("：")
        .slice(0, 300),
    };
  },
};

/** 全部电商工具。没有接采集时去掉 ecom_collect；没有接出图时去掉出图工具。 */
export function ecomTools(
  ports: Pick<EcomToolPorts, "collect" | "competitors" | "visual">,
): EcomTool[] {
  const tools: EcomTool[] = [
    listShopsTool,
    queryRecordsTool as unknown as EcomTool,
    metricsTool as unknown as EcomTool,
    anomaliesTool as unknown as EcomTool,
    alertsTool as unknown as EcomTool,
    reportTool as unknown as EcomTool,
  ];
  if (ports.competitors) {
    tools.push(competitorsTool as unknown as EcomTool, watchTool as unknown as EcomTool);
  }
  // EcomToolPorts 包含出图工具要的 listShops 和 visual，可以直接当它们的接口用。
  tools.push(...(visualTools(ports) as unknown as EcomTool[]));
  if (ports.collect) tools.push(collectTool as unknown as EcomTool);
  return tools;
}

/** 校验入参后执行；入参不合格返回中文说明，不抛给 AI。 */
export async function runEcomTool(
  tool: EcomTool,
  ports: EcomToolPorts,
  rawInput: unknown,
): Promise<{ ok: true; result: unknown } | { ok: false; message: string }> {
  const parsed = tool.input.safeParse(rawInput ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: `参数不对：${issue?.path.join(".") || "输入"} ${issue?.message ?? ""}`.trim(),
    };
  }
  return { ok: true, result: await tool.run(ports, parsed.data) };
}
