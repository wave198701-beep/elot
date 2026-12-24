// M5-2 数字员工第 2 步：小模型通道（百炼 / 方舟 / 本机 Claude / 规则）、评价与客服专员、订单与财务专员、评价采集规则。
// 店铺窗口、数据库、群推送、模型接口都换成假的；不联网。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import {
  ADAPTER_SCHEMA_BINDINGS,
  type ClassifyKind,
  type Shop,
  type ShopLoginState,
  validateCollected,
  type WorkKind,
} from "@ecom/core";
import type { TaskContext } from "../src/main/ecom-shops/employeeEngine.js";
import type { StoredLabel } from "../src/main/ecom-shops/employeeStore.js";
import {
  createServiceFinanceTasks,
  type ServiceFinanceDeps,
} from "../src/main/ecom-shops/serviceFinanceTasks.js";
import { createSmallModel } from "../src/main/ecom-shops/smallModel.js";

const NOW = new Date("2026-12-18T02:00:00Z"); // 北京时间 10:00
const shop = (id: string, platform: Shop["platform"] = "taobao") =>
  ({ id, name: `店${id}`, platform }) as unknown as Shop;
const loggedIn = { status: "logged_in" } as unknown as ShopLoginState;

function fakeCtx(trial = false) {
  const steps: Array<{ label: string; kind: WorkKind; ok: boolean; note?: string }> = [];
  const ctx: TaskContext = {
    trial,
    now: () => NOW,
    async step(label, kind, work) {
      const note = await work();
      steps.push({ label, kind, ok: true, ...(note ? { note } : {}) });
    },
    note(label, kind, ok, note) {
      steps.push({ label, kind, ok, ...(note ? { note } : {}) });
    },
  };
  return { ctx, steps };
}

function okJson(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("小模型通道", () => {
  const silent = { warn: () => undefined };

  it("有百炼 Key 先用百炼：兼容接口、Bearer、轻量模型，结果按 id 对上", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const model = createSmallModel({
      key: (p) => (p === "bailian" ? { key: "fake-key-123456", baseUrl: "" } : null),
      claudeQuick: async () => "不该用到",
      hasClaude: async () => true,
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return okJson({
          choices: [
            {
              message: {
                content:
                  '[{"id":"a","label":"logistics","negative":true,"needsReply":true,"confidence":0.9}]',
              },
            },
          ],
        });
      }) as unknown as typeof fetch,
      logger: silent,
    });
    expect(await model.current()).toBe("bailian");
    const out = await model.classify("review", [{ id: "a", text: "快递三天没动" }]);
    expect(out.by).toBe("bailian");
    expect(out.labels[0]).toMatchObject({ label: "logistics", by: "model" });
    expect(calls[0]!.url).toBe(
      "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
    );
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(
      "Bearer fake-key-123456",
    );
    expect(JSON.parse(String(calls[0]!.init.body)).model).toBe("qwen3.8-flash");
  });

  it("接口出错这一批改用规则，错误信息里没有 Key；只有方舟时走方舟地址", async () => {
    const urls: string[] = [];
    const model = createSmallModel({
      key: (p) => (p === "ark" ? { key: "fake-ark-key-99", baseUrl: "" } : null),
      claudeQuick: async () => null,
      hasClaude: async () => false,
      fetch: (async (url: string) => {
        urls.push(url);
        return new Response("busy", { status: 429 });
      }) as unknown as typeof fetch,
      logger: silent,
    });
    const out = await model.classify("refund", [{ id: "r", text: "拍错了" }]);
    expect(urls[0]).toBe("https://ark.cn-beijing.volces.com/api/v3/chat/completions");
    expect(out.by).toBeNull();
    expect(out.labels[0]).toMatchObject({ label: "not_wanted", by: "rule" });
    expect(out.errors.join()).not.toContain("fake-ark-key-99");
  });

  it("没有 Key 用本机 Claude；都没有只用规则；超过 20 条分批", async () => {
    const prompts: string[] = [];
    const claude = createSmallModel({
      key: () => null,
      claudeQuick: async (prompt) => {
        prompts.push(prompt);
        return "[]";
      },
      hasClaude: async () => true,
      fetch: (async () => {
        throw new Error("不该联网");
      }) as unknown as typeof fetch,
      logger: silent,
    });
    const items = Array.from({ length: 25 }, (_, i) => ({ id: String(i), text: "还行" }));
    const out = await claude.classify("review", items);
    expect(prompts).toHaveLength(2);
    expect(out.labels).toHaveLength(25);
    const none = createSmallModel({
      key: () => null,
      claudeQuick: async () => null,
      hasClaude: async () => false,
      fetch: (async () => {
        throw new Error("不该联网");
      }) as unknown as typeof fetch,
      logger: silent,
    });
    expect(await none.current()).toBeNull();
    expect((await none.classify("review", items.slice(0, 1))).by).toBeNull();
  });
});

