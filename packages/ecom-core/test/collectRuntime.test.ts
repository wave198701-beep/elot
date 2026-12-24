// EcomPilot M1-5：采集运行时（限速、配额、缓存、超时、取消、页面变化、结果校验）。
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  adapterManifestSchema,
  beijingDate,
  type CollectRequest,
  type CollectRuntimePorts,
  type CollectorSource,
  createCollectRuntime,
  createRateLimiter,
  type LoginStatus,
  type Shop,
} from "../src/index.js";

const SHOP_ID = "shop_aaaaaaaaaa";
const PAGE_URL = "https://sycm.taobao.com/portal/home.htm";
const START = Date.parse("2026-12-14T02:00:00.000Z");

const manifest = adapterManifestSchema.parse({
  schemaVersion: 1,
  id: "taobao-sycm",
  version: "1.2.3",
  name: "生意参谋",
  platform: "taobao",
  pages: [
    {
      type: "sycm-home",
      label: "首页",
      match: { hosts: ["sycm.taobao.com"], paths: ["^/portal/"] },
      authRequired: true,
      resources: [
        {
          id: "core-metrics",
          label: "核心指标",
          collector: "collectors/core.js",
          schema: "SycmCore",
        },
      ],
    },
  ],
  rateLimit: { minIntervalMs: 2000, dailyQuota: 3 },
});

const coreSchema = z.object({
  items: z.array(z.object({ date: z.string(), visitors: z.number().int().min(0) })),
});

function setup(
  opts: {
    login?: LoginStatus;
    execute?: CollectRuntimePorts["execute"];
    collector?: CollectorSource;
  } = {},
) {
  let clock = START;
  let page = { url: PAGE_URL, revision: 1 };
  let pageOpen = true;
  const shop: Shop = {
    id: SHOP_ID,
    name: "甲",
    platform: "taobao",
    note: "",
    proxy: null,
    createdAt: "2026-12-14T00:00:00.000Z",
    updatedAt: "2026-12-14T00:00:00.000Z",
  };
  const executed: string[] = [];
  const ports: CollectRuntimePorts = {
    now: () => new Date(clock),
    startTimer: (ms, onFire) => {
      const timer = setTimeout(onFire, ms);
      return () => clearTimeout(timer);
    },
    getShop: (id) => (id === SHOP_ID ? shop : null),
    getLoginStatus: () => opts.login ?? "logged_in",
    pageState: () => (pageOpen ? page : null),
    manifests: () => [manifest],
    schemas: () => ({
      SycmCore: {
        schema: coreSchema,
        dataset: "sycm_core",
        toRecords: (data) =>
          (data as z.infer<typeof coreSchema>).items.map((item) => ({
            recordKey: item.date,
            bizDate: item.date,
            data: item,
          })),
      },
    }),
    loadCollector: async (adapterId, path) =>
      opts.collector ?? { ok: true, source: `${adapterId}:${path}` },
    execute:
      opts.execute ??
      (async (_shopId, source) => {
        executed.push(source);
        return { items: [{ date: "2026-12-13", visitors: 120 }] };
      }),
  };
  let seq = 0;
  const request = (over: Partial<CollectRequest> = {}): CollectRequest => ({
    requestId: `req_${String(++seq).padStart(10, "0")}`,
    shopId: SHOP_ID,
    resourceId: "core-metrics",
    expectedUrl: PAGE_URL,
    trigger: "manual",
    requestedAt: new Date(clock).toISOString(),
    ...over,
  });
  return {
    ports,
    request,
    executed,
    advance: (ms: number) => (clock += ms),
    navigate: (url: string) => (page = { url, revision: page.revision + 1 }),
    closeWindow: () => (pageOpen = false),
  };
}

const reasonOf = (outcome: { result: { ok: boolean } }) =>
  outcome.result.ok ? "ok" : (outcome.result as { reason: string }).reason;

