// M5-3 数字员工第 3 步：审批收件箱、店铺窗口写操作（本机假后台页面）、差评回复草稿、商品体检、上新标题。
// 店铺窗口换成 JSDOM 加载的假后台页面；数据库、群推送、模型都是假的；不联网。
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";
import {
  type ApprovalItem,
  APPROVAL_PENDING_TTL_MS,
  canWriteNow,
  cleanReply,
  expireApprovals,
  findBannedWords,
  MAX_WRITES_PER_HOUR,
  parseActionResult,
  parseListingOutput,
  readBackMatches,
  SHOP_ACTIONS,
  type Shop,
  type ShopLoginState,
  shopActionSource,
  taobaoTitleWidth,
  type WorkKind,
} from "@ecom/core";
import { type ActionTaskDeps, createActionTasks } from "../src/main/ecom-shops/actionTasks.js";
import { createApprovalStore } from "../src/main/ecom-shops/approvalStore.js";
import type { TaskContext } from "../src/main/ecom-shops/employeeEngine.js";
import type { StoredLabel } from "../src/main/ecom-shops/employeeStore.js";
import {
  type ActionRunResult,
  createShopActionRunner,
} from "../src/main/ecom-shops/shopActionRunner.js";

const ROOT = join(__dirname, "..");
const ADAPTERS = join(ROOT, "ecom-adapters");
const FAKE = join(__dirname, "fixtures", "fake-shop");
const NOW = new Date("2026-12-18T02:00:00Z"); // 北京时间 10:00
const shop = (id: string, platform: Shop["platform"] = "taobao") =>
  ({ id, name: `店${id}`, platform }) as unknown as Shop;
const loggedIn = { status: "logged_in" } as unknown as ShopLoginState;
const script = (kind: keyof typeof SHOP_ACTIONS) =>
  readFileSync(join(ADAPTERS, SHOP_ACTIONS[kind].script), "utf8");

function fakePage(file: string) {
  return new JSDOM(readFileSync(join(FAKE, file), "utf8"), {
    url: "https://myseller.taobao.com/fake",
    runScripts: "dangerously",
  });
}
async function runAction(
  dom: JSDOM,
  kind: keyof typeof SHOP_ACTIONS,
  mode: "fill" | "submit" | "verify",
  params: Record<string, string>,
) {
  const source = shopActionSource(script(kind), mode, params, SHOP_ACTIONS[kind].finalButtons);
  return parseActionResult(
    await (dom.window as unknown as { eval(s: string): unknown }).eval(source),
  );
}

