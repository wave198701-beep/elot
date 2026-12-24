// 采集来的数据：数据集和适配器 schema（M1-8）。
// - 生意参谋核心指标 → 店铺每日指标（shop_daily，和导入的日报同一张表，按日期去重）。
// - 淘宝/天猫搜索结果、商品详情 → 市场商品（market_items，每天每个商品一条，可看价格变化）。
// - 卖家后台评价管理 → 评价（reviews，M5-2）：只存评价原文、评价结果、商品和日期。
// 只保存这里列出的字段；页面上的买家昵称、头像、手机号、地址一律不采。
import { z } from "zod";
import type { CollectRecord, CollectSchemaBinding } from "./collectRuntime.js";
import { bizDateSchema, countSchema, moneyYuanSchema, textSchema } from "./fields.js";
import {
  IMPORT_DATASET_SCHEMAS,
  REVIEWS_DATASET,
  reviewKey,
  SHOP_DAILY_DATASET,
} from "./importDatasets.js";

const itemIdSchema = z.string().regex(/^\d{5,20}$/, "商品ID应为 5～20 位数字");
const SHOP_DAILY_METRICS = [
  "visitors",
  "pageViews",
  "payAmount",
  "payBuyers",
  "payItems",
  "conversionRate",
  "avgOrderValue",
] as const;

/** 市场商品：一天一个商品一条。 */
export const marketItemSchema = z.object({
  date: bizDateSchema,
  itemId: itemIdSchema,
  title: textSchema,
  price: moneyYuanSchema.optional(),
  /** 页面上的销量文字，如「1万+人付款」。 */
  salesText: z.string().trim().max(40).optional(),
  /** 销量下限（从销量文字推出，「1万+」记 10000）。 */
  salesMin: countSchema.optional(),
  shopName: textSchema.optional(),
  /** 搜索结果里的名次（从 1 开始）；商品详情页没有。 */
  rank: z.number().int().min(1).max(1000).optional(),
  keyword: z.string().trim().max(100).optional(),
  /** 来自哪类页面。 */
  from: z.enum(["search", "detail"]),
});

export const MARKET_ITEMS_DATASET = {
  id: "market_items",
  label: "市场商品（淘宝/天猫页面采集）",
  fields: [
    { key: "date", label: "采集日期" },
    { key: "itemId", label: "商品ID" },
    { key: "title", label: "标题" },
    { key: "price", label: "价格（元）" },
    { key: "salesText", label: "销量文字" },
    { key: "salesMin", label: "销量下限" },
    { key: "shopName", label: "店铺名" },
    { key: "rank", label: "搜索名次" },
    { key: "keyword", label: "搜索词" },
    { key: "from", label: "页面类型（search=搜索，detail=商品详情）" },
  ],
  schema: marketItemSchema,
} as const;

/** 数据库数据集白名单：可导入的三种 + 采集的市场商品。 */
export const ECOM_DATASET_SCHEMAS: Readonly<Record<string, z.ZodType>> = {
  ...IMPORT_DATASET_SCHEMAS,
  [MARKET_ITEMS_DATASET.id]: marketItemSchema,
};

/** 生意参谋核心指标：一天一条，至少要有一项指标。 */
export const sycmCoreMetricsSchema = (SHOP_DAILY_DATASET.schema as z.ZodObject).refine(
  (row: Record<string, unknown>) => SHOP_DAILY_METRICS.some((key) => row[key] !== undefined),
  { message: "页面上没有找到任何核心指标" },
);

export const taobaoSearchListSchema = z.object({
  keyword: z.string().trim().max(100).optional(),
  items: z.array(marketItemSchema).min(1).max(200),
});

export const taobaoItemDetailSchema = marketItemSchema;

/** 卖家后台评价列表（M5-2）：一页最多 100 条。 */
export const taobaoReviewListSchema = z.object({
  items: z.array(REVIEWS_DATASET.schema).min(1).max(100),
});

const marketRecord = (item: z.infer<typeof marketItemSchema>): CollectRecord => ({
  recordKey: `${item.date}:${item.itemId}`,
  bizDate: item.date,
  data: item,
});

/** 适配器清单里 schema 名 → 数据 schema、入库数据集和拆分规则。 */
export const ADAPTER_SCHEMA_BINDINGS: Readonly<Record<string, CollectSchemaBinding>> = {
  SycmCoreMetrics: {
    schema: sycmCoreMetricsSchema,
    dataset: SHOP_DAILY_DATASET.id,
    toRecords: (data) => {
      const row = data as { date: string };
      return [{ recordKey: row.date, bizDate: row.date, data }];
    },
  },
  TaobaoSearchList: {
    schema: taobaoSearchListSchema,
    dataset: MARKET_ITEMS_DATASET.id,
    toRecords: (data) => {
      // 同一页里重复出现的商品只留名次靠前的。
      const seen = new Set<string>();
      const out: CollectRecord[] = [];
      for (const item of (data as z.infer<typeof taobaoSearchListSchema>).items) {
        if (seen.has(item.itemId)) continue;
        seen.add(item.itemId);
        out.push(marketRecord(item));
      }
      return out;
    },
  },
  TaobaoItemDetail: {
    schema: taobaoItemDetailSchema,
    dataset: MARKET_ITEMS_DATASET.id,
    toRecords: (data) => [marketRecord(data as z.infer<typeof marketItemSchema>)],
  },
  TaobaoReviewList: {
    schema: taobaoReviewListSchema,
    dataset: REVIEWS_DATASET.id,
    toRecords: (data) => {
      const seen = new Set<string>();
      const out: CollectRecord[] = [];
      for (const item of (data as { items: Array<Record<string, unknown>> }).items) {
        const key = reviewKey(item);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ recordKey: key, bizDate: String(item.date), data: item });
      }
      return out;
    },
  },
};
