// 可导入的表格种类（数据集）：字段、列头别名、取值类型、去重键。
// 只保存这里列出的字段；表格里其他列（如买家昵称、手机号、收货地址）一律不保存。
import { z } from "zod";
import {
  bizDateSchema,
  countSchema,
  moneyYuanSchema,
  percentSchema,
  textSchema,
} from "./fields.js";
import { isoTimeSchema } from "./ids.js";

export type ImportFieldType = "text" | "money" | "count" | "percent" | "date" | "datetime";

export interface ImportField {
  key: string;
  label: string;
  type: ImportFieldType;
  required: boolean;
  /** 列头写法（比较前去掉空格、括号里的单位、%）。 */
  aliases: readonly string[];
}

export interface ImportDataset {
  id: string;
  label: string;
  /** 给人看的说明：从哪里导出的表。 */
  hint: string;
  fields: readonly ImportField[];
  /** 至少要认出几个非必填字段（避免只有一列日期也被当成指标表）。 */
  minOptional: number;
  schema: z.ZodType;
  recordKey(row: Record<string, unknown>): string;
  bizDate(row: Record<string, unknown>): string | undefined;
}

const optional = <T extends z.ZodType>(schema: T) => schema.optional();

/** 下单时间等：ISO 时间（带 +08:00）。 */
const dateTimeSchema = isoTimeSchema;

export const SHOP_DAILY_DATASET: ImportDataset = {
  id: "shop_daily",
  label: "店铺每日指标",
  hint: "生意参谋等后台导出的按天汇总表（日期、访客数、支付金额……）",
  fields: [
    {
      key: "date",
      label: "日期",
      type: "date",
      required: true,
      aliases: ["日期", "统计日期", "时间", "统计时间"],
    },
    {
      key: "visitors",
      label: "访客数",
      type: "count",
      required: false,
      aliases: ["访客数", "访客", "UV", "店铺访客数"],
    },
    {
      key: "pageViews",
      label: "浏览量",
      type: "count",
      required: false,
      aliases: ["浏览量", "PV", "店铺浏览量"],
    },
    {
      key: "payAmount",
      label: "支付金额",
      type: "money",
      required: false,
      aliases: ["支付金额", "成交金额", "销售额", "支付金额元"],
    },
    {
      key: "payBuyers",
      label: "支付买家数",
      type: "count",
      required: false,
      aliases: ["支付买家数", "成交买家数", "成交人数"],
    },
    {
      key: "payItems",
      label: "支付件数",
      type: "count",
      required: false,
      aliases: ["支付件数", "成交件数", "支付商品件数"],
    },
    {
      key: "conversionRate",
      label: "支付转化率",
      type: "percent",
      required: false,
      aliases: ["支付转化率", "转化率", "成交转化率"],
    },
    {
      key: "avgOrderValue",
      label: "客单价",
      type: "money",
      required: false,
      aliases: ["客单价", "支付客单价"],
    },
  ],
  minOptional: 1,
  schema: z.object({
    date: bizDateSchema,
    visitors: optional(countSchema),
    pageViews: optional(countSchema),
    payAmount: optional(moneyYuanSchema),
    payBuyers: optional(countSchema),
    payItems: optional(countSchema),
    conversionRate: optional(percentSchema),
    avgOrderValue: optional(moneyYuanSchema),
  }),
  recordKey: (row) => String(row.date),
  bizDate: (row) => String(row.date),
};

export const PRODUCTS_DATASET: ImportDataset = {
  id: "products",
  label: "商品",
  hint: "后台导出的商品列表（商品ID、标题、价格、库存……）",
  fields: [
    {
      key: "productId",
      label: "商品ID",
      type: "text",
      required: true,
      aliases: ["商品ID", "宝贝ID", "商品编号", "商品id", "宝贝id", "item_id", "itemid"],
    },
    {
      key: "title",
      label: "商品标题",
      type: "text",
      required: true,
      aliases: ["商品标题", "宝贝标题", "商品名称", "标题"],
    },
    {
      key: "price",
      label: "价格",
      type: "money",
      required: false,
      aliases: ["价格", "一口价", "售价", "商品价格", "宝贝价格"],
    },
    {
      key: "stock",
      label: "库存",
      type: "count",
      required: false,
      aliases: ["库存", "总库存", "宝贝数量", "库存数量"],
    },
    {
      key: "sales",
      label: "销量",
      type: "count",
      required: false,
      aliases: ["销量", "30天销量", "总销量", "月销量"],
    },
    {
      key: "status",
      label: "状态",
      type: "text",
      required: false,
      aliases: ["状态", "商品状态", "宝贝状态"],
    },
  ],
  minOptional: 0,
  schema: z.object({
    productId: textSchema,
    title: textSchema,
    price: optional(moneyYuanSchema),
    stock: optional(countSchema),
    sales: optional(countSchema),
    status: optional(textSchema),
  }),
  recordKey: (row) => String(row.productId),
  bizDate: () => undefined,
};

