// EcomPilot M1-1：电商核心契约与结果校验。
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  adapterManifestSchema,
  classifyPage,
  collectResultSchema,
  countSchema,
  createShopInputSchema,
  describeProvenance,
  formatId,
  hostMatches,
  isRetryableReason,
  moneyYuanSchema,
  percentSchema,
  provenanceSchema,
  REASON_CODES,
  REASON_LABELS,
  shopPartitionKey,
  shopSchema,
  textSchema,
  validateCollected,
} from "../src/index.js";

const SHOP_A = "shop_a1b2c3d4e5f6";
const SHOP_B = "shop_0f9e8d7c6b5a";
const NOW = "2026-12-14T08:00:00.000Z";

describe("ID 与店铺", () => {
  it("formatId 去掉 UUID 连字符并加前缀；随机部分太短时报错", () => {
    expect(formatId("shop", "A1B2C3D4-E5F6-4711-8000-0123456789AB")).toBe(
      "shop_a1b2c3d4e5f6471180000123456789ab",
    );
    expect(() => formatId("shop", "abc")).toThrow();
  });

  it("每个店铺一个独立的持久分区，不同店铺分区不同", () => {
    expect(shopPartitionKey(SHOP_A)).toBe(`persist:ecom-shop-${SHOP_A}`);
    expect(shopPartitionKey(SHOP_A)).not.toBe(shopPartitionKey(SHOP_B));
  });

  it("分区名拒绝不合格的店铺 ID（防止拼出别的分区）", () => {
    expect(() => shopPartitionKey("shop_../../x")).toThrow();
    expect(() => shopPartitionKey("zcode-embedded-browser")).toThrow();
  });

  it("店铺：名称去空白、不能为空、最多 40 字；备注和代理有默认值", () => {
    const shop = shopSchema.parse({
      id: SHOP_A,
      name: "  示例店铺甲  ",
      platform: "taobao",
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(shop.name).toBe("示例店铺甲");
    expect(shop.note).toBe("");
    expect(shop.proxy).toBeNull();
    expect(createShopInputSchema.safeParse({ name: "   ", platform: "taobao" }).success).toBe(
      false,
    );
    expect(
      createShopInputSchema.safeParse({ name: "x".repeat(41), platform: "taobao" }).success,
    ).toBe(false);
    expect(createShopInputSchema.safeParse({ name: "店", platform: "amazon" }).success).toBe(false);
  });

  it("代理只接受 http/https/socks5 的 主机:端口，不接受带账号密码的地址", () => {
    const ok = (proxy: string) =>
      createShopInputSchema.safeParse({ name: "店", platform: "tmall", proxy }).success;
    expect(ok("http://127.0.0.1:7890")).toBe(true);
    expect(ok("socks5://proxy.example.com:1080")).toBe(true);
    expect(ok("http://user:pass@127.0.0.1:7890")).toBe(false);
    expect(ok("ftp://127.0.0.1:21")).toBe(false);
  });
});

describe("溯源", () => {
  it("页面来源必须带店铺、地址、适配器版本、采集项和时间", () => {
    const p = provenanceSchema.parse({
      kind: "page",
      shopId: SHOP_A,
      url: "https://sycm.taobao.com/portal/home.htm",
      adapterId: "sycm",
      adapterVersion: "1.0.0",
      resourceId: "core-metrics",
      collectedAt: NOW,
    });
    expect(describeProvenance(p)).toContain("sycm@1.0.0/core-metrics");
    expect(
      provenanceSchema.safeParse({
        kind: "page",
        shopId: SHOP_A,
        url: "https://x.com",
        collectedAt: NOW,
      }).success,
    ).toBe(false);
  });

  it("文件来源带文件名、哈希和行号；页面地址只认 http/https", () => {
    const p = provenanceSchema.parse({
      kind: "file",
      shopId: SHOP_B,
      importId: "imp_0011223344",
      fileName: "订单导出.csv",
      fileSha256: "a".repeat(64),
      importerId: "taobao-orders-csv",
      importerVersion: "1.0.0",
      rowNumber: 3,
      importedAt: NOW,
    });
    expect(describeProvenance(p)).toContain("订单导出.csv 第 3 行");
    expect(
      provenanceSchema.safeParse({
        kind: "page",
        shopId: SHOP_A,
        url: "javascript:alert(1)",
        adapterId: "taobao",
        adapterVersion: "1.0.0",
        resourceId: "search",
        collectedAt: NOW,
      }).success,
    ).toBe(false);
  });
});

describe("原因码与采集结果", () => {
  it("每个原因码都有中文说明", () => {
    for (const code of REASON_CODES) expect(REASON_LABELS[code].length).toBeGreaterThan(0);
    expect(isRetryableReason("rate_limited")).toBe(true);
    expect(isRetryableReason("auth_required")).toBe(false);
  });

  it("结果只能是成功（带溯源）或失败（带原因码）", () => {
    const failure = collectResultSchema.parse({
      ok: false,
      requestId: "req_0011223344",
      shopId: SHOP_A,
      reason: "no_items_found",
      durationMs: 12,
    });
    expect(failure.ok).toBe(false);
    expect(
      collectResultSchema.safeParse({
        ok: false,
        requestId: "req_0011223344",
        shopId: SHOP_A,
        reason: "whatever",
        durationMs: 1,
      }).success,
    ).toBe(false);
    expect(
      collectResultSchema.safeParse({
        ok: true,
        requestId: "req_0011223344",
        shopId: SHOP_A,
        adapterId: "taobao",
        adapterVersion: "1.0.0",
        resourceId: "search",
        schemaName: "TaobaoSearchList",
        data: { items: [] },
        recordCount: 0,
        durationMs: 5,
        fromCache: false,
      }).success,
    ).toBe(false); // 缺溯源
  });
});

describe("采集结果校验", () => {
  const listSchema = z.object({
    items: z.array(z.object({ title: textSchema, price: moneyYuanSchema, sales: countSchema })),
  });

  it("合格数据通过，并按 items 计条数", () => {
    const r = validateCollected(listSchema, {
      items: [
        { title: "保温杯 500ml", price: 39.9, sales: 1200 },
        { title: "保温杯 1L", price: 59, sales: 300 },
      ],
    });
    expect(r).toMatchObject({ ok: true, recordCount: 2 });
  });

  it("缺字段或类型不对 → schema_invalid，带字段路径，不返回数据", () => {
    const r = validateCollected(listSchema, {
      items: [{ title: "杯子", price: "39.9", sales: 1 }],
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("schema_invalid");
    expect(r.issues[0]?.path).toBe("items.0.price");
    expect("data" in r).toBe(false);
  });

  it("只有数值越界 → value_out_of_range", () => {
    const r = validateCollected(listSchema, { items: [{ title: "杯子", price: -1, sales: 1 }] });
    expect(r).toMatchObject({ ok: false, reason: "value_out_of_range" });
    expect(percentSchema.safeParse(120).success).toBe(false);
    expect(moneyYuanSchema.safeParse(1.234).success).toBe(false);
  });

  it("脚本主动报告的原因码原样透传；未知原因按脚本错误处理", () => {
    expect(
      validateCollected(listSchema, { reason: "no_items_found", message: "搜索无结果" }),
    ).toMatchObject({
      ok: false,
      reason: "no_items_found",
      message: "搜索无结果",
    });
    expect(validateCollected(listSchema, { reason: "made_up" })).toMatchObject({
      ok: false,
      reason: "script_error",
    });
  });

  it("脚本返回非对象 → script_error，不会被当成空结果", () => {
    expect(validateCollected(listSchema, null)).toMatchObject({
      ok: false,
      reason: "script_error",
    });
    expect(validateCollected(listSchema, "ok")).toMatchObject({
      ok: false,
      reason: "script_error",
    });
  });
});

describe("适配器清单与页面匹配", () => {
  const manifest = adapterManifestSchema.parse({
    schemaVersion: 1,
    id: "taobao",
    version: "1.0.0",
    name: "淘宝/天猫",
    platform: "taobao",
    pages: [
      {
        type: "search",
        label: "搜索结果页",
        match: {
          hosts: ["s.taobao.com", "list.tmall.com"],
          paths: ["^/search", "^/list"],
          priority: 10,
        },
        resources: [
          {
            id: "items",
            label: "采集商品列表",
            collector: "collectors/search-items.js",
            schema: "TaobaoSearchList",
          },
        ],
        suggestions: [{ label: "分析价格带", prompt: "按价格带分析销量", needs: ["items"] }],
      },
      {
        type: "product",
        label: "商品详情页",
        match: { hosts: ["item.taobao.com", "detail.tmall.com"], priority: 20 },
        resources: [
          {
            id: "detail",
            label: "采集商品信息",
            collector: "collectors/item-detail.js",
            schema: "TaobaoItemDetail",
          },
        ],
      },
    ],
  });

  it("默认限速间隔 2 秒、每日 500 次；间隔低于 2 秒被拒", () => {
    expect(manifest.rateLimit).toEqual({ minIntervalMs: 2000, dailyQuota: 500 });
    expect(
      adapterManifestSchema.safeParse({
        ...manifest,
        rateLimit: { minIntervalMs: 500, dailyQuota: 10 },
      }).success,
    ).toBe(false);
  });

  it("采集脚本路径不能逃出 collectors/", () => {
    const bad = (collector: string) =>
      adapterManifestSchema.safeParse({
        ...manifest,
        pages: [
          {
            ...manifest.pages[0],
            resources: [{ id: "items", label: "x", collector, schema: "TaobaoSearchList" }],
          },
        ],
      }).success;
    expect(bad("collectors/../../evil.js")).toBe(false);
    expect(bad("/etc/passwd.js")).toBe(false);
    expect(bad("C:\\evil.js")).toBe(false);
    expect(bad("collectors/ok.js")).toBe(true);
  });

  it("建议问题引用不存在的资源、页面类型重复都会被拒", () => {
    expect(
      adapterManifestSchema.safeParse({
        ...manifest,
        pages: [
          { ...manifest.pages[0], suggestions: [{ label: "x", prompt: "y", needs: ["nope"] }] },
        ],
      }).success,
    ).toBe(false);
    expect(
      adapterManifestSchema.safeParse({
        ...manifest,
        pages: [manifest.pages[0], manifest.pages[0]],
      }).success,
    ).toBe(false);
  });

  it("主机匹配：*.x.com 含 x.com 本身和子域，但不含 evilx.com", () => {
    expect(hostMatches("*.taobao.com", "s.taobao.com")).toBe(true);
    expect(hostMatches("*.taobao.com", "taobao.com")).toBe(true);
    expect(hostMatches("*.taobao.com", "eviltaobao.com")).toBe(false);
    expect(hostMatches("item.taobao.com", "ITEM.taobao.com")).toBe(true);
  });

  it("按主机和路径分类页面，取优先级高的；不认非 http 地址", () => {
    expect(classifyPage([manifest], "https://s.taobao.com/search?q=保温杯")?.pageType).toBe(
      "search",
    );
    expect(classifyPage([manifest], "https://list.tmall.com/list?cat=1")?.pageType).toBe("search");
    expect(classifyPage([manifest], "https://item.taobao.com/item.htm?id=1")).toMatchObject({
      adapterId: "taobao",
      adapterVersion: "1.0.0",
      pageType: "product",
    });
    expect(classifyPage([manifest], "https://s.taobao.com/other")).toBeNull();
    expect(classifyPage([manifest], "file:///C:/s.taobao.com/search")).toBeNull();
    expect(classifyPage([manifest], "不是地址")).toBeNull();
  });
});
