// M5-4 数字员工第 4 步：可动商品清单和改价护栏、改价 / 传图动作脚本（本机假后台商品编辑页）、改价单 / 传图单、活动日历、底价巡检。
// 店铺窗口换成 JSDOM 加载的假后台页面；不联网。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import {
  type AllowedItem,
  type ApprovalItem,
  checkPriceChange,
  checkUploadFile,
  defaultEmployeeSettings,
  duePromos,
  type EmployeeSettings,
  isAllowedEditUrlTemplate,
  itemEditUrl,
  normalizeAllowedItems,
  parsePagePrice,
  SHOP_ACTIONS,
  type Shop,
  type ShopLoginState,
  shopActionSource,
  parseActionResult,
  type WorkKind,
} from "@ecom/core";
import { buildActionApproval, priceRevertRequest } from "../src/main/ecom-shops/actionRequests.js";
import { type ActionTaskDeps, createActionTasks } from "../src/main/ecom-shops/actionTasks.js";
import type { TaskContext } from "../src/main/ecom-shops/employeeEngine.js";
import { createShopActionRunner } from "../src/main/ecom-shops/shopActionRunner.js";

const ADAPTERS = join(__dirname, "..", "ecom-adapters");
const FAKE = join(__dirname, "fixtures", "fake-shop");
const NOW = new Date("2026-12-19T02:00:00Z"); // 北京时间 10:00
const ITEM = "1234567890";
const EDIT_URL = `https://item.upload.taobao.com/sell/publish.htm?itemId=${ITEM}`;
const shop = (id: string, platform: Shop["platform"] = "taobao") =>
  ({ id, name: `店${id}`, platform }) as unknown as Shop;
const allowed: AllowedItem = { shopId: "s1", itemId: ITEM, title: "纯棉T恤", floor: 90 };

type Win = {
  eval(s: string): unknown;
  __saved?: { price: string; images: number };
  __uploaded?: number;
};
function page(url = EDIT_URL, html = readFileSync(join(FAKE, "item-edit.html"), "utf8")) {
  return new JSDOM(html, { url, runScripts: "dangerously" });
}
async function act(
  dom: JSDOM,
  kind: keyof typeof SHOP_ACTIONS,
  mode: string,
  params: Record<string, string>,
) {
  const src = shopActionSource(
    readFileSync(join(ADAPTERS, SHOP_ACTIONS[kind].script), "utf8"),
    mode as "fill",
    params,
    SHOP_ACTIONS[kind].finalButtons,
  );
  return parseActionResult(await (dom.window as unknown as Win).eval(src));
}
function fakeUpload(dom: JSDOM, selector: string) {
  const input = dom.window.document.querySelector(selector);
  if (!input) return false;
  input.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  return true;
}

