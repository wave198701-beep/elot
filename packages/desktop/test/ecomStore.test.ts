// EcomPilot M1-2：本地数据库（迁移、店铺、登录状态、采集记录、带溯源的数据）。
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  countSchema,
  moneyYuanSchema,
  textSchema,
  type CollectRequest,
  type Provenance,
} from "@ecom/core";
import { createEcomStore, EcomStoreError, openEcomDatabase } from "../src/main/ecom-store/index.js";

const dirs: string[] = [];
const dbs: DatabaseSync[] = [];
afterEach(() => {
  for (const db of dbs.splice(0)) {
    try {
      db.close();
    } catch {
      // 已关闭
    }
  }
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "ecom-store-"));
  dirs.push(dir);
  return dir;
}

const datasets = {
  SearchItems: z.object({ title: textSchema, price: moneyYuanSchema, sales: countSchema }),
  DailySales: z.object({ orders: countSchema, amount: moneyYuanSchema }),
};

let seq = 0;
function makeStore(db?: DatabaseSync) {
  const database = db ?? new DatabaseSync(":memory:");
  if (!db) dbs.push(database);
  return createEcomStore(database, {
    datasets,
    randomId: () => `id${String(++seq).padStart(10, "0")}`,
    now: () => new Date("2026-12-14T08:00:00.000Z"),
  });
}

function request(shopId: string, requestId: string): CollectRequest {
  return {
    requestId,
    shopId,
    resourceId: "items",
    expectedUrl: "https://s.taobao.com/search?q=cup",
    trigger: "manual",
    requestedAt: "2026-12-14T07:59:59.000Z",
  };
}

function pageProvenance(shopId: string) {
  return {
    kind: "page" as const,
    shopId,
    url: "https://s.taobao.com/search?q=cup",
    adapterId: "taobao",
    adapterVersion: "1.0.0",
    resourceId: "items",
    collectedAt: "2026-12-14T08:00:00.000Z",
  };
}

function fileProvenance(shopId: string, sha: string): Provenance {
  return {
    kind: "file",
    shopId,
    importId: "imp_0000000001",
    fileName: "日销售.csv",
    fileSha256: sha.repeat(64),
    importerId: "daily-sales-csv",
    importerVersion: "1.0.0",
    importedAt: "2026-12-14T08:00:00.000Z",
  };
}

describe("迁移与持久化", () => {
  it("重开数据库不重复迁移，数据还在", () => {
    const dir = tempDir();
    const db1 = openEcomDatabase(dir);
    const shop = makeStore(db1).createShop({ name: "示例店铺甲", platform: "taobao" });
    db1.close();
    const db2 = openEcomDatabase(dir);
    dbs.push(db2);
    const store = makeStore(db2);
    expect(store.listShops().map((s) => s.id)).toEqual([shop.id]);
    const ledger = db2.prepare("SELECT id FROM schema_migration").all();
    expect(ledger).toEqual([{ id: "ecom_0001_init" }]);
  });

  it("已发布的迁移被改过（校验和对不上）时拒绝启动", () => {
    const db = new DatabaseSync(":memory:");
    dbs.push(db);
    makeStore(db);
    db.prepare(
      "UPDATE schema_migration SET checksum = 'tampered' WHERE id = 'ecom_0001_init'",
    ).run();
    expect(() => makeStore(db)).toThrow(/checksum/);
  });
});

describe("店铺与登录状态", () => {
  it("新建、改名、删除；删除后不在列表里", () => {
    const store = makeStore();
    const a = store.createShop({
      name: " 示例店铺甲 ",
      platform: "taobao",
      proxy: "http://127.0.0.1:7890",
    });
    const b = store.createShop({ name: "示例店铺乙", platform: "tmall" });
    expect(a.name).toBe("示例店铺甲");
    expect(a.id).toMatch(/^shop_[a-z0-9]+$/);
    expect(store.updateShop({ id: b.id, name: "乙店（改名）", proxy: null }).name).toBe(
      "乙店（改名）",
    );
    store.deleteShop(a.id);
    expect(store.listShops().map((s) => s.id)).toEqual([b.id]);
    expect(store.getShop(a.id)).toBeNull();
  });

  it("不合格的输入被拒（空名、带密码的代理、未知平台）", () => {
    const store = makeStore();
    expect(() => store.createShop({ name: "  ", platform: "taobao" })).toThrow(EcomStoreError);
    expect(() =>
      store.createShop({ name: "店", platform: "taobao", proxy: "http://u:p@127.0.0.1:1" }),
    ).toThrow(EcomStoreError);
    expect(() => store.createShop({ name: "店", platform: "amazon" as "taobao" })).toThrow(
      EcomStoreError,
    );
  });

  it("登录状态：没记录过是 never_opened；记过后按店铺分开保存", () => {
    const store = makeStore();
    const a = store.createShop({ name: "甲", platform: "taobao" });
    const b = store.createShop({ name: "乙", platform: "taobao" });
    expect(store.getLoginState(a.id).status).toBe("never_opened");
    store.setLoginState({
      shopId: a.id,
      status: "logged_in",
      checkedAt: "2026-12-14T08:00:00.000Z",
      lastLoginAt: "2026-12-14T08:00:00.000Z",
      detail: "",
    });
    store.setLoginState({
      shopId: a.id,
      status: "expired",
      checkedAt: "2026-12-14T09:00:00.000Z",
      lastLoginAt: "2026-12-14T08:00:00.000Z",
      detail: "跳转到了登录页",
    });
    expect(store.getLoginState(a.id)).toMatchObject({
      status: "expired",
      detail: "跳转到了登录页",
    });
    expect(store.getLoginState(b.id).status).toBe("never_opened");
  });
});

