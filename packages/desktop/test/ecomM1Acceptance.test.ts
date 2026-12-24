// EcomPilot M1-9：M1 总验收里能自动化的部分。
// 两个店铺各自采集互不混；数据不合格返回原因码、不入库；每条入库数据都能查到店铺、来源、时间、适配器版本。
// 页面是人工编写的示例页面（fixtures/ecom-samples），不是真实页面。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import {
  ADAPTER_SCHEMA_BINDINGS,
  ECOM_DATASET_SCHEMAS,
  ecomTools,
  provenanceSchema,
  runEcomTool,
} from "@ecom/core";
import { loadAdapterManifests } from "../src/main/ecom-collect/index.js";
import { createImportService } from "../src/main/ecom-import/index.js";
import { createEcomStore } from "../src/main/ecom-store/index.js";
import { createEcomToolPorts } from "../src/main/ecom-shops/aiWiring.js";

const ADAPTERS = join(__dirname, "..", "ecom-adapters");
const sample = (name: string) =>
  readFileSync(join(__dirname, "fixtures", "ecom-samples", name), "utf8");

async function runInPage(html: string, url: string, source: string): Promise<unknown> {
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  try {
    return await (dom.window as unknown as { eval(code: string): unknown }).eval(source);
  } finally {
    dom.window.close();
  }
}

async function setup() {
  const db = new DatabaseSync(":memory:");
  let seq = 0;
  const randomId = () => `id${String(++seq).padStart(10, "0")}`;
  const store = createEcomStore(db, { datasets: ECOM_DATASET_SCHEMAS, randomId });
  const shopA = store.createShop({ name: "甲店", platform: "taobao" });
  const shopB = store.createShop({ name: "乙店", platform: "tmall" });
  const pages = new Map<string, { url: string; html: string; revision: number }>();
  const windows = {
    isOpen: (id: string) => pages.has(id),
    pageState: (id: string) => {
      const page = pages.get(id);
      return page ? { url: page.url, revision: page.revision } : null;
    },
    runCollector: (id: string, source: string) => {
      const page = pages.get(id);
      if (!page) throw new Error("closed");
      return runInPage(page.html, page.url, source);
    },
  };
  const loaded = await loadAdapterManifests(ADAPTERS);
  const ports = createEcomToolPorts(
    {
      getStore: () => store,
      windows: windows as never,
      schemas: ADAPTER_SCHEMA_BINDINGS,
      adaptersDir: ADAPTERS,
    },
    loaded.manifests,
  );
  const call = async (name: string, input: unknown) => {
    const tool = ecomTools(ports).find((t) => t.name === name);
    if (!tool) throw new Error(`no tool ${name}`);
    const out = await runEcomTool(tool, ports, input);
    if (!out.ok) throw new Error(out.message);
    return out.result as Record<string, unknown> & { rows?: Array<Record<string, unknown>> };
  };
  const show = (shopId: string, url: string, html: string) =>
    pages.set(shopId, { url, html, revision: (pages.get(shopId)?.revision ?? 0) + 1 });
  const imports = createImportService({ getStore: () => store, randomId });
  return { store, shopA, shopB, call, show, imports };
}

const SEARCH_URL = "https://s.taobao.com/search?q=%E8%BF%9E%E8%A1%A3%E8%A3%99";
const ITEM_URL = "https://detail.tmall.com/item.htm?id=623456789012";

describe("M1 总验收（自动部分）", () => {
  it("两个店铺各自采集、各自导入，按店铺查询互不混", async () => {
    const { shopA, shopB, call, show, imports } = await setup();
    show(shopA.id, SEARCH_URL, sample("taobao-search.html"));
    show(shopB.id, ITEM_URL, sample("taobao-item.html"));
    expect(
      await call("ecom_collect", { shopId: shopA.id, resourceId: "search-items" }),
    ).toMatchObject({ ok: true, saved: 3 });
    expect(
      await call("ecom_collect", { shopId: shopB.id, resourceId: "item-detail" }),
    ).toMatchObject({ ok: true, saved: 1 });
    const csv = new TextEncoder().encode("统计日期,访客数\n2026-12-13,100\n");
    imports.commit((await imports.preview(shopB.id, "乙店日报.csv", csv)).token);

    const a = await call("ecom_query_records", { dataset: "market_items", shopId: shopA.id });
    const b = await call("ecom_query_records", { dataset: "market_items", shopId: shopB.id });
    expect(a.rows).toHaveLength(3);
    expect(b.rows).toHaveLength(1);
    expect(new Set(a.rows!.map((r) => r.shopId))).toEqual(new Set([shopA.id]));
    expect(new Set(b.rows!.map((r) => r.shopId))).toEqual(new Set([shopB.id]));
    expect(
      (await call("ecom_query_records", { dataset: "shop_daily", shopId: shopA.id })).rows,
    ).toEqual([]);
    expect(
      (await call("ecom_query_records", { dataset: "shop_daily", shopId: shopB.id })).rows,
    ).toHaveLength(1);
  });

  it("数据不合格（价格超出范围）：返回原因码，不入库，采集记录里写明原因", async () => {
    const { store, shopA, call, show } = await setup();
    const tooExpensive = sample("taobao-item.html").replace("129.90", "9999999999");
    show(shopA.id, "https://item.taobao.com/item.htm?id=712345678901", tooExpensive);
    expect(
      await call("ecom_collect", { shopId: shopA.id, resourceId: "item-detail" }),
    ).toMatchObject({
      ok: false,
      reason: "value_out_of_range",
    });
    expect(store.queryRecords({ dataset: "market_items", limit: 10 })).toEqual([]);
    const runs = store.listCollectRuns(shopA.id);
    expect(runs[0]).toMatchObject({ reason: "value_out_of_range", recordCount: 0 });
    expect(Boolean(runs[0]?.ok)).toBe(false);
  });

  it("每条入库数据都能查到店铺、来源页面或文件、时间、适配器（导入器）版本", async () => {
    const { store, shopA, shopB, call, show, imports } = await setup();
    show(shopA.id, SEARCH_URL, sample("taobao-search.html"));
    await call("ecom_collect", { shopId: shopA.id, resourceId: "search-items" });
    const csv = new TextEncoder().encode("统计日期,访客数\n2026-12-13,100\n");
    imports.commit((await imports.preview(shopB.id, "乙店日报.csv", csv)).token);
    const all = Object.keys(ECOM_DATASET_SCHEMAS).flatMap((dataset) =>
      store.queryRecords({ dataset, limit: 1000 }),
    );
    expect(all.length).toBe(4);
    for (const row of all) {
      const p = provenanceSchema.parse(row.provenance);
      expect(p.shopId).toBe(row.shopId);
      if (p.kind === "page") {
        expect(p.url).toBe(SEARCH_URL);
        expect(`${p.adapterId}@${p.adapterVersion}`).toBe("taobao@0.1.0");
        expect(p.collectedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      } else if (p.kind === "file") {
        expect(p.fileName).toBe("乙店日报.csv");
        expect(p.importedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      } else {
        throw new Error(`unexpected provenance ${p.kind}`);
      }
    }
    // AI 查询结果里每一行也带来源说明。
    const rows = (await call("ecom_query_records", { dataset: "market_items" })).rows!;
    for (const row of rows) expect(row.source).toMatch(/北京时间 采集，taobao@0\.1\.0）$/);
  });
});