function harness(
  data: Record<
    string,
    Array<{ recordKey: string; data: Record<string, unknown>; shopId?: string }>
  >,
) {
  const labels: Record<ClassifyKind, Map<string, StoredLabel>> = {
    review: new Map(),
    refund: new Map(),
  };
  const pushed: Array<{ title: string; text: string }> = [];
  const collected: Array<{ shopId: string; url: string; resourceId: string }> = [];
  const deps: ServiceFinanceDeps = {
    now: () => NOW,
    shops: () => [{ shop: shop("s1"), login: loggedIn }],
    collectAt: async (shopId, url, resourceId) => {
      collected.push({ shopId, url, resourceId });
      return { ok: true, count: 2 };
    },
    reviewUrl: async () => "https://myseller.taobao.com/home.htm/comment-manage/list",
    records: (dataset) => data[dataset] ?? [],
    classify: async (kind, items) => {
      const { ruleClassify } = await import("@ecom/core");
      return { labels: items.map((item) => ruleClassify(kind, item)), by: null, errors: [] };
    },
    labels: async (kind, keys) =>
      new Map(keys.filter((k) => labels[kind].has(k)).map((k) => [k, labels[kind].get(k)!])),
    saveLabels: async (kind, entries) => {
      for (const [k, v] of entries) labels[kind].set(k, v);
    },
    push: async (message) => {
      pushed.push(message);
      return [{ name: "群", ok: true, message: "" }];
    },
  };
  return { deps, labels, pushed, collected, tasks: createServiceFinanceTasks(deps) };
}

describe("评价与客服专员", () => {
  const reviews = [
    {
      recordKey: "k1",
      data: { date: "2026-12-18", content: "质量太差开线了", rating: "差评", itemTitle: "T恤" },
    },
    { recordKey: "k2", data: { date: "2026-12-18", content: "很好看", rating: "好评" } },
  ];

  it("拉评价：用设置里的评价页地址和 reviews 资源；没登录的店要人处理", async () => {
    const h = harness({});
    const out = await h.tasks["service.collect"](fakeCtx().ctx);
    expect(out.status).toBe("ok");
    expect(h.collected).toEqual([
      {
        shopId: "s1",
        url: "https://myseller.taobao.com/home.htm/comment-manage/list",
        resourceId: "reviews",
      },
    ]);
    h.deps.shops = () => [
      { shop: shop("s1"), login: { status: "expired" } as unknown as ShopLoginState },
    ];
    const again = await h.tasks["service.collect"](fakeCtx().ctx);
    expect(again.status).toBe("needs_human");
  });

  it("新评价分类后差评预警推一次；再跑不重复推；试用期不推", async () => {
    const h = harness({ reviews });
    const first = await h.tasks["service.classify"](fakeCtx().ctx);
    expect(first.summary).toContain("新评价 2 条，负面 1 条");
    expect(h.pushed).toHaveLength(1);
    expect(h.pushed[0]!.text).toContain("质量太差开线了");
    expect(h.pushed[0]!.text).toContain("不会替你回复");
    const second = await h.tasks["service.classify"](fakeCtx().ctx);
    expect(second.summary).toBe("没有新评价");
    expect(h.pushed).toHaveLength(1);

    const trial = harness({ reviews });
    const out = await trial.tasks["service.classify"](fakeCtx(true).ctx);
    expect(out.summary).toContain("试用期没推送");
    expect(trial.pushed).toHaveLength(0);
  });

  it("问题汇总按类别统计今天的评价", async () => {
    const h = harness({ reviews });
    const out = await h.tasks["service.digest"](fakeCtx().ctx);
    expect(out.summary).toContain("今天 2 条，负面 1 条");
    expect(out.detail).toContain("| 质量 | 1 |");
  });
});

