// 竞品监控（M2-7）：关注列表的商品 ID 解析、按采集记录算价格和销量变化。纯函数。
// 数据来自店铺窗口里采集的「市场商品」（搜索结果页、商品详情页），不自己去抓网页。
import { shiftDate } from "./anomaly.js";

export interface CompetitorWatch {
  shopId: string;
  itemId: string;
  /** 备注（如：对手 A 的主推款）。 */
  label: string;
  addedAt: string;
}

export const MAX_COMPETITORS_PER_SHOP = 50;
/** 超过几天没采集到算「数据旧了」。 */
export const COMPETITOR_STALE_DAYS = 3;

const ITEM_HOSTS = new Set([
  "item.taobao.com",
  "detail.tmall.com",
  "detail.tmall.hk",
  "chaoshi.detail.tmall.com",
]);

/** 从商品 ID 或商品链接里取出商品 ID；认不出返回 null。 */
export function parseCompetitorItemId(input: string): string | null {
  const text = input.trim();
  if (/^\d{5,20}$/.test(text)) return text;
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!ITEM_HOSTS.has(url.hostname)) return null;
    const id = url.searchParams.get("id") ?? "";
    return /^\d{5,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export interface CompetitorObservation {
  date: string;
  title: string;
  price?: number;
  salesText?: string;
  salesMin?: number;
  shopName?: string;
  source: string;
}

export interface CompetitorSummary {
  itemId: string;
  label: string;
  title: string | null;
  shopName: string | null;
  lastSeen: string | null;
  stale: boolean;
  latestPrice: number | null;
  previousPrice: { date: string; price: number } | null;
  priceChangePct: number | null;
  minPrice30d: number | null;
  maxPrice30d: number | null;
  latestSales: string | null;
  salesChange: number | null;
  daysObserved: number;
  /** 一句话说明。 */
  summary: string;
  sources: string[];
}

/** 一个商品的变化（observations 为这个商品在 today 前 30 天内的采集记录，顺序不限）。 */
export function summarizeCompetitor(
  watch: Pick<CompetitorWatch, "itemId" | "label">,
  observations: readonly CompetitorObservation[],
  today: string,
): CompetitorSummary {
  const from = shiftDate(today, -30);
  // 同一天多次采集取最后一条（传入顺序靠后的）。
  const byDay = new Map<string, CompetitorObservation>();
  for (const o of observations) if (o.date >= from && o.date <= today) byDay.set(o.date, o);
  const days = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
  const name = watch.label || watch.itemId;
  if (days.length === 0) {
    return {
      itemId: watch.itemId,
      label: watch.label,
      title: null,
      shopName: null,
      lastSeen: null,
      stale: true,
      latestPrice: null,
      previousPrice: null,
      priceChangePct: null,
      minPrice30d: null,
      maxPrice30d: null,
      latestSales: null,
      salesChange: null,
      daysObserved: 0,
      summary: `${name}：最近 30 天没有采集到。请在店铺窗口打开这个商品页，再让 AI 采集「商品详情」。`,
      sources: [],
    };
  }
  const latest = days[days.length - 1]!;
  const priced = days.filter((d) => d.price !== undefined);
  const latestPriced = priced[priced.length - 1];
  const previous = [...priced]
    .reverse()
    .find((d) => d.date < (latestPriced?.date ?? "") && d.price !== latestPriced?.price);
  const prices = priced.map((d) => d.price!);
  const withSales = days.filter((d) => d.salesMin !== undefined);
  const salesChange =
    withSales.length >= 2
      ? withSales[withSales.length - 1]!.salesMin! - withSales[withSales.length - 2]!.salesMin!
      : null;
  const stale = shiftDate(latest.date, COMPETITOR_STALE_DAYS) < today;
  const priceChangePct =
    latestPriced && previous
      ? Math.round(((latestPriced.price! - previous.price!) / previous.price!) * 1000) / 10
      : null;
  const parts = [`${name}（${latest.title.slice(0, 24)}）`];
  if (latestPriced) {
    parts.push(`现价 ${latestPriced.price} 元`);
    if (previous && priceChangePct !== null) {
      parts.push(
        `${previous.date} 是 ${previous.price} 元，${priceChangePct < 0 ? "降" : "涨"}了 ${Math.abs(priceChangePct)}%`,
      );
    } else if (priced.length > 1) {
      parts.push("价格没变");
    }
  }
  if (latest.salesText) parts.push(`销量「${latest.salesText}」`);
  parts.push(`最后采集 ${latest.date}${stale ? "（数据旧了，建议重新采集）" : ""}`);
  return {
    itemId: watch.itemId,
    label: watch.label,
    title: latest.title,
    shopName: latest.shopName ?? null,
    lastSeen: latest.date,
    stale,
    latestPrice: latestPriced?.price ?? null,
    previousPrice: previous ? { date: previous.date, price: previous.price! } : null,
    priceChangePct,
    minPrice30d: prices.length ? Math.min(...prices) : null,
    maxPrice30d: prices.length ? Math.max(...prices) : null,
    latestSales: latest.salesText ?? null,
    salesChange,
    daysObserved: days.length,
    summary: parts.join("，"),
    sources: [...new Set(days.slice(-3).map((d) => d.source))],
  };
}