describe("改价护栏和可动商品清单（core）", () => {
  it("不在清单、没底价、低于底价、超过 ±10%、没变化都拒绝", () => {
    expect(checkPriceChange({ item: undefined, next: 95 }).ok).toBe(false);
    expect(checkPriceChange({ item: { ...allowed, floor: undefined }, next: 95 }).ok).toBe(false);
    expect(checkPriceChange({ item: allowed, next: 89.99, current: 95 })).toMatchObject({
      ok: false,
    });
    expect(checkPriceChange({ item: allowed, next: 111, current: 100 })).toMatchObject({
      ok: false,
    });
    expect(checkPriceChange({ item: allowed, next: 100, current: 100 })).toMatchObject({
      ok: false,
    });
    expect(checkPriceChange({ item: allowed, next: 110, current: 100 }).ok).toBe(true);
    expect(checkPriceChange({ item: allowed, next: 90, current: 100 }).ok).toBe(true);
    // 不知道现价时只查底价，执行时再用页面价格查
    expect(checkPriceChange({ item: allowed, next: 150 }).ok).toBe(true);
  });

  it("编辑页地址模板、价格文字、图片文件", () => {
    expect(
      isAllowedEditUrlTemplate("https://item.upload.taobao.com/sell/publish.htm?itemId={itemId}"),
    ).toBe(true);
    expect(isAllowedEditUrlTemplate("https://item.upload.taobao.com/sell/publish.htm")).toBe(false);
    expect(isAllowedEditUrlTemplate("https://evil.example.com/?id={itemId}")).toBe(false);
    expect(itemEditUrl("https://a.taobao.com/x?itemId={itemId}", ITEM)).toBe(
      `https://a.taobao.com/x?itemId=${ITEM}`,
    );
    expect(parsePagePrice("¥1,299.00")).toBe(1299);
    expect(parsePagePrice("")).toBeUndefined();
    expect(checkUploadFile({ name: "a.png", size: 1000 })).toBeNull();
    expect(checkUploadFile({ name: "a.webp", size: 1000 })).not.toBeNull();
    expect(checkUploadFile({ name: "a.jpg", size: 4 * 1024 * 1024 })).not.toBeNull();
  });

  it("清单去重、去坏数据；设置读回来补齐", () => {
    expect(
      normalizeAllowedItems([allowed, allowed, { shopId: "s1", itemId: "abc", title: "x" }]),
    ).toEqual([allowed]);
    const settings = defaultEmployeeSettings();
    expect(settings.allowedItems).toEqual([]);
    expect(settings.itemEditUrl).toContain("{itemId}");
  });

  it("活动日历：3 天内截止的提醒，过期的单列", () => {
    const promos = [
      { id: "a", name: "年货节", deadline: "2026-12-21", note: "" },
      { id: "b", name: "双旦", deadline: "2026-12-19", note: "" },
      { id: "c", name: "春节", deadline: "2027-01-20", note: "" },
      { id: "d", name: "双12", deadline: "2026-12-10", note: "" },
    ];
    const { soon, past } = duePromos(promos, "2026-12-19");
    expect(soon.map((p) => p.id)).toEqual(["b", "a"]);
    expect(past.map((p) => p.id)).toEqual(["d"]);
  });
});

describe("改价脚本（本机假后台商品编辑页）", () => {
  it("填新价、读回改前改后 → 提交 → 修改成功", async () => {
    const dom = page();
    const params = { itemId: ITEM, price: "95.00" };
    expect(await act(dom, "price_change", "fill", params)).toMatchObject({
      ok: true,
      readBack: { price: "95.00", before: "100.00" },
    });
    expect(await act(dom, "price_change", "submit", params)).toMatchObject({ ok: true });
    expect(await act(dom, "price_change", "verify", params)).toMatchObject({ ok: true });
    expect((dom.window as unknown as Win).__saved?.price).toBe("95.00");
  });

  it("页面上看不到这个商品编号就停下", async () => {
    const dom = page("https://item.upload.taobao.com/sell/publish.htm?itemId=999");
    expect(
      await act(dom, "price_change", "fill", { itemId: "5555555555", price: "95.00" }),
    ).toMatchObject({
      ok: false,
      needsHuman: true,
    });
  });

  it("有多个规格价格的商品不改", async () => {
    const html = readFileSync(join(FAKE, "item-edit.html"), "utf8").replace(
      '<div class="footer">',
      '<table><tr><td>价格</td><td><input class="sku1" value="99"></td></tr></table><div class="footer">',
    );
    const dom = page(EDIT_URL, html);
    expect(await act(dom, "price_change", "fill", { itemId: ITEM, price: "95.00" })).toMatchObject({
      ok: false,
      needsHuman: true,
    });
  });
});