describe("订单与财务专员", () => {
  it("有订单没结算流水：要你导入；对账后仍接着做退款分析", async () => {
    const h = harness({
      orders: [
        {
          recordKey: "o1",
          data: {
            orderId: "4001234567890",
            createdAt: "2026-12-17T10:00:00+08:00",
            paidAmount: 10,
          },
        },
      ],
    });
    const out = await h.tasks["finance.reconcile"](fakeCtx().ctx);
    expect(out).toMatchObject({ status: "needs_human", continue: true });
    expect(out.summary).toContain("结算流水");
  });

  it("对账出差异并推送；退款原因按类统计金额", async () => {
    const h = harness({
      orders: [
        {
          recordKey: "o1",
          data: {
            orderId: "4001234567890",
            createdAt: "2026-12-17T10:00:00+08:00",
            paidAmount: 100,
            status: "交易成功",
          },
        },
      ],
      settlements: [
        {
          recordKey: "s1",
          data: {
            occurredAt: "2026-12-17T20:00:00+08:00",
            orderId: "T200P4001234567890",
            income: 90,
          },
        },
      ],
      refunds: [
        {
          recordKey: "r1",
          data: {
            refundId: "r1",
            orderId: "4001234567890",
            amount: 10,
            reason: "尺码偏小",
            appliedAt: "2026-12-17T09:00:00+08:00",
          },
        },
        {
          recordKey: "r2",
          data: { refundId: "r2", orderId: "4001234567899", amount: 25.5, reason: "收到少件" },
        },
      ],
    });
    const out = await h.tasks["finance.reconcile"](fakeCtx().ctx);
    expect(out.status).toBe("ok");
    expect(out.summary).toContain("差异 0 条");
    const refunds = await h.tasks["finance.refunds"](fakeCtx().ctx);
    expect(refunds.detail).toContain("| 尺码 / 规格不合适 | 1 | 10.00 |");
    expect(refunds.detail).toContain("| 少件 / 错发 / 漏发 | 1 | 25.50 |");
    expect(h.pushed.map((p) => p.title)).toEqual([
      "每日对账 2026-12-17",
      "退款原因 2026-12-12 ~ 2026-12-18",
    ]);
  });
});

describe("评价采集规则（示例页面）", () => {
  it("读出评价原文、评价结果、商品和日期，不读买家昵称", async () => {
    const html = readFileSync(
      join(__dirname, "fixtures", "ecom-samples", "taobao-seller-reviews.html"),
      "utf8",
    );
    const source = readFileSync(
      join(__dirname, "..", "ecom-adapters", "taobao-seller", "collectors", "reviews.js"),
      "utf8",
    );
    const dom = new JSDOM(html, {
      url: "https://myseller.taobao.com/home.htm/comment-manage/list",
      runScripts: "outside-only",
    });
    const raw = (await (dom.window as unknown as { eval(code: string): unknown }).eval(source)) as {
      items: Array<Record<string, unknown>>;
    };
    dom.window.close();
    expect(raw.items).toEqual([
      {
        date: "2026-12-17",
        content: "收到就开线了，质量太差，和图片也不一样",
        rating: "差评",
        itemId: "712345678901",
        itemTitle: "夏季纯棉短袖T恤",
        reviewId: "rv-1001",
      },
      {
        date: "2026-12-17",
        content: "面料舒服，发货也快，会回购",
        rating: "好评",
        itemId: "712345678902",
        itemTitle: "宽松休闲裤",
        reviewId: "rv-1002",
      },
    ]);
    expect(JSON.stringify(raw)).not.toMatch(/小\*\*\*花|t\*\*\*9/);
    const checked = validateCollected(ADAPTER_SCHEMA_BINDINGS.TaobaoReviewList!.schema, raw);
    expect(checked).toMatchObject({ ok: true });
  });
});
