// EcomPilot M2-1：指标口径表、数据库按天汇总、AI 工具 ecom_metrics（按口径算指标、缺数据标出、带来源）。
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  dailyMetricValue,
  ECOM_DATASET_SCHEMAS,
  type EcomToolPorts,
  ecomTools,
  METRICS,
  metricById,
  periodMetricValue,
  runEcomTool,
} from "@ecom/core";
import { createImportService } from "../src/main/ecom-import/index.js";
import { createEcomStore } from "../src/main/ecom-store/index.js";

const utf8 = (text: string) => new TextEncoder().encode(text);

async function setup() {
  const db = new DatabaseSync(":memory:");
  let seq = 0;
  const randomId = () => `id${String(++seq).padStart(10, "0")}`;
  const store = createEcomStore(db, { datasets: ECOM_DATASET_SCHEMAS, randomId });
  const shopA = store.createShop({ name: "甲店", platform: "taobao" });
  const shopB = store.createShop({ name: "乙店", platform: "taobao" });
  const imports = createImportService({
    getStore: () => store,
    randomId,
    now: () => new Date("2026-12-15T02:00:00.000Z"),
  });
  const load = async (shopId: string, name: string, csv: string) =>
    imports.commit((await imports.preview(shopId, name, utf8(csv))).token);
  await load(
    shopA.id,
    "甲店日报.csv",
    "统计日期,访客数,支付金额,支付买家数\n2026-12-12,100,500,5\n2026-12-13,200,1500,10\n2026-12-14,300,900,6\n",
  );
  await load(
    shopA.id,
    "甲店订单.csv",
    [
      "订单编号,下单时间,实付金额,订单状态",
      "o1,2026-12-13 10:00:00,100,交易成功",
      "o2,2026-12-13 11:00:00,50.5,退款成功",
      "o3,2026-12-13 23:30:00,20,交易成功",
      "o4,2026-12-14 09:00:00,80,退款中",
    ].join("\n"),
  );
  await load(shopB.id, "乙店日报.csv", "统计日期,访客数,支付转化率\n2026-12-14,50,4.5\n");
  const ports: EcomToolPorts = {
    now: () => new Date("2026-12-15T02:00:00.000Z"),
    listShops: () =>
      store
        .listShops()
        .map((shop) => ({ shop, login: store.getLoginState(shop.id), windowOpen: false })),
    summarizeRecords: () => store.summarizeRecords(),
    queryRecords: (q) => store.queryRecords(q),
    dailyTotals: (q) => store.dailyTotals(q),
  };
  const call = async (input: unknown) => {
    const tool = ecomTools(ports).find((t) => t.name === "ecom_metrics");
    if (!tool) throw new Error("no ecom_metrics");
    const out = await runEcomTool(tool, ports, input);
    if (!out.ok) throw new Error(out.message);
    return out.result as Record<string, any>;
  };
  return { store, shopA, shopB, call };
}

describe("指标口径表", () => {
  it("每个指标都有定义、单位、来源、方向；ID 不重复", () => {
    expect(new Set(METRICS.map((m) => m.id)).size).toBe(METRICS.length);
    for (const m of METRICS) {
      expect(m.label.length).toBeGreaterThan(0);
      expect(m.definition.length).toBeGreaterThan(10);
      expect(m.sources.length).toBeGreaterThan(0);
    }
  });

  it("比率类：当天有平台值用平台值；多天用合计分子 ÷ 合计分母", () => {
    const conv = metricById("conversionRate")!;
    const day = (sums: Record<string, number | null>) => ({
      shopId: "s",
      date: "2026-12-14",
      count: 1,
      sums,
      matched: null,
      sources: [],
    });
    expect(dailyMetricValue(conv, day({ conversionRate: 4.5, payBuyers: 1, visitors: 100 }))).toBe(
      4.5,
    );
    expect(dailyMetricValue(conv, day({ payBuyers: 5, visitors: 200 }))).toBe(2.5);
    expect(dailyMetricValue(conv, day({ visitors: 200 }))).toBeNull();
    expect(
      periodMetricValue(conv, [
        day({ payBuyers: 5, visitors: 100 }),
        day({ payBuyers: 10, visitors: 400 }),
      ]),
    ).toBe(3);
  });
});