describe("传图脚本（本机假后台商品编辑页）", () => {
  it("标记第一个空图片位 → 放进文件后多 1 张 → 提交", async () => {
    const dom = page();
    expect(await act(dom, "image_upload", "fill", { itemId: ITEM })).toMatchObject({ ok: true });
    const marked = dom.window.document.querySelectorAll("[data-ecom-upload]");
    expect(marked).toHaveLength(1);
    expect(marked[0]?.parentElement?.querySelector("img")).toBeNull();
    expect(fakeUpload(dom, '[data-ecom-upload="1"]')).toBe(true);
    expect(await act(dom, "image_upload", "check", { itemId: ITEM })).toMatchObject({
      ok: true,
      readBack: { added: "1" },
    });
    expect(await act(dom, "image_upload", "submit", { itemId: ITEM })).toMatchObject({ ok: true });
    expect((dom.window as unknown as Win).__saved?.images).toBe(3);
  });

  it("主图位都满了就停下，不覆盖原图", async () => {
    const dom = page();
    for (let i = 0; i < 3; i += 1) {
      await act(dom, "image_upload", "fill", { itemId: ITEM });
      fakeUpload(dom, '[data-ecom-upload="1"]');
    }
    expect(await act(dom, "image_upload", "fill", { itemId: ITEM })).toMatchObject({
      ok: false,
      message: expect.stringContaining("满了"),
    });
  });
});

function runner(
  precheck?: (item: ApprovalItem, rb: Record<string, string>) => string | null,
  uploadOk = true,
) {
  let dom: JSDOM | null = null;
  const log: string[] = [];
  const r = createShopActionRunner({
    windows: {
      async openBackground() {
        dom = page();
        log.push("open");
        return { ok: true as const, url: EDIT_URL };
      },
      closeBackground: () => log.push("close"),
      show: async () => void log.push("show"),
      runCollector: async (_s, source) => (dom!.window as unknown as Win).eval(source),
      screenshot: async () => Buffer.from("png"),
      uploadFile: async (_s, selector, file) => {
        log.push(`upload ${file}`);
        return uploadOk && fakeUpload(dom!, selector);
      },
    },
    readScript: async (path) => readFileSync(join(ADAPTERS, path), "utf8"),
    saveShot: async (_id, name) => `${name}.png`,
    precheck,
    sleep: async () => undefined,
    logger: { warn: () => undefined },
  });
  return { r, log, dom: () => dom };
}
const priceItem = (price: string): ApprovalItem => ({
  id: "p1",
  kind: "price_change",
  shopId: "s1",
  shopName: "店s1",
  title: "改价",
  context: "",
  options: [price],
  dedupeKey: "x",
  params: { url: EDIT_URL, itemId: ITEM, price },
  createdAt: NOW.toISOString(),
  status: "approved",
  finalText: price,
});

describe("执行改价单 / 传图单", () => {
  const guard = (item: ApprovalItem, rb: Record<string, string>) => {
    const check = checkPriceChange({
      item: allowed,
      next: Number(item.params.price),
      current: parsePagePrice(rb.before),
    });
    return check.ok ? null : check.reason;
  };

  it("改价：页面现价 100，改到 95 → 提交并确认", async () => {
    const { r, dom } = runner(guard);
    expect(await r.run(priceItem("95.00"), shop("s1"), true)).toMatchObject({
      status: "done",
      clicked: true,
      beforePrice: "100.00",
    });
    expect((dom()!.window as unknown as Win).__saved?.price).toBe("95.00");
  });

  it("改价：页面现价 100，改到 115 超过 10% → 不提交", async () => {
    const { r, dom, log } = runner(guard);
    const result = await r.run(priceItem("115.00"), shop("s1"), true);
    expect(result).toMatchObject({ status: "failed", clicked: false });
    expect(result.message).toContain("超过上限");
    expect(result.beforePrice).toBeUndefined();
    expect((dom()!.window as unknown as Win).__saved).toBeUndefined();
    expect(log).toContain("close");
  });

  it("传图：放进空图片位、读回多 1 张、提交", async () => {
    const { r, dom, log } = runner();
    const item: ApprovalItem = {
      ...priceItem("1"),
      kind: "image_upload",
      params: { url: EDIT_URL, itemId: ITEM, file: "C:/data/ecom/visual/a.png" },
      finalText: "a.png",
    };
    expect(await r.run(item, shop("s1"), true)).toMatchObject({ status: "done" });
    expect(log).toContain("upload C:/data/ecom/visual/a.png");
    expect((dom()!.window as unknown as Win).__saved?.images).toBe(3);
  });

  it("传图：放不进去就停下", async () => {
    const { r } = runner(undefined, false);
    const item: ApprovalItem = {
      ...priceItem("1"),
      kind: "image_upload",
      params: { url: EDIT_URL, itemId: ITEM, file: "C:/data/ecom/visual/a.png" },
    };
    expect(await r.run(item, shop("s1"), true)).toMatchObject({ status: "failed", clicked: false });
  });
});