describe("采集运行时：成功路径", () => {
  it("采到合格数据 → 成功、带溯源、拆成要入库的记录", async () => {
    const s = setup();
    const runtime = createCollectRuntime(s.ports);
    const out = await runtime.run(s.request());
    expect(out.result).toMatchObject({
      ok: true,
      adapterId: "taobao-sycm",
      adapterVersion: "1.2.3",
      schemaName: "SycmCore",
      recordCount: 1,
      fromCache: false,
      provenance: { kind: "page", url: PAGE_URL, resourceId: "core-metrics" },
    });
    expect(out.records).toEqual({
      dataset: "sycm_core",
      items: [
        {
          recordKey: "2026-12-13",
          bizDate: "2026-12-13",
          data: { date: "2026-12-13", visitors: 120 },
        },
      ],
    });
    expect(s.executed).toEqual(["taobao-sycm:collectors/core.js"]);
  });

  it("60 秒内同一页面同一资源直接用缓存，不再执行脚本、不占配额；过期后重新执行", async () => {
    const s = setup();
    const runtime = createCollectRuntime(s.ports);
    await runtime.run(s.request());
    s.advance(5_000);
    const cached = await runtime.run(s.request());
    expect(cached.result).toMatchObject({ ok: true, fromCache: true, durationMs: 0 });
    expect(s.executed).toHaveLength(1);
    s.advance(60_000);
    expect((await runtime.run(s.request())).result).toMatchObject({ ok: true, fromCache: false });
    expect(s.executed).toHaveLength(2);
  });
});

describe("采集运行时：请求与页面检查", () => {
  it("同一请求 ID 第二次 → duplicate_request；店铺不存在 → shop_not_found", async () => {
    const s = setup();
    const runtime = createCollectRuntime(s.ports);
    const req = s.request();
    await runtime.run(req);
    expect(reasonOf(await runtime.run(req))).toBe("duplicate_request");
    expect(reasonOf(await runtime.run(s.request({ shopId: "shop_bbbbbbbbbb" })))).toBe(
      "shop_not_found",
    );
  });

  it("窗口没开 / 地址变了 / 版本号对不上 / 页面无规则 / 资源不存在 / 没登录", async () => {
    const s = setup({ login: "expired" });
    const runtime = createCollectRuntime(s.ports, { cacheTtlMs: 0 });
    expect(reasonOf(await runtime.run(s.request()))).toBe("auth_required");
    expect(reasonOf(await runtime.run(s.request({ resourceId: "nope" })))).toBe(
      "resource_not_found",
    );
    expect(reasonOf(await runtime.run(s.request({ expectedPageRevision: 7 })))).toBe(
      "revision_mismatch",
    );
    expect(
      reasonOf(await runtime.run(s.request({ expectedUrl: "https://sycm.taobao.com/other" }))),
    ).toBe("page_changed");
    s.navigate("https://www.taobao.com/");
    expect(reasonOf(await runtime.run(s.request({ expectedUrl: "https://www.taobao.com/" })))).toBe(
      "page_not_matched",
    );
    s.closeWindow();
    const closed = await runtime.run(s.request());
    expect(closed.result).toMatchObject({
      ok: false,
      reason: "page_not_matched",
      message: "店铺窗口没有打开",
    });
  });

  it("同一店铺同时只跑一个采集 → shop_busy", async () => {
    let release!: () => void;
    const s = setup({
      execute: () =>
        new Promise((resolve) => {
          release = () => resolve({ items: [{ date: "2026-12-13", visitors: 1 }] });
        }),
    });
    const runtime = createCollectRuntime(s.ports);
    const first = runtime.run(s.request());
    await Promise.resolve();
    await Promise.resolve();
    expect(reasonOf(await runtime.run(s.request()))).toBe("shop_busy");
    release();
    expect(reasonOf(await first)).toBe("ok");
  });
});

