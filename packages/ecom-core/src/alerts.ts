// 规则告警（M2-3）：低库存、断货、指标异常下滑、退款突增、数据缺失、市场商品降价。
// 纯函数：输入某天各店的指标、商品、市场商品数据，输出告警列表（每条带规则、级别、说明、来源）。
// 推广花费异常要等有推广报表可导入后再加。
import { type AnomalyFinding, detectAnomaly, shiftDate } from "./anomaly.js";
import type { MetricDefinition } from "./metrics.js";

export type AlertRuleId =
  | "low_stock"
  | "out_of_stock"
  | "metric_drop"
  | "refund_spike"
  | "data_missing"
  | "price_drop";

export interface AlertSettings {
  /** 库存小于等于多少算低库存。 */
  lowStock: number;
  /** 市场商品降价多少（%）告警。 */
  priceDropPct: number;
  /** 关掉的规则。 */
  disabled: AlertRuleId[];
}

export const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  lowStock: 10,
  priceDropPct: 10,
  disabled: [],
};

export const ALERT_RULE_LABELS: Record<AlertRuleId, string> = {
  low_stock: "低库存",
  out_of_stock: "断货",
  metric_drop: "指标异常下滑",
  refund_spike: "退款突增",
  data_missing: "数据缺失",
  price_drop: "市场商品降价",
};

export interface Alert {
  /** 同一天同一店铺同一对象只出一条（用于去重、推送不重复）。 */
  key: string;
  rule: AlertRuleId;
  level: "alert" | "warn";
  shopId: string;
  date: string;
  title: string;
  detail: string;
  /** 来源说明（给人看）。 */
  sources: string[];
}

export interface AlertShopInput {
  shopId: string;
  shopName: string;
  /** 指标 → 日期 → 值（至少含 date 和前 7 天）。 */
  metrics: ReadonlyMap<string, ReadonlyMap<string, number | null>>;
  metricSources: readonly string[];
  /** 店铺的商品（最新导入）。 */
  products: ReadonlyArray<{ productId: string; title: string; stock?: number; source: string }>;
  /** 店铺采集的市场商品（date 前 30 天到 date）。 */
  marketItems: ReadonlyArray<{
    date: string;
    itemId: string;
    title: string;
    price?: number;
    shopName?: string;
    source: string;
  }>;
}

const ORDER_METRICS = new Set(["orderCount", "orderAmount", "refundOrderRate"]);

export function evaluateAlerts(input: {
  date: string;
  defs: readonly MetricDefinition[];
  shops: readonly AlertShopInput[];
  settings?: Partial<AlertSettings>;
}): Alert[] {
  const settings = { ...DEFAULT_ALERT_SETTINGS, ...input.settings };
  const on = (rule: AlertRuleId) => !settings.disabled.includes(rule);
  const alerts: Alert[] = [];
  const push = (a: Omit<Alert, "key" | "date">, subject: string) =>
    alerts.push({ ...a, date: input.date, key: `${input.date}|${a.shopId}|${a.rule}|${subject}` });

  for (const shop of input.shops) {
    // 库存。
    for (const p of shop.products) {
      if (p.stock === undefined) continue;
      if (p.stock === 0 && on("out_of_stock")) {
        push(
          {
            rule: "out_of_stock",
            level: "alert",
            shopId: shop.shopId,
            title: `「${shop.shopName}」商品断货`,
            detail: `${p.title}（${p.productId}）库存为 0`,
            sources: [p.source],
          },
          p.productId,
        );
      } else if (p.stock > 0 && p.stock <= settings.lowStock && on("low_stock")) {
        push(
          {
            rule: "low_stock",
            level: "warn",
            shopId: shop.shopId,
            title: `「${shop.shopName}」商品库存低`,
            detail: `${p.title}（${p.productId}）库存只剩 ${p.stock}（低于 ${settings.lowStock}）`,
            sources: [p.source],
          },
          p.productId,
        );
      }
    }

    // 指标：异常下滑、退款突增、数据缺失。
    const findings: AnomalyFinding[] = input.defs.map((d) =>
      detectAnomaly(d, shop.metrics.get(d.id) ?? new Map(), input.date),
    );
    for (const f of findings) {
      if (f.metricId === "refundOrderRate") {
        if (on("refund_spike") && (f.level === "alert" || f.level === "warn") && f.good === false) {
          push(
            {
              rule: "refund_spike",
              level: f.level,
              shopId: shop.shopId,
              title: `「${shop.shopName}」退款订单占比上升`,
              detail: f.summary,
              sources: [...shop.metricSources],
            },
            f.metricId,
          );
        }
        continue;
      }
      if (on("metric_drop") && f.level === "alert" && f.good === false) {
        push(
          {
            rule: "metric_drop",
            level: "alert",
            shopId: shop.shopId,
            title: `「${shop.shopName}」${f.label}异常下滑`,
            detail: f.summary,
            sources: [...shop.metricSources],
          },
          f.metricId,
        );
      }
    }
    if (on("data_missing")) {
      // 前 7 天有过数据、当天却没有的数据集（日报类、订单类分开说）。
      for (const [group, label] of [
        [false, "店铺日报（访客、支付金额等）"],
        [true, "订单"],
      ] as const) {
        const defs = input.defs.filter((d) => ORDER_METRICS.has(d.id) === group);
        if (defs.length === 0) continue;
        const hadBefore = defs.some((d) => {
          const series = shop.metrics.get(d.id);
          for (let i = 1; i <= 7; i += 1)
            if (series?.get(shiftDate(input.date, -i)) != null) return true;
          return false;
        });
        const hasToday = defs.some((d) => shop.metrics.get(d.id)?.has(input.date));
        if (hadBefore && !hasToday) {
          push(
            {
              rule: "data_missing",
              level: "warn",
              shopId: shop.shopId,
              title: `「${shop.shopName}」${input.date} 缺少${label}数据`,
              detail: `前 7 天有${label}数据，${input.date} 没有。请导入当天的表格，或在店铺窗口里采集。`,
              sources: [],
            },
            group ? "orders" : "shop_daily",
          );
        }
      }
    }

    // 市场商品降价：当天价格比它上一次（30 天内）采集的价格低 priceDropPct% 以上。
    if (on("price_drop")) {
      const byItem = new Map<string, Array<AlertShopInput["marketItems"][number]>>();
      for (const item of shop.marketItems) {
        if (item.price === undefined) continue;
        byItem.set(item.itemId, [...(byItem.get(item.itemId) ?? []), item]);
      }
      for (const [itemId, rows] of byItem) {
        const today = rows.find((r) => r.date === input.date);
        const before = rows
          .filter((r) => r.date < input.date)
          .sort((a, b) => b.date.localeCompare(a.date))[0];
        if (!today?.price || !before?.price) continue;
        const dropPct = Math.round(((before.price - today.price) / before.price) * 1000) / 10;
        if (dropPct >= settings.priceDropPct) {
          push(
            {
              rule: "price_drop",
              level: dropPct >= settings.priceDropPct * 2 ? "alert" : "warn",
              shopId: shop.shopId,
              title: `市场商品降价：${today.title.slice(0, 30)}`,
              detail: `${today.shopName ? `${today.shopName} 的` : ""}商品 ${itemId} 从 ${before.price} 元（${before.date}）降到 ${today.price} 元，降了 ${dropPct}%`,
              sources: [before.source, today.source],
            },
            itemId,
          );
        }
      }
    }
  }
  const order = { alert: 0, warn: 1 } as const;
  return alerts.sort((a, b) => order[a.level] - order[b.level]);
}