describe("改价单 / 传图单", () => {
  const settings = (): EmployeeSettings => ({
    ...defaultEmployeeSettings(),
    allowedItems: [allowed],
  });
  const build = (patch: Partial<Parameters<typeof buildActionApproval>[0]>) =>
    buildActionApproval({
      request: { kind: "price_change", shopId: "s1", itemId: ITEM, price: 95 },
      settings: settings(),
      shop: shop("s1"),
      currentPrice: 100,
      existing: [],
      now: NOW,
      randomId: () => "id1",
      ...patch,
    });

  it("合格的改价单：带改前改后、编辑页地址", () => {
    const item = build({});
    expect(item).toMatchObject({
      kind: "price_change",
      status: "pending",
      options: ["95.00"],
      params: { url: EDIT_URL, itemId: ITEM, price: "95.00" },
    });
    expect(item.context).toContain("改前：100.00");
    expect(item.context).toContain("改后：95.00");
  });

  it("不合格的改价单直接拒绝", () => {
    expect(() => build({ settings: defaultEmployeeSettings() })).toThrow("可动商品清单");
    expect(() =>
      build({ request: { kind: "price_change", shopId: "s1", itemId: ITEM, price: 80 } }),
    ).toThrow("底价");
    expect(() =>
      build({ request: { kind: "price_change", shopId: "s1", itemId: ITEM, price: 120 } }),
    ).toThrow("上限");
    expect(() => build({ shop: shop("s1", "pinduoduo") })).toThrow("淘宝");
    expect(() => build({ existing: [{ ...build({}), status: "approved" }] })).toThrow("没做完");
    // 做完了的不挡
    expect(build({ existing: [{ ...build({}), status: "done" }] }).kind).toBe("price_change");
  });

  describe("改回原价（1.0-B ④）", () => {
    const changed = (patch: Partial<ApprovalItem> = {}): ApprovalItem => ({
      ...priceItem("95.00"),
      status: "done",
      finishedAt: "2026-12-19T02:00:00.000Z",
      beforePrice: "100.00",
      ...patch,
    });
    const revert = (existing: ApprovalItem[], id = "p1") => {
      const { request, currentPrice } = priceRevertRequest(id, existing);
      return build({ request, currentPrice, existing, revert: true });
    };

    it("出一张等批的改价单，价格是页面上读到的改前价", () => {
      const item = revert([changed()]);
      expect(item).toMatchObject({
        kind: "price_change",
        status: "pending",
        title: "改回原价：纯棉T恤",
        options: ["100.00"],
        params: { itemId: ITEM, price: "100.00" },
      });
      expect(item.context).toContain("改前：95.00");
    });

    it("没记改前价、之后又改过、已有没做完的单子都不出", () => {
      expect(() => revert([changed({ beforePrice: undefined })])).toThrow("不能改回原价");
      expect(() => revert([changed()], "别的")).toThrow("找不到");
      const later = changed({ id: "p2", finishedAt: "2026-12-19T03:00:00.000Z" });
      expect(() => revert([changed(), later])).toThrow("之后又改过价");
      expect(revert([changed(), later], "p2").options).toEqual(["100.00"]);
      expect(() => revert([changed(), changed({ id: "p3", status: "pending" })])).toThrow("没做完");
    });

    it("护栏照样查：低于底价、超过 ±10% 都不出", () => {
      expect(() => revert([changed({ beforePrice: "88.00" })])).toThrow("底价");
      // 100 降到 90 是 10%，从 90 改回 100 是 11.1%
      expect(() =>
        revert([changed({ params: { url: EDIT_URL, itemId: ITEM, price: "90.00" } })]),
      ).toThrow("超过上限");
    });
  });

  it("传图单：只能是出图目录里的 jpg / png、不超过 3MB", () => {
    const req = { kind: "image_upload" as const, shopId: "s1", itemId: ITEM, file: "x" };
    expect(() => build({ request: req, file: null })).toThrow("主图·详情");
    expect(() => build({ request: req, file: { path: "C:/v/a.gif", size: 10 } })).toThrow("jpg");
    const item = build({ request: req, file: { path: "C:/v/a.png", size: 2048 } });
    expect(item).toMatchObject({
      kind: "image_upload",
      options: ["a.png"],
      params: { file: "C:/v/a.png", itemId: ITEM },
    });
  });
});

