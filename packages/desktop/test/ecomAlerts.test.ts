// EcomPilot M2-3：规则告警（低库存、断货、指标异常下滑、退款突增、数据缺失、市场商品降价）与 AI 工具 ecom_alerts。
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  ECOM_DATASET_SCHEMAS,
  type EcomToolPorts,
  ecomTools,
  evaluateAlerts,
  METRICS,
  runEcomTool,
} from "@ecom/core";
import { createImportService } from "../src/main/ecom-import/index.js";
import { createEcomStore } from "../src/main/ecom-store/index.js";

const series = (entries: Record<string, number | null>) => new Map(Object.entries(entries));
const shopBase = {
  shopId: "s1",
  shopName: "甲店",
  metrics: new Map(),
  metricSources: ["导入的文件「日报.csv」"],
  products: [],
  marketItems: [],
};

describe("规则告警（纯函数）", () => {
  it("库存：0 是断货（红），低于阈值是低库存（黄），阈值可调", () => {
    const products = [
      { productId: "p1", title: "连衣裙", stock: 0, source: "f" },
      { productId: "p2", title: "毛衣", stock: 8, source: "f" },
      { productId: "p3", title: "外套", stock: 50, source: "f" },
      { productId: "p4", title: "围巾", source: "f" },
    ];
    const alerts = evaluateAlerts({
      date: "2026-12-14",
      defs: METRICS,
      shops: [{ ...shopBase, products }],
    });
    expect(alerts.map((a) => [a.rule, a.level, a.detail])).toEqual([
      ["out_of_stock", "alert", "连衣裙（p1）库存为 0"],
      ["low_stock", "warn", "毛衣（p2）库存只剩 8（低于 10）"],
    ]);
    const strict = evaluateAlerts({
      date: "2026-12-14",
      defs: METRICS,
      shops: [{ ...shopBase, products }],
      settings: { lowStock: 60, disabled: ["out_of_stock"] },
    });
    expect(strict.map((a) => a.detail)).toEqual([
      "毛衣（p2）库存只剩 8（低于 60）",
      "外套（p3）库存只剩 50（低于 60）",
    ]);
  });

  it("指标异常下滑（红）、退款突增；只有不好的方向才告警", () => {
    const metrics = new Map([
      ["visitors", series({ "2026-12-13": 1000, "2026-12-14": 400 })],
      ["payAmount", series({ "2026-12-13": 1000, "2026-12-14": 3000 })],
      ["refundOrderRate", series({ "2026-12-13": 2, "2026-12-14": 6 })],
      ["orderCount", series({ "2026-12-13": 50, "2026-12-14": 50 })],
    ]);
    const alerts = evaluateAlerts({
      date: "2026-12-14",
      defs: METRICS,
      shops: [{ ...shopBase, metrics }],
    });
    expect(alerts.map((a) => [a.rule, a.title])).toEqual([
      ["metric_drop", "「甲店」访客数异常下滑"],
      ["refund_spike", "「甲店」退款订单占比上升"],
    ]);
    expect(alerts[0]?.sources).toEqual(["导入的文件「日报.csv」"]);
  });

  it("数据缺失：前 7 天有、当天没有才提醒；日报和订单分开", () => {
    const metrics = new Map([
      ["visitors", series({ "2026-12-12": 100 })],
      ["orderCount", series({ "2026-12-14": 5 })],
    ]);
    const alerts = evaluateAlerts({
      date: "2026-12-14",
      defs: METRICS,
      shops: [{ ...shopBase, metrics }],
    });
    expect(alerts.map((a) => [a.rule, a.title])).toEqual([
      ["data_missing", "「甲店」2026-12-14 缺少店铺日报（访客、支付金额等）数据"],
    ]);
  });

  it("市场商品降价：比上一次采集低 10% 以上（20% 以上标红）", () => {
    const marketItems = [
      {
        date: "2026-12-10",
        itemId: "111",
        title: "竞品 A",
        price: 100,
        shopName: "对手店",
        source: "p1",
      },
      {
        date: "2026-12-14",
        itemId: "111",
        title: "竞品 A",
        price: 75,
        shopName: "对手店",
        source: "p2",
      },
      { date: "2026-12-13", itemId: "222", title: "竞品 B", price: 100, source: "p3" },
      { date: "2026-12-14", itemId: "222", title: "竞品 B", price: 95, source: "p4" },
    ];
    const alerts = evaluateAlerts({
      date: "2026-12-14",
      defs: METRICS,
      shops: [{ ...shopBase, marketItems }],
    });
    expect(alerts).toEqual([
      expect.objectContaining({
        rule: "price_drop",
        level: "alert",
        detail: "对手店 的商品 111 从 100 元（2026-12-10）降到 75 元，降了 25%",
        sources: ["p1", "p2"],
        key: "2026-12-14|s1|price_drop|111",
      }),
    ]);
  });
});

describe("AI 工具 ecom_alerts", () => {
  it("从数据库读商品、指标算告警；带店铺名和规则名", async () => {
    const db = new DatabaseSync(":memory:");
    let seq = 0;
    const randomId = () => `id${String(++seq).padStart(10, "0")}`;
    const store = createEcomStore(db, { datasets: ECOM_DATASET_SCHEMAS, randomId });
    const shop = store.createShop({ name: "甲店", platform: "taobao" });
    const imports = createImportService({
      getStore: () => store,
      randomId,
      now: () => new Date("2026-12-15T02:00:00Z"),
    });
    const load = async (name: string, csv: string) =>
      imports.commit((await imports.preview(shop.id, name, new TextEncoder().encode(csv))).token);
    await load("商品.csv", "商品ID,商品标题,库存\n1001,连衣裙,0\n1002,毛衣,3\n1003,外套,99\n");
    await load("日报.csv", "统计日期,访客数\n2026-12-13,1000\n2026-12-14,300\n");
    const ports: EcomToolPorts = {
      now: () => new Date("2026-12-15T02:00:00Z"),
      listShops: () =>
        store
          .listShops()
          .map((s) => ({ shop: s, login: store.getLoginState(s.id), windowOpen: false })),
      summarizeRecords: () => store.summarizeRecords(),
      queryRecords: (q) => store.queryRecords(q),
      dailyTotals: (q) => store.dailyTotals(q),
    };
    const tool = ecomTools(ports).find((t) => t.name === "ecom_alerts")!;
    const out = (await runEcomTool(tool, ports, {})) as any;
    expect(out.result).toMatchObject({
      ok: true,
      date: "2026-12-14",
      count: { alert: 2, warn: 1 },
    });
    expect(out.result.alerts.map((a: any) => [a.ruleLabel, a.shop, a.detail])).toEqual([
      ["断货", "甲店", "连衣裙（1001）库存为 0"],
      ["指标异常下滑", "甲店", "访客数 300 人，比前一天 -70%（异常下滑）"],
      ["低库存", "甲店", "毛衣（1002）库存只剩 3（低于 10）"],
    ]);
    expect(out.result.alerts[0].sources[0]).toContain("商品.csv");
  });
});
