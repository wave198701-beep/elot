// EcomPilot M1-8：内置采集规则（淘宝/天猫、生意参谋）用离线示例页面跑通整条链路：
// AI 调 ecom_collect → 采集运行时（页面匹配、登录、限速、读脚本）→ 在页面里跑脚本 → schema 校验 → 入库带页面溯源 → AI 查得到并带来源。
// 示例页面是人工编写的，不是真实页面（见 fixtures/ecom-samples/README.md）。
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import {
  ADAPTER_SCHEMA_BINDINGS,
  classifyPage,
  decodeNicknameCookie,
  ECOM_DATASET_SCHEMAS,
  ecomTools,
  runEcomTool,
  scrubSampleHtml,
  validateCollected,
} from "@ecom/core";
import { loadAdapterManifests } from "../src/main/ecom-collect/index.js";
import { createEcomStore } from "../src/main/ecom-store/index.js";
import { createEcomToolPorts } from "../src/main/ecom-shops/aiWiring.js";
import { createSampleSaver } from "../src/main/ecom-shops/sampleSaver.js";

const repo = join(__dirname, "..", "..", "..");
const ADAPTERS = join(repo, "packages", "desktop", "ecom-adapters");
const SAMPLES = join(__dirname, "fixtures", "ecom-samples");
const sample = (name: string) => readFileSync(join(SAMPLES, name), "utf8");
const collector = (adapter: string, file: string) =>
  readFileSync(join(ADAPTERS, adapter, "collectors", file), "utf8");

const SEARCH_URL = "https://s.taobao.com/search?q=%E8%BF%9E%E8%A1%A3%E8%A3%99";
const ITEM_URL = "https://item.taobao.com/item.htm?id=712345678901";
const SYCM_URL = "https://sycm.taobao.com/portal/home.htm";

/** 和店铺窗口一样：整段脚本在页面里执行，取最后一个表达式的值（Promise 等它完成）。 */
async function runInPage(html: string, url: string, source: string): Promise<unknown> {
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  try {
    return await (dom.window as unknown as { eval(code: string): unknown }).eval(source);
  } finally {
    dom.window.close();
  }
}

describe("适配器清单", () => {
  it("内置适配器都能加载，页面地址能匹配到对应规则，schema 都已登记", async () => {
    const loaded = await loadAdapterManifests(ADAPTERS);
    expect(loaded.errors).toEqual([]);
    expect(loaded.manifests.map((m) => m.id).sort()).toEqual(["sycm", "taobao", "taobao-seller"]);
    expect(classifyPage(loaded.manifests, SEARCH_URL)).toMatchObject({
      adapterId: "taobao",
      pageType: "search",
    });
    expect(classifyPage(loaded.manifests, "https://detail.tmall.com/item.htm?id=1")).toMatchObject({
      pageType: "item",
    });
    expect(classifyPage(loaded.manifests, SYCM_URL)).toMatchObject({
      adapterId: "sycm",
      authRequired: true,
    });
    expect(
      classifyPage(loaded.manifests, "https://myseller.taobao.com/home.htm/comment-manage/list"),
    ).toMatchObject({ adapterId: "taobao-seller", pageType: "reviews", authRequired: true });
    expect(
      classifyPage(loaded.manifests, "https://login.taobao.com/member/login.jhtml"),
    ).toBeNull();
    for (const manifest of loaded.manifests) {
      for (const page of manifest.pages) {
        for (const resource of page.resources) {
          expect(ADAPTER_SCHEMA_BINDINGS[resource.schema], resource.schema).toBeDefined();
          expect(
            ECOM_DATASET_SCHEMAS[ADAPTER_SCHEMA_BINDINGS[resource.schema]!.dataset],
          ).toBeDefined();
        }
      }
    }
  });
});