describe("采集记录", () => {
  it("采集失败：只记采集记录和原因码，不写数据", () => {
    const store = makeStore();
    const shop = store.createShop({ name: "甲", platform: "taobao" });
    const out = store.recordCollect(
      request(shop.id, "req_0000000001"),
      {
        ok: false,
        requestId: "req_0000000001",
        shopId: shop.id,
        reason: "no_items_found",
        message: "",
        issues: [],
        durationMs: 30,
      },
      null,
    );
    expect(out).toMatchObject({ ok: false, reason: "no_items_found" });
    expect(store.queryRecords({ dataset: "SearchItems" })).toEqual([]);
    expect(store.listCollectRuns(shop.id)[0]).toMatchObject({
      ok: false,
      reason: "no_items_found",
      recordCount: 0,
    });
  });

  it("采集成功但数据缺字段：整次改记失败（schema_invalid），一条都不写", () => {
    const store = makeStore();
    const shop = store.createShop({ name: "甲", platform: "taobao" });
    const out = store.recordCollect(
      request(shop.id, "req_0000000002"),
      {
        ok: true,
        requestId: "req_0000000002",
        shopId: shop.id,
        adapterId: "taobao",
        adapterVersion: "1.0.0",
        resourceId: "items",
        schemaName: "SearchItems",
        data: {},
        recordCount: 2,
        provenance: pageProvenance(shop.id),
        durationMs: 40,
        fromCache: false,
      },
      {
        dataset: "SearchItems",
        items: [
          { recordKey: "1", data: { title: "杯子", price: 39.9, sales: 10 } },
          { recordKey: "2", data: { title: "杯子", sales: 10 } },
        ],
      },
    );
    expect(out).toMatchObject({ ok: false, reason: "schema_invalid" });
    expect(store.queryRecords({ dataset: "SearchItems" })).toEqual([]);
    expect(store.listCollectRuns(shop.id)[0]).toMatchObject({
      ok: false,
      reason: "schema_invalid",
    });
  });

  it("采集成功：数据入库，每行能查到店铺、来源页面、采集时间、适配器版本", () => {
    const store = makeStore();
    const shop = store.createShop({ name: "甲", platform: "taobao" });
    const out = store.recordCollect(
      request(shop.id, "req_0000000003"),
      {
        ok: true,
        requestId: "req_0000000003",
        shopId: shop.id,
        adapterId: "taobao",
        adapterVersion: "1.0.0",
        resourceId: "items",
        schemaName: "SearchItems",
        data: {},
        recordCount: 1,
        provenance: pageProvenance(shop.id),
        durationMs: 40,
        fromCache: false,
      },
      {
        dataset: "SearchItems",
        items: [{ recordKey: "item-1", data: { title: "保温杯", price: 39.9, sales: 1200 } }],
      },
    );
    expect(out.ok).toBe(true);
    const [row] = store.queryRecords({ dataset: "SearchItems", shopId: shop.id });
    expect(row?.data).toEqual({ title: "保温杯", price: 39.9, sales: 1200 });
    expect(row?.runId).toBe(out.runId);
    expect(row?.provenance).toMatchObject({
      kind: "page",
      shopId: shop.id,
      url: "https://s.taobao.com/search?q=cup",
      adapterVersion: "1.0.0",
      collectedAt: "2026-12-14T08:00:00.000Z",
    });
  });

  it("结果和请求对不上时拒绝记录", () => {
    const store = makeStore();
    const shop = store.createShop({ name: "甲", platform: "taobao" });
    expect(() =>
      store.recordCollect(
        request(shop.id, "req_0000000004"),
        {
          ok: false,
          requestId: "req_0000000999",
          shopId: shop.id,
          reason: "cancelled",
          message: "",
          issues: [],
          durationMs: 1,
        },
        null,
      ),
    ).toThrow(EcomStoreError);
  });
});