function fakeCtx(trial = false, now = NOW) {
  const steps: Array<{ label: string; kind: WorkKind; ok: boolean; note?: string }> = [];
  const ctx: TaskContext = {
    trial,
    now: () => now,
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

function approval(patch: Partial<ApprovalItem> = {}): ApprovalItem {
  return {
    id: "a1",
    kind: "review_reply",
    shopId: "s1",
    shopName: "店s1",
    title: "回复差评",
    context: "差评：收到就开线了，质量太差",
    options: ["非常抱歉给您带来不好的体验，开线问题请联系客服处理，我们会认真改进做工。"],
    dedupeKey: "reply:s1:k1",
    params: { url: "https://myseller.taobao.com/fake", content: "收到就开线了，质量太差" },
    createdAt: NOW.toISOString(),
    status: "pending",
    ...patch,
  };
}

describe("护栏和审批单（core）", () => {
  it("写操作只在 09:00–22:00，每小时有次数上限", () => {
    expect(canWriteNow(NOW, []).ok).toBe(true);
    expect(canWriteNow(new Date("2026-12-17T23:30:00Z"), [])).toMatchObject({ ok: false }); // 北京 07:30
    expect(canWriteNow(new Date("2026-12-18T14:00:00Z"), [])).toMatchObject({ ok: false }); // 北京 22:00
    const recent = Array.from({ length: MAX_WRITES_PER_HOUR }, () =>
      new Date(NOW.getTime() - 10 * 60_000).toISOString(),
    );
    expect(canWriteNow(NOW, recent)).toMatchObject({ ok: false });
    const old = recent.map(() => new Date(NOW.getTime() - 2 * 3_600_000).toISOString());
    expect(canWriteNow(NOW, old).ok).toBe(true);
  });

  it("等批的放 3 天过期；批准后 15 分钟内没做成也过期", () => {
    const items = [
      approval({
        id: "p",
        createdAt: new Date(NOW.getTime() - APPROVAL_PENDING_TTL_MS - 1).toISOString(),
      }),
      approval({
        id: "q",
        status: "approved",
        executeBefore: new Date(NOW.getTime() - 1).toISOString(),
      }),
      approval({
        id: "r",
        status: "approved",
        executeBefore: new Date(NOW.getTime() + 60_000).toISOString(),
      }),
    ];
    expect(expireApprovals(items, NOW)).toBe(2);
    expect(items.map((i) => i.status)).toEqual(["expired", "expired", "approved"]);
  });

  it("回复清理：去引号；违禁词、联系方式、太短的不用；「第一时间」可以", () => {
    expect(cleanReply("「亲，非常抱歉，我们会第一时间帮您处理开线的问题。」")).toEqual({
      ok: true,
      text: "亲，非常抱歉，我们会第一时间帮您处理开线的问题。",
    });
    expect(cleanReply("抱歉，我们是全网最低价，质量绝对没问题的哦")).toMatchObject({ ok: false });
    expect(cleanReply("抱歉给您添麻烦了，请加微信 abc123 处理")).toMatchObject({ ok: false });
    expect(cleanReply("抱歉")).toMatchObject({ ok: false });
  });

  it("标题：超长、带违禁词的去掉，最多留 3 个", () => {
    expect(taobaoTitleWidth("纯棉T恤")).toBe(7);
    expect(findBannedWords("全网最低价 顶级面料")).toEqual(["最低价", "顶级", "全网最低"]);
    const out = parseListingOutput(
      `好的：{"points":["纯棉","宽松"],"titles":["纯棉宽松短袖T恤女夏季新款","顶级纯棉T恤","${"长".repeat(31)}","纯棉宽松短袖T恤女夏季新款","圆领纯棉打底衫女","简约百搭纯棉短袖"]}`,
    );
    expect(out.titles).toEqual([
      "纯棉宽松短袖T恤女夏季新款",
      "圆领纯棉打底衫女",
      "简约百搭纯棉短袖",
    ]);
    expect(out.dropped).toHaveLength(2);
    expect(out.points).toEqual(["纯棉", "宽松"]);
    expect(parseListingOutput("不是 JSON").titles).toEqual([]);
  });

  it("读回核对忽略空白，缺字段算不一致", () => {
    expect(readBackMatches({ a: "x y" }, { a: "xy " })).toBe(true);
    expect(readBackMatches({ a: "x" }, { a: "z" })).toBe(false);
    expect(readBackMatches({ a: "x" }, undefined)).toBe(false);
    expect(parseActionResult(null).ok).toBe(false);
  });
});

describe("动作脚本（本机假后台页面）", () => {
  const reply = "非常抱歉给您带来不好的体验，开线问题请联系客服处理，我们会认真改进做工。";

  it("回复评价：填好 → 读回一致 → 提交 → 回复显示在评价下面", async () => {
    const dom = fakePage("review-manage.html");
    const params = { reviewId: "rv-2001", content: "收到就开线了，质量太差", reply };
    const filled = await runAction(dom, "review_reply", "fill", params);
    expect(filled).toMatchObject({ ok: true, readBack: { reply } });
    expect((dom.window as unknown as { __submitted?: number }).__submitted).toBeUndefined();
    expect(await runAction(dom, "review_reply", "submit", params)).toMatchObject({ ok: true });
    expect((dom.window as unknown as { __submitted?: number }).__submitted).toBe(1);
    expect(await runAction(dom, "review_reply", "verify", params)).toMatchObject({ ok: true });
  });

  it("回复评价：没有评价编号时按原文找；已经回复过的不填", async () => {
    const dom = fakePage("review-manage.html");
    expect(
      await runAction(dom, "review_reply", "fill", { content: "收到就开线了，质量太差", reply }),
    ).toMatchObject({ ok: true });
    expect(
      await runAction(dom, "review_reply", "fill", { content: "物流有点慢，东西还行", reply }),
    ).toMatchObject({ ok: false, message: "这条评价已经回复过了" });
  });

  it("回复评价：回复框里的内容被改过就不提交", async () => {
    const dom = fakePage("review-manage.html");
    const params = { reviewId: "rv-2001", content: "收到就开线了，质量太差", reply };
    await runAction(dom, "review_reply", "fill", params);
    dom.window.document.querySelector("textarea")!.value = "别的内容";
    expect(await runAction(dom, "review_reply", "submit", params)).toMatchObject({ ok: false });
    expect((dom.window as unknown as { __submitted?: number }).__submitted).toBeUndefined();
  });

  it("上新草稿：填标题和价格 → 点保存草稿，绝不点发布", async () => {
    const dom = fakePage("publish.html");
    const params = { title: "纯棉宽松短袖T恤女夏季新款", price: "59.00" };
    expect(await runAction(dom, "listing_draft", "fill", params)).toMatchObject({
      ok: true,
      readBack: params,
    });
    expect(await runAction(dom, "listing_draft", "submit", params)).toMatchObject({ ok: true });
    expect(await runAction(dom, "listing_draft", "verify", params)).toMatchObject({ ok: true });
    expect((dom.window as unknown as { __draft?: unknown }).__draft).toEqual(params);
    expect(dom.window.document.body.getAttribute("data-published")).toBeNull();
  });

  it("上新草稿：「保存草稿」按钮不止一个时停下", async () => {
    const dom = fakePage("publish.html");
    const extra = dom.window.document.createElement("button");
    extra.textContent = "保存草稿";
    dom.window.document.body.append(extra);
    const params = { title: "纯棉宽松短袖T恤女夏季新款", price: "59.00" };
    await runAction(dom, "listing_draft", "fill", params);
    expect(await runAction(dom, "listing_draft", "submit", params)).toMatchObject({ ok: false });
  });

  it("页面出现验证码时交给人", async () => {
    const dom = new JSDOM("<body><div>请拖动滑块完成安全验证</div></body>", {
      url: "https://myseller.taobao.com/fake",
      runScripts: "dangerously",
    });
    expect(await runAction(dom, "review_reply", "fill", { content: "x", reply })).toMatchObject({
      ok: false,
      needsHuman: true,
    });
  });
});

function fakeWindows(file: string, landingUrl = "https://myseller.taobao.com/fake") {
  const log: string[] = [];
  let dom: JSDOM | null = null;
  return {
    log,
    dom: () => dom,
    windows: {
      async openBackground() {
        dom = fakePage(file);
        log.push("open");
        return { ok: true as const, url: landingUrl };
      },
      closeBackground() {
        log.push("close");
      },
      async show() {
        log.push("show");
      },
      async runCollector(_shopId: string, source: string) {
        return (dom!.window as unknown as { eval(s: string): unknown }).eval(source);
      },
      async screenshot() {
        return Buffer.from("png");
      },
    },
  };
}

function runnerFor(file: string, landingUrl?: string) {
  const fake = fakeWindows(file, landingUrl);
  const shots: string[] = [];
  const runner = createShopActionRunner({
    windows: fake.windows,
    readScript: async (path) => readFileSync(join(ADAPTERS, path), "utf8"),
    saveShot: async (_id, name) => {
      shots.push(name);
      return `${name}.png`;
    },
    sleep: async () => undefined,
    logger: { warn: () => undefined },
  });
  return { runner, fake, shots };
}

describe("执行一张审批单", () => {
  const reply = "非常抱歉给您带来不好的体验，开线问题请联系客服处理，我们会认真改进做工。";
  const approved = approval({
    status: "approved",
    finalText: reply,
    params: { ...approval().params, reviewId: "rv-2001" },
  });

  it("试用期：填好、核对、截图，不点；窗口显示出来留着", async () => {
    const { runner, fake, shots } = runnerFor("review-manage.html");
    const result = await runner.run(approved, shop("s1"), false);
    expect(result).toMatchObject({ status: "filled", clicked: false });
    expect(fake.log).toEqual(["open", "show"]);
    expect(shots).toEqual(["filled"]);
    expect((fake.dom()!.window as unknown as { __submitted?: number }).__submitted).toBeUndefined();
  });

  it("转正后：点提交、读回确认、关窗口", async () => {
    const { runner, fake, shots } = runnerFor("review-manage.html");
    const result = await runner.run(approved, shop("s1"), true);
    expect(result).toMatchObject({ status: "done", clicked: true });
    expect(result.steps.map((s) => s.ok)).toEqual([true, true, true, true, true]);
    expect(fake.log).toEqual(["open", "close"]);
    expect(shots).toEqual(["filled", "after"]);
  });

  it("上新草稿用选中的标题和商品价格", async () => {
    const { runner, fake } = runnerFor("publish.html");
    const item = approval({
      kind: "listing_draft",
      status: "approved",
      finalText: "纯棉宽松短袖T恤女夏季新款",
      params: { url: "https://item.upload.taobao.com/fake", price: "59.00" },
    });
    expect(await runner.run(item, shop("s1"), true)).toMatchObject({ status: "done" });
    expect((fake.dom()!.window as unknown as { __draft?: unknown }).__draft).toEqual({
      title: "纯棉宽松短袖T恤女夏季新款",
      price: "59.00",
    });
  });

  it("页面地址不是淘宝 / 天猫的不打开", async () => {
    const { runner, fake } = runnerFor("review-manage.html");
    const bad = { ...approved, params: { ...approved.params, url: "https://evil.example.com/x" } };
    expect(await runner.run(bad, shop("s1"), true)).toMatchObject({ status: "failed" });
    expect(fake.log).toEqual([]);
  });

  it("跳到登录页就停下交给人", async () => {
    const { runner, fake } = runnerFor(
      "review-manage.html",
      "https://login.taobao.com/member/login.jhtml",
    );
    expect(await runner.run(approved, shop("s1"), true)).toMatchObject({ status: "needs_human" });
    expect(fake.log).toEqual(["open", "close"]);
  });

  it("店铺窗口正被人用时不打扰", async () => {
    const busy = createShopActionRunner({
      windows: {
        ...fakeWindows("review-manage.html").windows,
        openBackground: async () => ({ ok: false as const, reason: "busy" as const }),
      },
      readScript: async () => "",
      saveShot: async () => "",
      sleep: async () => undefined,
      logger: { warn: () => undefined },
    });
    expect(await busy.run(approved, shop("s1"), true)).toMatchObject({ status: "busy" });
  });
});

describe("审批单存储", () => {
  let dir = "";
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("去重、改状态、记写操作、存截图", async () => {
    dir = mkdtempSync(join(tmpdir(), "ecom-approvals-"));
    const store = createApprovalStore({ dataDir: () => dir, now: () => NOW });
    expect(await store.add([approval(), approval({ id: "a2" })])).toBe(1);
    expect(await store.add([approval({ id: "a3" })])).toBe(0);
    expect((await store.existingKeys()).has("reply:s1:k1")).toBe(true);
    const updated = await store.update("a1", (i) => {
      i.status = "rejected";
    });
    expect(updated?.status).toBe("rejected");
    expect(await store.update("nope", () => undefined)).toBeNull();
    await store.logWrite(NOW.toISOString());
    expect(await store.writes()).toEqual([NOW.toISOString()]);
    expect(await store.saveShot("a1", "filled", Buffer.from("png"))).toBe("filled.png");
    expect(readFileSync(join(dir, "ecom", "approvals", "a1", "filled.png"), "utf8")).toBe("png");
  });
});

function taskDeps(patch: Partial<ActionTaskDeps> = {}) {
  const added: ApprovalItem[] = [];
  const items: ApprovalItem[] = [];
  const pushes: Array<{ title: string; text: string }> = [];
  const writes: string[] = [];
  let n = 0;
  const deps: ActionTaskDeps = {
    now: () => NOW,
    shops: () => [{ shop: shop("s1"), login: loggedIn }],
    settings: async () => ({
      reviewUrl: "https://myseller.taobao.com/review",
      publishUrl: "https://item.upload.taobao.com/publish",
      replyTone: "称呼买家为亲",
    }),
    records: () => [
      {
        recordKey: "k1",
        data: {
          date: "2026-12-18",
          content: "收到就开线了，质量太差",
          rating: "差评",
          itemTitle: "纯棉T恤",
        },
      },
      { recordKey: "k2", data: { date: "2026-12-18", content: "很好看", rating: "好评" } },
    ],
    products: () => [
      {
        recordKey: "p1",
        data: { productId: "p1", title: "T恤", price: 59, stock: 3, sales: 0, status: "出售中" },
      },
      {
        recordKey: "p2",
        data: {
          productId: "p2",
          title: "纯棉宽松短袖T恤女夏季新款圆领上衣百搭打底衫",
          price: 79,
          status: "仓库中",
        },
      },
    ],
    labels: async (_kind, keys) =>
      new Map(
        keys
          .filter((k) => k === "s1:k1")
          .map((k) => [
            k,
            {
              label: "quality",
              negative: true,
              needsReply: true,
              confidence: 0.9,
              by: "rule",
              uncertain: false,
              at: NOW.toISOString(),
            } as StoredLabel,
          ]),
      ),
    approvals: {
      list: async () => items,
      existingKeys: async () => new Set([...items, ...added].map((i) => i.dedupeKey)),
      add: async (list) => {
        added.push(...list);
        return list.length;
      },
      update: async (id, fn) => {
        const item = items.find((i) => i.id === id);
        if (!item) return null;
        fn(item);
        return item;
      },
      writes: async () => writes,
      logWrite: async (at) => {
        writes.push(at);
      },
    },
    runner: {
      run: async () => ({
        status: "done",
        message: "回复已经显示",
        steps: [],
        shots: [],
        clicked: true,
      }),
    },
    write: async () => "亲，非常抱歉给您带来不好的体验，开线问题请联系客服处理，我们会认真改进。",
    complete: async () =>
      '{"points":["纯棉"],"titles":["纯棉宽松短袖T恤女夏季新款","圆领纯棉打底衫女"]}',
    push: async (message) => {
      pushes.push(message);
      return [{ name: "群", ok: true, message: "ok" }];
    },
    randomId: () => `id${++n}`,
    ...patch,
  };
  return { deps, added, items, pushes, writes };
}

describe("动手任务", () => {
  it("差评回复草稿：只给要回复的写，进审批收件箱，推送提醒", async () => {
    const t = taskDeps();
    const prompts: string[] = [];
    t.deps.write = async (prompt) => {
      prompts.push(prompt);
      return "亲，非常抱歉给您带来不好的体验，开线问题请联系客服处理，我们会认真改进。";
    };
    const out = await createActionTasks(t.deps)["service.reply"](fakeCtx().ctx);
    expect(out.status).toBe("ok");
    expect(t.added).toHaveLength(1);
    expect(t.added[0]).toMatchObject({
      kind: "review_reply",
      dedupeKey: "reply:s1:k1",
      status: "pending",
      params: { url: "https://myseller.taobao.com/review", content: "收到就开线了，质量太差" },
    });
    expect(prompts[0]).toContain("称呼买家为亲");
    expect(t.pushes[0]?.title).toContain("1 条差评回复草稿");
    // 第二次不重复
    t.items.push(...t.added.splice(0));
    expect((await createActionTasks(t.deps)["service.reply"](fakeCtx().ctx)).summary).toContain(
      "没有要回复",
    );
  });

  it("差评回复草稿：写出来带违禁词的不用", async () => {
    const t = taskDeps({ write: async () => "亲，我们的质量绝对是全网最低价里最好的" });
    const out = await createActionTasks(t.deps)["service.reply"](fakeCtx().ctx);
    expect(t.added).toHaveLength(0);
    expect(out.summary).toContain("不能用");
  });

  it("商品体检：标题太短、低库存、零销量", async () => {
    const t = taskDeps();
    const out = await createActionTasks(t.deps)["ops.health"](fakeCtx().ctx);
    expect(out.detail).toContain("标题太短");
    expect(out.detail).toContain("库存只剩 3");
    expect(out.detail).toContain("零销量");
    expect(out.detail).not.toContain("纯棉宽松");
    const empty = taskDeps({ products: () => [] });
    expect((await createActionTasks(empty.deps)["ops.health"](fakeCtx().ctx)).status).toBe(
      "skipped",
    );
  });

  it("上新标题：只给仓库中的商品写，带价格和发布页地址", async () => {
    const t = taskDeps();
    const out = await createActionTasks(t.deps)["ops.titles"](fakeCtx().ctx);
    expect(out.status).toBe("ok");
    expect(t.added).toHaveLength(1);
    expect(t.added[0]).toMatchObject({
      kind: "listing_draft",
      options: ["纯棉宽松短袖T恤女夏季新款", "圆领纯棉打底衫女"],
      params: { url: "https://item.upload.taobao.com/publish", price: "79.00", productId: "p2" },
    });
  });

  it("执行已批准的操作：试用期只填不点，转正后点并记次数", async () => {
    const calls: boolean[] = [];
    const t = taskDeps({
      runner: {
        run: async (_item, _shop, click): Promise<ActionRunResult> => {
          calls.push(click);
          return click
            ? { status: "done", message: "回复已经显示", steps: [], shots: [], clicked: true }
            : { status: "filled", message: "试用期：已填好", steps: [], shots: [], clicked: false };
        },
      },
    });
    t.items.push(approval({ status: "approved", finalText: "x" }));
    await createActionTasks(t.deps)["manager.execute"](fakeCtx(true).ctx);
    expect(t.items[0]?.status).toBe("filled");
    expect(t.writes).toHaveLength(0);
    t.items[0]!.status = "approved";
    const out = await createActionTasks(t.deps)["manager.execute"](fakeCtx(false).ctx);
    expect(t.items[0]?.status).toBe("done");
    expect(t.writes).toHaveLength(1);
    expect(calls).toEqual([false, true]);
    expect(out.summary).toContain("做完 1 件");
  });

  it("执行已批准的操作：不在营业时间就不动，单子留着", async () => {
    let ran = false;
    const night = new Date("2026-12-17T20:00:00Z"); // 北京 04:00
    const t = taskDeps({
      now: () => night,
      runner: {
        run: async () => {
          ran = true;
          return { status: "done", message: "", steps: [], shots: [], clicked: true };
        },
      },
    });
    t.items.push(approval({ status: "approved", finalText: "x" }));
    const out = await createActionTasks(t.deps)["manager.execute"](fakeCtx(false, night).ctx);
    expect(ran).toBe(false);
    expect(t.items[0]?.status).toBe("approved");
    expect(out.summary).toContain("排队");
    expect(out.summary).toContain("09:00–22:00");
  });

  it("执行已批准的操作：登录过期交给人", async () => {
    const t = taskDeps({
      runner: {
        run: async () => ({
          status: "needs_human",
          message: "登录过期",
          steps: [],
          shots: [],
          clicked: false,
        }),
      },
    });
    t.items.push(approval({ status: "approved", finalText: "x" }));
    const out = await createActionTasks(t.deps)["manager.execute"](fakeCtx().ctx);
    expect(out.status).toBe("needs_human");
    expect(t.items[0]?.status).toBe("failed");
  });
});
