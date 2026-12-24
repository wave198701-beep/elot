// EcomPilot M2-7：竞品监控（关注列表、价格销量变化、AI 工具）。数据来自店铺窗口采集的市场商品。
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import {
  ECOM_DATASET_SCHEMAS,
  type EcomToolPorts,
  ecomTools,
  parseCompetitorItemId,
  runEcomTool,
  summarizeCompetitor,
} from "@ecom/core";
import { createCompetitorStore } from "../src/main/ecom-shops/competitorStore.js";
import { createEcomStore } from "../src/main/ecom-store/index.js";

describe("竞品（纯函数）", () => {
  it("从链接或数字取商品 ID", () => {
    expect(parseCompetitorItemId("123456789012")).toBe("123456789012");
    expect(parseCompetitorItemId("https://item.taobao.com/item.htm?spm=a.b&id=600000000001")).toBe(
      "600000000001",
    );
    expect(parseCompetitorItemId("https://detail.tmall.com/item.htm?id=700000000002&skuId=1")).toBe(
      "700000000002",
    );
    expect(parseCompetitorItemId("https://evil.example.com/item.htm?id=600000000001")).toBeNull();
    expect(parseCompetitorItemId("javascript:alert(1)")).toBeNull();
    expect(parseCompetitorItemId("12")).toBeNull();
  });

  it("价格变化、30 天最高最低、销量变化、数据旧了", () => {
    const obs = [
      {
        date: "2026-12-01",
        title: "竞品连衣裙",
        price: 199,
        salesMin: 1000,
        salesText: "1000+人付款",
        source: "s1",
      },
      { date: "2026-12-10", title: "竞品连衣裙", price: 199, salesMin: 1500, source: "s2" },
      {
        date: "2026-12-14",
        title: "竞品连衣裙",
        price: 159,
        salesMin: 2000,
        salesText: "2000+人付款",
        shopName: "对手店",
        source: "s3",
      },
      { date: "2026-10-01", title: "太早", price: 99, source: "old" },
    ];
    const s = summarizeCompetitor({ itemId: "1", label: "对手主推" }, obs, "2026-12-15");
    expect(s).toMatchObject({
      latestPrice: 159,
      previousPrice: { date: "2026-12-10", price: 199 },
      priceChangePct: -20.1,
      minPrice30d: 159,
      maxPrice30d: 199,
      salesChange: 500,
      daysObserved: 3,
      stale: false,
      shopName: "对手店",
    });
    expect(s.summary).toBe(
      "对手主推（竞品连衣裙），现价 159 元，2026-12-10 是 199 元，降了 20.1%，销量「2000+人付款」，最后采集 2026-12-14",
    );
    expect(
      summarizeCompetitor({ itemId: "1", label: "" }, obs.slice(0, 1), "2026-12-15").stale,
    ).toBe(true);
    expect(summarizeCompetitor({ itemId: "9", label: "" }, [], "2026-12-15").summary).toContain(
      "最近 30 天没有采集到",
    );
  });
});