describe("数据写入与查询", () => {
  it("重复导入同一批：全部 unchanged，总数不变；内容变了才更新并换成新溯源", () => {
    const store = makeStore();
    const shop = store.createShop({ name: "甲", platform: "taobao" });
    const batch = [
      { recordKey: "2026-12-01", bizDate: "2026-12-01", data: { orders: 10, amount: 100 } },
      { recordKey: "2026-12-02", bizDate: "2026-12-02", data: { orders: 12, amount: 130.5 } },
    ];
    expect(store.writeRecords(shop.id, "DailySales", batch, fileProvenance(shop.id, "a"))).toEqual({
      ok: true,
      inserted: 2,
      updated: 0,
      unchanged: 0,
    });
    expect(
      store.writeRecords(shop.id, "DailySales", batch, fileProvenance(shop.id, "a")),
    ).toMatchObject({
      inserted: 0,
      unchanged: 2,
    });
    const changed = [{ ...batch[1]!, data: { orders: 13, amount: 140 } }];
    expect(
      store.writeRecords(shop.id, "DailySales", changed, fileProvenance(shop.id, "b")),
    ).toMatchObject({
      updated: 1,
    });
    const rows = store.queryRecords({
      dataset: "DailySales",
      shopId: shop.id,
      fromDate: "2026-12-02",
      toDate: "2026-12-31",
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.data).toEqual({ orders: 13, amount: 140 });
    expect(rows[0]?.provenance).toMatchObject({ kind: "file", fileSha256: "b".repeat(64) });
  });

  it("整批里有一行越界：整批不写，返回 value_out_of_range 和行号", () => {
    const store = makeStore();
    const shop = store.createShop({ name: "甲", platform: "taobao" });
    const out = store.writeRecords(
      shop.id,
      "DailySales",
      [
        { recordKey: "a", bizDate: "2026-12-01", data: { orders: 1, amount: 1 } },
        { recordKey: "b", bizDate: "2026-12-02", data: { orders: -5, amount: 1 } },
      ],
      fileProvenance(shop.id, "c"),
    );
    expect(out).toMatchObject({ ok: false, reason: "value_out_of_range" });
    if (!out.ok) expect(out.issues[0]?.path).toBe("1.orders");
    expect(store.queryRecords({ dataset: "DailySales" })).toEqual([]);
  });

  it("溯源店铺与写入店铺不一致、店铺已删除时拒绝", () => {
    const store = makeStore();
    const a = store.createShop({ name: "甲", platform: "taobao" });
    const b = store.createShop({ name: "乙", platform: "taobao" });
    const item = [{ recordKey: "x", data: { orders: 1, amount: 1 } }];
    expect(() => store.writeRecords(a.id, "DailySales", item, fileProvenance(b.id, "d"))).toThrow(
      EcomStoreError,
    );
    store.deleteShop(b.id);
    expect(() => store.writeRecords(b.id, "DailySales", item, fileProvenance(b.id, "d"))).toThrow(
      EcomStoreError,
    );
  });

  it("删除店铺后，已入库数据保留，溯源仍可查", () => {
    const store = makeStore();
    const shop = store.createShop({ name: "甲", platform: "taobao" });
    store.writeRecords(
      shop.id,
      "DailySales",
      [{ recordKey: "x", data: { orders: 1, amount: 1 } }],
      fileProvenance(shop.id, "e"),
    );
    store.deleteShop(shop.id);
    expect(store.queryRecords({ dataset: "DailySales" })[0]?.provenance.shopId).toBe(shop.id);
  });

  it("只认登记过的数据集；注入式的数据集名、店铺 ID、日期全部被拒", () => {
    const store = makeStore();
    const shop = store.createShop({ name: "甲", platform: "taobao" });
    const item = [{ recordKey: "x", data: { orders: 1, amount: 1 } }];
    expect(() =>
      store.writeRecords(shop.id, "Unknown", item, fileProvenance(shop.id, "f")),
    ).toThrow(EcomStoreError);
    expect(() => store.queryRecords({ dataset: "DailySales; DROP TABLE records" })).toThrow(
      EcomStoreError,
    );
    expect(() => store.queryRecords({ dataset: "DailySales", shopId: "x' OR 1=1 --" })).toThrow();
    expect(() =>
      store.queryRecords({ dataset: "DailySales", fromDate: "2026-12-01' OR '1'='1" }),
    ).toThrow(EcomStoreError);
    expect(store.queryRecords({ dataset: "DailySales", limit: 100000 })).toEqual([]);
  });
});