export const ORDERS_DATASET: ImportDataset = {
  id: "orders",
  label: "订单",
  hint: "后台导出的订单列表（订单编号、下单时间、实付金额……）。买家昵称、手机号、地址等不会保存",
  fields: [
    {
      key: "orderId",
      label: "订单编号",
      type: "text",
      required: true,
      aliases: ["订单编号", "订单号", "订单ID", "主订单编号", "订单id"],
    },
    {
      key: "createdAt",
      label: "下单时间",
      type: "datetime",
      required: true,
      aliases: ["下单时间", "订单创建时间", "创建时间", "成交时间"],
    },
    {
      key: "paidAmount",
      label: "实付金额",
      type: "money",
      required: true,
      aliases: ["实付金额", "买家实际支付金额", "实收款", "支付金额", "订单金额"],
    },
    {
      key: "status",
      label: "订单状态",
      type: "text",
      required: false,
      aliases: ["订单状态", "状态", "交易状态"],
    },
    {
      key: "title",
      label: "商品标题",
      type: "text",
      required: false,
      aliases: ["商品标题", "宝贝标题", "商品名称"],
    },
    {
      key: "quantity",
      label: "数量",
      type: "count",
      required: false,
      aliases: ["数量", "宝贝总数量", "购买数量", "商品数量"],
    },
    {
      key: "paidAt",
      label: "付款时间",
      type: "datetime",
      required: false,
      aliases: ["付款时间", "订单付款时间", "支付时间"],
    },
  ],
  minOptional: 0,
  schema: z.object({
    orderId: textSchema,
    createdAt: dateTimeSchema,
    paidAmount: moneyYuanSchema,
    status: optional(textSchema),
    title: optional(textSchema),
    quantity: optional(countSchema),
    paidAt: optional(dateTimeSchema),
  }),
  recordKey: (row) => String(row.orderId),
  // 按北京时间的下单日期归档。
  bizDate: (row) => String(row.createdAt).slice(0, 10),
};

/** 正数金额：支付宝账单里的支出写成负数（-1.50），统一按绝对值存。 */
const absMoneySchema = z.number().transform(Math.abs).pipe(moneyYuanSchema);

/** 结算 / 资金流水（M5-2）：支付宝账务明细等。对方账号、备注不保存。 */
export const SETTLEMENTS_DATASET: ImportDataset = {
  id: "settlements",
  label: "结算流水",
  hint: "支付宝或后台导出的账务明细（发生时间、商户订单号、收入、支出……）。对方账号、备注不会保存",
  fields: [
    {
      key: "occurredAt",
      label: "发生时间",
      type: "datetime",
      required: true,
      aliases: ["发生时间", "入账时间", "结算时间", "账务时间"],
    },
    {
      key: "orderId",
      label: "订单号",
      type: "text",
      required: false,
      aliases: ["商户订单号", "淘宝订单号", "交易订单号", "业务订单号"],
    },
    {
      key: "serialNo",
      label: "流水号",
      type: "text",
      required: false,
      aliases: ["账务流水号", "业务流水号", "流水号"],
    },
    {
      key: "income",
      label: "收入金额",
      type: "money",
      required: false,
      aliases: ["收入金额", "收入", "入账金额", "结算金额"],
    },
    {
      key: "expense",
      label: "支出金额",
      type: "money",
      required: false,
      aliases: ["支出金额", "支出", "扣款金额"],
    },
    {
      key: "bizType",
      label: "业务类型",
      type: "text",
      required: false,
      aliases: ["业务类型", "账务类型", "收支类型"],
    },
  ],
  minOptional: 2,
  schema: z
    .object({
      occurredAt: dateTimeSchema,
      orderId: optional(textSchema),
      serialNo: optional(textSchema),
      income: optional(absMoneySchema),
      expense: optional(absMoneySchema),
      bizType: optional(textSchema),
    })
    .refine((row) => row.income !== undefined || row.expense !== undefined, {
      message: "收入和支出都没有",
    }),
  recordKey: (row) =>
    row.serialNo
      ? String(row.serialNo)
      : `${String(row.orderId ?? "")}:${String(row.occurredAt)}:${String(row.income ?? 0)}:${String(row.expense ?? 0)}`,
  bizDate: (row) => String(row.occurredAt).slice(0, 10),
};