describe("关注列表与 AI 工具", () => {
  let dir: string | null = null;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it("加、去重改备注、上限、删除；AI 工具按采集记录给出变化，只看自己店铺的记录", async () => {
    dir = mkdtempSync(join(tmpdir(), "ecom-comp-"));
    const competitors = createCompetitorStore({
      dataDir: () => dir!,
      now: () => new Date("2026-12-15T02:00:00Z"),
    });
    const db = new DatabaseSync(":memory:");
    let seq = 0;
    const store = createEcomStore(db, {
      datasets: ECOM_DATASET_SCHEMAS,
      randomId: () => `id${String(++seq).padStart(10, "0")}`,
    });
    const a = store.createShop({ name: "甲店", platform: "taobao" });
    const b = store.createShop({ name: "乙店", platform: "taobao" });
    const page = (shopId: string, at: string) => ({
      kind: "page" as const,
      shopId,
      url: "https://item.taobao.com/item.htm?id=600000000001",
      adapterId: "taobao",
      adapterVersion: "0.1.0",
      resourceId: "item-detail",
      collectedAt: at,
    });
    const item = (date: string, price: number) => ({
      recordKey: `${date}:600000000001`,
      bizDate: date,
      data: { date, itemId: "600000000001", title: "竞品连衣裙", price, from: "detail" },
    });
    store.writeRecords(
      a.id,
      "market_items",
      [item("2026-12-12", 199)],
      page(a.id, "2026-12-12T02:00:00Z"),
    );
    store.writeRecords(
      a.id,
      "market_items",
      [item("2026-12-15", 149)],
      page(a.id, "2026-12-15T01:00:00Z"),
    );
    store.writeRecords(
      b.id,
      "market_items",
      [item("2026-12-15", 1)],
      page(b.id, "2026-12-15T01:00:00Z"),
    );

    const ports: EcomToolPorts = {
      now: () => new Date("2026-12-15T02:00:00Z"),
      listShops: () =>
        store
          .listShops()
          .map((s) => ({ shop: s, login: store.getLoginState(s.id), windowOpen: false })),
      summarizeRecords: () => store.summarizeRecords(),
      queryRecords: (q) => store.queryRecords(q),
      dailyTotals: (q) => store.dailyTotals(q),
      competitors,
    };
    const tools = ecomTools(ports);
    const call = async (name: string, input: unknown) =>
      ((await runEcomTool(tools.find((t) => t.name === name)!, ports, input)) as any).result;

    expect(
      await call("ecom_competitor_watch", {
        action: "add",
        shopId: a.id,
        item: "https://item.taobao.com/item.htm?id=600000000001",
      }),
    ).toMatchObject({ ok: true });
    await call("ecom_competitor_watch", {
      action: "add",
      shopId: a.id,
      item: "600000000001",
      label: "对手主推",
    });
    expect(await competitors.list(a.id)).toEqual([
      expect.objectContaining({ itemId: "600000000001", label: "对手主推" }),
    ]);
    expect(
      await call("ecom_competitor_watch", { action: "add", shopId: a.id, item: "不是链接" }),
    ).toMatchObject({ ok: false, message: expect.stringContaining("认不出商品 ID") });

    const out = await call("ecom_competitors", {});
    expect(out.count).toBe(1);
    expect(out.shops).toEqual([
      expect.objectContaining({
        shop: "甲店",
        items: [
          expect.objectContaining({
            latestPrice: 149,
            previousPrice: { date: "2026-12-12", price: 199 },
            priceChangePct: -25.1,
          }),
        ],
      }),
    ]);
    expect(out.shops[0].items[0].sources[0]).toContain("item.taobao.com");

    for (let i = 0; i < 49; i += 1)
      await competitors.add({ shopId: b.id, itemId: String(100000 + i), label: "" });
    await competitors.add({ shopId: b.id, itemId: "200000", label: "" });
    await expect(competitors.add({ shopId: b.id, itemId: "200001", label: "" })).rejects.toThrow(
      "最多关注 50 个",
    );

    expect(
      await call("ecom_competitor_watch", { action: "remove", shopId: a.id, item: "600000000001" }),
    ).toMatchObject({ ok: true });
    expect(
      await call("ecom_competitor_watch", { action: "remove", shopId: a.id, item: "600000000001" }),
    ).toMatchObject({ ok: false });
  });

  it("没接竞品监控时不提供这两个工具", () => {
    const ports = {
      now: () => new Date(),
      listShops: () => [],
      summarizeRecords: () => [],
      queryRecords: () => [],
      dailyTotals: () => [],
    } as EcomToolPorts;
    const names = ecomTools(ports).map((t) => t.name);
    expect(names).not.toContain("ecom_competitors");
    expect(names).not.toContain("ecom_competitor_watch");
  });
});