describe("数据库按天汇总", () => {
  it("订单按下单日期汇总条数、金额、含「退款」的条数；来源去掉行号后去重", async () => {
    const { store, shopA } = await setup();
    const rows = store.dailyTotals({
      dataset: "orders",
      shopId: shopA.id,
      fromDate: "2026-12-12",
      toDate: "2026-12-14",
      sumFields: ["paidAmount"],
      countContains: { field: "status", text: "退款" },
    });
    expect(rows.map((r) => [r.date, r.count, r.sums.paidAmount, r.matched])).toEqual([
      ["2026-12-13", 3, 170.5, 1],
      ["2026-12-14", 1, 80, 1],
    ]);
    expect(rows[0]?.sources).toHaveLength(1);
    expect(rows[0]?.sources[0]).toMatchObject({ kind: "file", fileName: "甲店订单.csv" });
  });

  it("字段名不合法、数据集没登记时拒绝", async () => {
    const { store } = await setup();
    const base = { fromDate: "2026-12-12", toDate: "2026-12-14" };
    expect(() =>
      store.dailyTotals({ ...base, dataset: "orders", sumFields: ["paidAmount') --"] }),
    ).toThrow("字段名不合法");
    expect(() => store.dailyTotals({ ...base, dataset: "users", sumFields: [] })).toThrow(
      "没有登记",
    );
  });
});

describe("AI 工具 ecom_metrics", () => {
  it("默认最近 7 天（到昨天）；每天的值、合计、缺数据的日期、来源", async () => {
    const { shopA, call } = await setup();
    const out = await call({
      shopId: shopA.id,
      metrics: ["visitors", "payAmount", "conversionRate", "avgOrderValue"],
    });
    expect(out).toMatchObject({ ok: true, fromDate: "2026-12-08", toDate: "2026-12-14" });
    const shop = out.shops[0];
    expect(shop.period).toEqual({
      visitors: 600,
      payAmount: 2900,
      conversionRate: 3.5,
      avgOrderValue: 138.1,
    });
    expect(shop.days.find((d: any) => d.date === "2026-12-13").values).toEqual({
      visitors: 200,
      payAmount: 1500,
      conversionRate: 5,
      avgOrderValue: 150,
    });
    expect(shop.missingDates.shop_daily).toEqual([
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
    ]);
    expect(shop.sources).toEqual(["导入的文件「甲店日报.csv」（2026-12-15 10:00 北京时间 导入）"]);
    expect(out.metrics.map((m: any) => m.id)).toEqual([
      "visitors",
      "payAmount",
      "conversionRate",
      "avgOrderValue",
    ]);
    expect(out.rule).toContain("口径");
  });

  it("订单类指标：订单数、实付金额、退款订单占比", async () => {
    const { shopA, call } = await setup();
    const out = await call({
      shopId: shopA.id,
      metrics: ["orderCount", "orderAmount", "refundOrderRate"],
      fromDate: "2026-12-13",
      toDate: "2026-12-14",
    });
    expect(out.shops[0].period).toEqual({ orderCount: 4, orderAmount: 250.5, refundOrderRate: 50 });
    expect(out.shops[0].days[0].values).toEqual({
      orderCount: 3,
      orderAmount: 170.5,
      refundOrderRate: 33.33,
    });
  });

  it("多个店铺分开算；没数据的店铺 hasData=false；日期范围不合法时说明", async () => {
    const { call } = await setup();
    const out = await call({
      metrics: ["visitors", "conversionRate"],
      fromDate: "2026-12-14",
      toDate: "2026-12-14",
    });
    expect(
      out.shops.map((s: any) => [s.shop, s.hasData, s.period.visitors, s.period.conversionRate]),
    ).toEqual([
      ["甲店", true, 300, 2],
      ["乙店", true, 50, 4.5],
    ]);
    const empty = await call({
      metrics: ["visitors"],
      fromDate: "2026-11-01",
      toDate: "2026-11-02",
    });
    expect(empty.shops.every((s: any) => s.hasData === false)).toBe(true);
    expect(await call({ fromDate: "2026-12-14", toDate: "2026-12-01" })).toMatchObject({
      ok: false,
    });
    expect(await call({ fromDate: "2026-01-01", toDate: "2026-12-01" })).toMatchObject({
      ok: false,
      message: expect.stringContaining("最多"),
    });
  });
});
