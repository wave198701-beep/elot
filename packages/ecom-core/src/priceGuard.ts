// M5-4 价格与活动专员、美工上传的纯逻辑：可动商品清单（白名单 + 底价）、改价护栏（一次最多 ±10%、不低于底价）、
// 商品编辑页地址、传图文件检查、活动日历。幅度上限 10%，改价单由人在值守台填，传图只放进空的图片位。
import { z } from "zod";
import { moneyYuanSchema } from "./fields.js";

/** 一次改价最多涨 / 降多少（%）。超过的改价单直接拒绝。 */
export const MAX_PRICE_CHANGE_PCT = 10;
/** 可动商品清单最多多少个。 */
export const MAX_ALLOWED_ITEMS = 200;
/** 活动日历最多多少条。 */
export const MAX_PROMOS = 50;
/** 活动报名截止前几天开始提醒。 */
export const PROMO_REMIND_DAYS = 3;
/** 传到商品上的图片最大多少字节（淘宝主图上限 3MB）。 */
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
export const UPLOAD_EXTENSIONS = [".jpg", ".jpeg", ".png"] as const;

/** 商品编辑页地址模板，{itemId} 换成商品编号。 */
export const DEFAULT_ITEM_EDIT_URL =
  "https://item.upload.taobao.com/sell/publish.htm?itemId={itemId}";
const ITEM_ID_RE = /^\d{6,20}$/;
const positiveMoney = moneyYuanSchema.refine((v) => v > 0, { message: "价格要大于 0" });

export function itemEditUrl(template: string, itemId: string): string {
  return template.replaceAll("{itemId}", encodeURIComponent(itemId));
}

/** 商品编辑页地址模板要是淘宝 / 天猫的 https 地址，并且带 {itemId}。 */
export function isAllowedEditUrlTemplate(value: string): boolean {
  if (!value.includes("{itemId}")) return false;
  try {
    const url = new URL(value.replaceAll("{itemId}", "1"));
    return url.protocol === "https:" && /(^|\.)(taobao|tmall)\.com$/.test(url.hostname);
  } catch {
    return false;
  }
}

export const allowedItemSchema = z.object({
  shopId: z.string().min(1).max(80),
  itemId: z.string().trim().regex(ITEM_ID_RE, "商品编号是 6～20 位数字"),
  title: z.string().trim().min(1).max(60),
  /** 底价（元）：改价不能低于它；不填 = 这个商品不能改价，只能传图。 */
  floor: positiveMoney.optional(),
});
export type AllowedItem = z.infer<typeof allowedItemSchema>;

export const promoSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(40),
  /** 报名截止日 YYYY-MM-DD（北京时间）。 */
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式是 YYYY-MM-DD"),
  note: z.string().trim().max(200).default(""),
});
export type Promo = z.infer<typeof promoSchema>;

/** 读回来的清单补齐、去掉坏的和重复的。 */
export function normalizeAllowedItems(raw: unknown): AllowedItem[] {
  if (!Array.isArray(raw)) return [];
  const out: AllowedItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const parsed = allowedItemSchema.safeParse(item);
    if (!parsed.success) continue;
    const key = `${parsed.data.shopId}:${parsed.data.itemId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(parsed.data);
  }
  return out.slice(0, MAX_ALLOWED_ITEMS);
}

export function normalizePromos(raw: unknown): Promo[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((p) => promoSchema.safeParse(p))
    .filter((p) => p.success)
    .map((p) => p.data)
    .slice(0, MAX_PROMOS);
}

const cents = (yuan: number) => Math.round(yuan * 100);

/**
 * 改价护栏。current 是改前价格（页面上读到的或商品表里的）；不知道时只查底价，执行时用页面上的价格再查一次。
 */
export function checkPriceChange(input: {
  item: AllowedItem | undefined;
  next: number;
  current?: number;
}): { ok: true } | { ok: false; reason: string } {
  const { item, next, current } = input;
  if (!item) return { ok: false, reason: "这个商品不在可动商品清单里" };
  if (item.floor === undefined) return { ok: false, reason: "这个商品没设底价，不能改价" };
  if (!Number.isFinite(next) || next <= 0) return { ok: false, reason: "新价格不对" };
  if (cents(next) < cents(item.floor))
    return { ok: false, reason: `新价格 ${next.toFixed(2)} 低于底价 ${item.floor.toFixed(2)}` };
  if (current !== undefined && current > 0) {
    if (cents(next) === cents(current)) return { ok: false, reason: "新价格和现在一样" };
    const pct = (Math.abs(next - current) / current) * 100;
    if (pct > MAX_PRICE_CHANGE_PCT + 1e-9)
      return {
        ok: false,
        reason: `一次改了 ${pct.toFixed(1)}%，超过上限 ${MAX_PRICE_CHANGE_PCT}%（${current.toFixed(2)} → ${next.toFixed(2)}）`,
      };
  }
  return { ok: true };
}

/** 页面上读到的价格文字 → 数字（读不出返回 undefined）。 */
export function parsePagePrice(text: string | undefined): number | undefined {
  if (!text) return undefined;
  const value = Number(text.replace(/[,，\s¥￥元]/g, ""));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/** 传图文件：扩展名和大小。 */
export function checkUploadFile(file: { name: string; size: number }): string | null {
  const lower = file.name.toLowerCase();
  if (!UPLOAD_EXTENSIONS.some((ext) => lower.endsWith(ext))) return "只能传 jpg 或 png 图片";
  if (file.size <= 0) return "图片是空的";
  if (file.size > MAX_UPLOAD_BYTES) return "图片超过 3MB，淘宝主图传不上去";
  return null;
}

/** 快截止的活动（含今天、未来 PROMO_REMIND_DAYS 天）和已过期的。today 是北京时间日期。 */
export function duePromos(
  promos: readonly Promo[],
  today: string,
): { soon: Promo[]; past: Promo[] } {
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
  const t = day(today);
  const soon = promos
    .filter((p) => day(p.deadline) >= t && day(p.deadline) - t <= PROMO_REMIND_DAYS)
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
  const past = promos.filter((p) => day(p.deadline) < t);
  return { soon, past };
}

export function daysLeftText(deadline: string, today: string): string {
  const n = Math.round(
    (Date.parse(`${deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
  return n === 0 ? "今天截止" : `还有 ${n} 天`;
}

/** 界面提交的改价单 / 传图单 / 「改回原价」（1.0-B ④，按做过的那张改价单再出一张改价单）。 */
export const actionRequestSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("price_change"),
    shopId: z.string().min(1).max(80),
    itemId: z.string().trim().regex(ITEM_ID_RE),
    price: positiveMoney,
  }),
  z.object({
    kind: z.literal("image_upload"),
    shopId: z.string().min(1).max(80),
    itemId: z.string().trim().regex(ITEM_ID_RE),
    file: z.string().min(1).max(1000),
  }),
  z.object({
    kind: z.literal("price_revert"),
    approvalId: z.string().min(1).max(80),
  }),
]);
export type ActionRequest = z.infer<typeof actionRequestSchema>;
/** 直接针对某个商品的操作（「改回原价」先换算成改价再走这里）。 */
export type ItemActionRequest = Exclude<ActionRequest, { kind: "price_revert" }>;