function ctx() {
  const steps: Array<{ label: string; kind: WorkKind; ok: boolean }> = [];
  const c: TaskContext = {
    trial: false,
    now: () => NOW,
    async step(label, kind, work) {
      await work();
      steps.push({ label, kind, ok: true });
    },
    note(label, kind, ok) {
      steps.push({ label, kind, ok });
    },
  };
  return c;
}
function deps(patch: Partial<ActionTaskDeps>): ActionTaskDeps {
  const pushes: unknown[] = [];
  return {
    now: () => NOW,
    shops: () => [
      { shop: shop("s1"), login: { status: "logged_in" } as unknown as ShopLoginState },
    ],
    settings: async () => ({
      reviewUrl: "",
      publishUrl: "",
      replyTone: "",
      allowedItems: [allowed],
      promos: [],
    }),
    records: () => [],
    products: () => [{ recordKey: ITEM, data: { productId: ITEM, title: "纯棉T恤", price: 85 } }],
    labels: async () => new Map(),
    approvals: {
      list: async () => [],
      existingKeys: async () => new Set(),
      add: async () => 0,
      update: async () => null,
      writes: async () => [],
      logWrite: async () => undefined,
    },
    runner: {
      run: async () => ({ status: "done", message: "", steps: [], shots: [], clicked: false }),
    },
    write: async () => null,
    complete: async () => null,
    push: async (m) => {
      pushes.push(m);
      return [{ name: "群", ok: true, message: "ok" }];
    },
    randomId: () => "r",
    ...patch,
  };
}

describe("价格与活动专员的任务", () => {
  it("底价巡检：现价低于底价的列出来；清单里找不到的也列", async () => {
    const out = await createActionTasks(
      deps({
        settings: async () => ({
          reviewUrl: "",
          publishUrl: "",
          replyTone: "",
          allowedItems: [allowed, { shopId: "s1", itemId: "9999999", title: "别的", floor: 10 }],
          promos: [],
        }),
      }),
    )["price.floor"](ctx());
    expect(out.detail).toContain("现价 85.00 低于底价 90.00");
    expect(out.detail).toContain("商品表里找不到");
  });

  it("活动日历：没登记跳过；快截止的推送", async () => {
    expect((await createActionTasks(deps({}))["price.calendar"](ctx())).status).toBe("skipped");
    const out = await createActionTasks(
      deps({
        settings: async () => ({
          reviewUrl: "",
          publishUrl: "",
          replyTone: "",
          allowedItems: [],
          promos: [{ id: "a", name: "年货节", deadline: "2026-12-20", note: "准备主图" }],
        }),
      }),
    )["price.calendar"](ctx());
    expect(out.detail).toContain("年货节：2026-12-20 截止（还有 1 天），准备主图");
  });
});