describe("采集脚本（离线示例页面）", () => {
  it("淘宝搜索：读出商品、价格（拆开的元素）、销量、店铺名、名次；跳过广告和重复", async () => {
    const raw = await runInPage(
      sample("taobao-search.html"),
      SEARCH_URL,
      collector("taobao", "search.js"),
    );
    const checked = validateCollected(ADAPTER_SCHEMA_BINDINGS.TaobaoSearchList!.schema, raw);
    expect(checked.ok, JSON.stringify(checked)).toBe(true);
    const data = raw as { keyword: string; items: Array<Record<string, unknown>> };
    expect(data.keyword).toBe("连衣裙");
    expect(data.items).toEqual([
      expect.objectContaining({
        itemId: "712345678901",
        title: "2026 冬季新款 法式复古 针织连衣裙 女",
        price: 129.9,
        salesText: "1万+人付款",
        salesMin: 10000,
        shopName: "示例女装旗舰店",
        rank: 1,
        from: "search",
      }),
      expect.objectContaining({
        itemId: "623456789012",
        price: 259,
        salesMin: 3000,
        shopName: "示例天猫店",
        rank: 2,
      }),
      expect.objectContaining({
        itemId: "734567890123",
        price: 89.5,
        salesText: "已售856",
        salesMin: 856,
        rank: 3,
      }),
    ]);
  });

  it("商品详情：标题、高亮价、销量、店铺名", async () => {
    const raw = await runInPage(
      sample("taobao-item.html"),
      ITEM_URL,
      collector("taobao", "item.js"),
    );
    expect(validateCollected(ADAPTER_SCHEMA_BINDINGS.TaobaoItemDetail!.schema, raw).ok).toBe(true);
    expect(raw).toMatchObject({
      itemId: "712345678901",
      title: "2026冬季新款法式复古针织连衣裙",
      price: 129.9,
      salesMin: 10000,
      shopName: "示例女装旗舰店",
      from: "detail",
    });
  });

  it("生意参谋：读出单日核心指标（千分位、万、%、¥）", async () => {
    const raw = await runInPage(sample("sycm-core.html"), SYCM_URL, collector("sycm", "core.js"));
    expect(validateCollected(ADAPTER_SCHEMA_BINDINGS.SycmCoreMetrics!.schema, raw).ok).toBe(true);
    expect(raw).toEqual({
      date: "2026-12-14",
      visitors: 12345,
      pageViews: 32100,
      payAmount: 56789.12,
      payBuyers: 456,
      conversionRate: 3.69,
      avgOrderValue: 124.53,
    });
  });

  it("生意参谋选了多天范围时不采，提示切到单日；空页面报没找到数据", async () => {
    expect(
      await runInPage(sample("sycm-range.html"), SYCM_URL, collector("sycm", "core.js")),
    ).toMatchObject({
      reason: "page_not_matched",
      message: expect.stringContaining("请切到单日"),
    });
    const empty = "<!DOCTYPE html><html><body><p>空</p></body></html>";
    // 空页面会等 5 秒看数据是否出现。
    expect(await runInPage(empty, SEARCH_URL, collector("taobao", "search.js"))).toMatchObject({
      reason: "no_items_found",
    });
  }, 15000);
});

describe("整条链路：AI 发起采集 → 入库 → AI 查询带来源", () => {
  async function setup() {
    const db = new DatabaseSync(":memory:");
    let seq = 0;
    const store = createEcomStore(db, {
      datasets: ECOM_DATASET_SCHEMAS,
      randomId: () => `id${String(++seq).padStart(10, "0")}`,
    });
    const shop = store.createShop({ name: "甲店", platform: "taobao" });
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
      return out.result as Record<string, unknown>;
    };
    const show = (url: string, html: string) =>
      pages.set(shop.id, { url, html, revision: (pages.get(shop.id)?.revision ?? 0) + 1 });
    return { store, shop, ports, call, show };
  }

  it("搜索页采集入库，AI 查市场商品看到页面来源", async () => {
    const { shop, ports, call, show } = await setup();
    expect(ecomTools(ports).map((t) => t.name)).toContain("ecom_collect");
    expect(
      await call("ecom_collect", { shopId: shop.id, resourceId: "search-items" }),
    ).toMatchObject({
      ok: false,
      message: expect.stringContaining("店铺窗口没有打开"),
    });
    show(SEARCH_URL, sample("taobao-search.html"));
    expect(await call("ecom_collect", { shopId: shop.id, resourceId: "search-items" })).toEqual({
      ok: true,
      saved: 3,
      dataset: "market_items",
    });
    const result = await call("ecom_query_records", { dataset: "market_items", shopId: shop.id });
    expect(result.rows).toHaveLength(3);
    expect((result.rows as Array<Record<string, unknown>>)[0]).toMatchObject({
      shop: "甲店",
      data: expect.objectContaining({ from: "search" }),
      source: expect.stringMatching(
        /^店铺页面 https:\/\/s\.taobao\.com\/search\?q=.*采集，taobao@0\.1\.0）$/,
      ),
    });
    const listed = await call("ecom_list_shops", {});
    expect(JSON.stringify(listed)).toContain("市场商品");
  });

  it("生意参谋需要登录；登录后采集进店铺每日指标，和导入的日报同表", async () => {
    const { store, shop, call, show } = await setup();
    show(SYCM_URL, sample("sycm-core.html"));
    expect(
      await call("ecom_collect", { shopId: shop.id, resourceId: "core-metrics" }),
    ).toMatchObject({
      ok: false,
      reason: "auth_required",
    });
    store.setLoginState({
      shopId: shop.id,
      status: "logged_in",
      checkedAt: "2026-12-15T02:00:00.000Z",
      lastLoginAt: "2026-12-15T02:00:00.000Z",
      detail: "",
    });
    show(SYCM_URL, sample("sycm-core.html"));
    expect(await call("ecom_collect", { shopId: shop.id, resourceId: "core-metrics" })).toEqual({
      ok: true,
      saved: 1,
      dataset: "shop_daily",
    });
    const result = await call("ecom_query_records", { dataset: "shop_daily" });
    expect(result.rows).toEqual([
      expect.objectContaining({
        date: "2026-12-14",
        data: expect.objectContaining({ visitors: 12345, payAmount: 56789.12 }),
        source: expect.stringContaining("sycm@0.1.0"),
      }),
    ]);
  });

  it("页面不对应规则、资源不存在、多日范围：照实返回原因", async () => {
    const { shop, call, show } = await setup();
    show("https://www.taobao.com/", "<html><body></body></html>");
    expect(
      await call("ecom_collect", { shopId: shop.id, resourceId: "search-items" }),
    ).toMatchObject({
      ok: false,
      reason: "page_not_matched",
    });
    show(SEARCH_URL, sample("taobao-search.html"));
    expect(await call("ecom_collect", { shopId: shop.id, resourceId: "nope" })).toMatchObject({
      ok: false,
      reason: "resource_not_found",
    });
  });
});