/** 退款（M5-2）：后台退款管理导出。买家会员名、退款说明不保存。 */
export const REFUNDS_DATASET: ImportDataset = {
  id: "refunds",
  label: "退款",
  hint: "后台退款管理导出的表（退款编号、订单编号、退款金额、退款原因……）。买家会员名、退款说明不会保存",
  fields: [
    {
      key: "refundId",
      label: "退款编号",
      type: "text",
      required: true,
      aliases: ["退款编号", "退款单号", "退款ID", "退款id"],
    },
    {
      key: "orderId",
      label: "订单编号",
      type: "text",
      required: true,
      aliases: ["订单编号", "订单号", "主订单编号", "订单ID"],
    },
    {
      key: "amount",
      label: "退款金额",
      type: "money",
      required: true,
      aliases: ["买家退款金额", "退款金额", "实际退款金额"],
    },
    {
      key: "reason",
      label: "退款原因",
      type: "text",
      required: false,
      aliases: ["退款原因", "退货原因", "售后原因"],
    },
    {
      key: "status",
      label: "退款状态",
      type: "text",
      required: false,
      aliases: ["退款状态", "售后状态"],
    },
    {
      key: "appliedAt",
      label: "申请时间",
      type: "datetime",
      required: false,
      aliases: ["退款的申请时间", "退款申请时间", "申请时间"],
    },
    {
      key: "title",
      label: "商品标题",
      type: "text",
      required: false,
      aliases: ["宝贝标题", "商品标题", "商品名称"],
    },
  ],
  minOptional: 0,
  schema: z.object({
    refundId: textSchema,
    orderId: textSchema,
    amount: moneyYuanSchema,
    reason: optional(textSchema),
    status: optional(textSchema),
    appliedAt: optional(dateTimeSchema),
    title: optional(textSchema),
  }),
  recordKey: (row) => String(row.refundId),
  bizDate: (row) => (row.appliedAt ? String(row.appliedAt).slice(0, 10) : undefined),
};

/** 评价（M5-2）：只存评价原文、星级、商品和日期；买家昵称、头像、图片一律不存。 */
export const REVIEWS_DATASET: ImportDataset = {
  id: "reviews",
  label: "评价",
  hint: "后台评价管理导出的表（评价时间、评价内容、评价结果、宝贝……）。买家昵称不会保存",
  fields: [
    {
      key: "date",
      label: "评价日期",
      type: "date",
      required: true,
      aliases: ["评价时间", "评论时间", "评价日期"],
    },
    {
      key: "content",
      label: "评价内容",
      type: "text",
      required: true,
      aliases: ["评价内容", "评论内容", "初次评价内容", "初评内容"],
    },
    {
      key: "rating",
      label: "评价结果",
      type: "text",
      required: false,
      aliases: ["评价结果", "评价等级", "评分", "星级"],
    },
    {
      key: "itemId",
      label: "商品ID",
      type: "text",
      required: false,
      aliases: ["宝贝ID", "商品ID", "宝贝id", "商品id"],
    },
    {
      key: "itemTitle",
      label: "商品标题",
      type: "text",
      required: false,
      aliases: ["宝贝标题", "商品标题", "宝贝名称", "商品名称"],
    },
    {
      key: "reviewId",
      label: "评价编号",
      type: "text",
      required: false,
      aliases: ["评价编号", "评价ID", "评论ID"],
    },
  ],
  minOptional: 1,
  schema: z.object({
    date: bizDateSchema,
    content: textSchema,
    rating: optional(z.string().trim().min(1).max(20)),
    itemId: optional(z.string().trim().min(1).max(30)),
    itemTitle: optional(textSchema),
    reviewId: optional(z.string().trim().min(1).max(60)),
  }),
  recordKey: (row) => reviewKey(row),
  bizDate: (row) => String(row.date),
};

/** 评价去重键：有评价编号就用，没有就用日期 + 商品 + 内容的指纹。 */
export function reviewKey(row: Record<string, unknown>): string {
  if (typeof row.reviewId === "string" && row.reviewId) return row.reviewId;
  const text = `${String(row.itemId ?? "")}|${String(row.content ?? "")}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${String(row.date)}:${String(row.itemId ?? "-")}:${hash.toString(16).padStart(8, "0")}`;
}

export const IMPORT_DATASETS: readonly ImportDataset[] = [
  SHOP_DAILY_DATASET,
  PRODUCTS_DATASET,
  ORDERS_DATASET,
  SETTLEMENTS_DATASET,
  REFUNDS_DATASET,
  REVIEWS_DATASET,
];

/** 回传团队服务器的数据集（M5-2）：结算、退款、评价原文只留在本机。 */
export const TEAM_UPLOAD_DATASETS: ReadonlySet<string> = new Set([
  "shop_daily",
  "products",
  "orders",
  "market_items",
]);

/** 数据库数据集白名单（ecom-store 的 datasets 选项）。 */
export const IMPORT_DATASET_SCHEMAS: Readonly<Record<string, z.ZodType>> = Object.fromEntries(
  IMPORT_DATASETS.map((d) => [d.id, d.schema]),
);