describe("采集运行时：限速与配额", () => {
  it("2 秒内再采 → rate_limited（不占配额）；每天 3 次用完 → quota_exceeded", async () => {
    const s = setup();
    const runtime = createCollectRuntime(s.ports, { cacheTtlMs: 0 });
    expect(reasonOf(await runtime.run(s.request()))).toBe("ok");
    s.advance(500);
    const limited = await runtime.run(s.request());
    expect(limited.result).toMatchObject({
      ok: false,
      reason: "rate_limited",
      message: "请 2 秒后再试",
    });
    s.advance(1500);
    expect(reasonOf(await runtime.run(s.request()))).toBe("ok");
    s.advance(2000);
    expect(reasonOf(await runtime.run(s.request()))).toBe("ok");
    s.advance(2000);
    expect(reasonOf(await runtime.run(s.request()))).toBe("quota_exceeded");
  });

  it("配额按北京时间换天", () => {
    const limiter = createRateLimiter();
    const limit = { minIntervalMs: 2000, dailyQuota: 1 };
    // 北京时间 12-14 23:59 与 12-15 00:01
    const late = new Date("2026-12-14T15:59:00.000Z");
    const next = new Date("2026-12-14T16:01:00.000Z");
    expect(beijingDate(late)).toBe("2026-12-14");
    expect(beijingDate(next)).toBe("2026-12-15");
    expect(limiter.acquire("k", limit, late).ok).toBe(true);
    expect(limiter.acquire("k", limit, new Date(late.getTime() + 30_000))).toMatchObject({
      ok: false,
      reason: "quota_exceeded",
    });
    expect(limiter.acquire("k", limit, next)).toEqual({ ok: true, usedToday: 1 });
  });
});

describe("采集运行时：执行与校验", () => {
  it("脚本超时 → collector_timeout；脚本报错 → script_error（带错误摘要）", async () => {
    const slow = setup({ execute: () => new Promise(() => undefined) });
    const runtime = createCollectRuntime(slow.ports, { timeoutMs: 20 });
    expect(reasonOf(await runtime.run(slow.request()))).toBe("collector_timeout");

    const broken = setup({
      execute: async () => {
        throw new Error("Cannot read properties of null (reading 'textContent')");
      },
    });
    const out = await createCollectRuntime(broken.ports).run(broken.request());
    expect(out.result).toMatchObject({
      ok: false,
      reason: "script_error",
      message: expect.stringContaining("textContent"),
    });
  });

  it("取消正在执行的采集 → cancelled；没有在执行的请求取消返回 false", async () => {
    const s = setup({
      execute: (_shop, _source, signal) =>
        new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
    });
    const runtime = createCollectRuntime(s.ports);
    const req = s.request();
    const pending = runtime.run(req);
    await new Promise((r) => setTimeout(r, 0));
    expect(runtime.cancel(req.requestId)).toBe(true);
    expect(reasonOf(await pending)).toBe("cancelled");
    expect(runtime.cancel(req.requestId)).toBe(false);
  });

  it("执行期间页面跳转 → page_changed（结果不用）", async () => {
    const s = setup();
    s.ports.execute = async () => {
      s.navigate(PAGE_URL);
      return { items: [{ date: "2026-12-13", visitors: 1 }] };
    };
    expect(reasonOf(await createCollectRuntime(s.ports).run(s.request()))).toBe("page_changed");
  });

  it("缺字段 → schema_invalid 带字段问题；数值越界 → value_out_of_range；脚本主动报告的原因透传；空结果 → no_items_found", async () => {
    const cases: Array<[unknown, string]> = [
      [{ items: [{ date: "2026-12-13" }] }, "schema_invalid"],
      [{ items: [{ date: "2026-12-13", visitors: -1 }] }, "value_out_of_range"],
      [{ reason: "auth_required", message: "跳到了登录页" }, "auth_required"],
      [{ items: [] }, "no_items_found"],
      ["文本", "script_error"],
    ];
    for (const [raw, reason] of cases) {
      const s = setup({ execute: async () => raw });
      const out = await createCollectRuntime(s.ports).run(s.request());
      expect(reasonOf(out), JSON.stringify(raw)).toBe(reason);
      expect(out.records).toBeNull();
    }
    const s = setup({ execute: async () => ({ items: [{ date: "2026-12-13" }] }) });
    const out = await createCollectRuntime(s.ports).run(s.request());
    expect(out.result).toMatchObject({ issues: [{ path: "items.0.visitors" }] });
  });

  it("脚本太大或适配器读不到 → 原因透传，不执行", async () => {
    const s = setup({
      collector: { ok: false, reason: "collector_too_large", message: "超过 256 KB" },
    });
    const out = await createCollectRuntime(s.ports).run(s.request());
    expect(out.result).toMatchObject({
      ok: false,
      reason: "collector_too_large",
      message: "超过 256 KB",
    });
    expect(s.executed).toEqual([]);
  });
});