describe("页面样本去个人信息", () => {
  it("昵称（原文/URL 编码/\\u 编码）、手机号、邮箱、身份证号、令牌、密码都换掉", () => {
    const nick = decodeNicknameCookie("\\u6d4b\\u8bd5\\u4e70\\u5bb6\\u6635\\u79f0");
    expect(nick).toBe("测试买家昵称");
    const html = [
      `<span>${nick}</span>`,
      `<a href="/x?nick=${encodeURIComponent(nick)}">`,
      `<script>var n="\\u6d4b\\u8bd5\\u4e70\\u5bb6\\u6635\\u79f0";</script>`,
      "电话 13812345678、+86 139-1234-5678、138****1234",
      "邮箱 someone@example.com",
      "身份证 110101199003071234",
      `<input name="_tb_token_" value="abc123">`,
      `{"_m_h5_tk":"tok_456"}`,
      `/api?x=1&_tb_token_=zzz&y=2`,
      `<input type="password" value="hunter2">`,
      "订单号 4012345678901234567 价格 129.90 商品ID 712345678901",
    ].join("\n");
    const { html: out, counts } = scrubSampleHtml(html, [nick]);
    for (const leaked of [
      nick,
      encodeURIComponent(nick),
      "\\u6d4b",
      "13812345678",
      "139-1234-5678",
      "138****1234",
      "someone@",
      "110101199003071234",
      "abc123",
      "tok_456",
      "zzz",
      "hunter2",
    ]) {
      expect(out, leaked).not.toContain(leaked);
    }
    // 订单号、价格、商品 ID 这类不是个人信息的数字不能被误伤。
    expect(out).toContain("4012345678901234567");
    expect(out).toContain("712345678901");
    expect(counts).toMatchObject({ nickname: 3, phone: 3, email: 1, idNumber: 1, password: 1 });
    expect(counts.token).toBeGreaterThanOrEqual(3);
  });

  it("保存样本：去掉个人信息、按页面类型命名、存在数据目录里", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ecom-sample-"));
    try {
      const loaded = await loadAdapterManifests(ADAPTERS);
      const saver = createSampleSaver({
        dataDir: () => dir,
        manifests: async () => loaded.manifests,
        shopExists: (id) => id === "shop_1",
        now: () => new Date("2026-12-15T02:30:00.000Z"),
        capturePage: async () => ({
          url: `${ITEM_URL}&_tb_token_=secret`,
          html: sample("taobao-item.html"),
          nicknames: ["%E6%B5%8B%E8%AF%95%E4%B9%B0%E5%AE%B6%E6%98%B5%E7%A7%B0"],
        }),
      });
      const saved = await saver.save("shop_1");
      expect(saved.fileName).toBe("20261215-103000-taobao-item.html");
      expect(saved.pageLabel).toBe("商品详情");
      expect(saved.url).not.toContain("secret");
      const content = readFileSync(saved.path, "utf8");
      expect(saved.path).toBe(join(dir, "ecom", "samples", "shop_1", saved.fileName));
      for (const leaked of ["测试买家昵称", "13912345678", "someone@example.com", "abc123secret"]) {
        expect(content).not.toContain(leaked);
      }
      // 去完个人信息的样本仍然能采集。
      const raw = await runInPage(content, ITEM_URL, collector("taobao", "item.js"));
      expect(raw).toMatchObject({ itemId: "712345678901", price: 129.9 });
      await expect(saver.save("other")).rejects.toThrow("找不到这个店铺");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
