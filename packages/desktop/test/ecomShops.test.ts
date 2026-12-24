// EcomPilot M1-3/M1-4：店铺管理服务（界面请求 → 数据库 + 店铺窗口）、登录检测与接入点。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { ECOM_SHOPS_CHANNELS, PLATFORM_HOME_URLS, PLATFORMS, type Shop } from "@ecom/core";
import { createEcomStore } from "../src/main/ecom-store/index.js";
import { createShopsService, type ShopWindowsPort } from "../src/main/ecom-shops/index.js";

function setup(opts: { probeUrl?: string | null; currentUrl?: string } = {}) {
  const db = new DatabaseSync(":memory:");
  let seq = 0;
  const store = createEcomStore(db, {
    datasets: {},
    randomId: () => `id${String(++seq).padStart(10, "0")}`,
  });
  const calls: string[] = [];
  const open = new Set<string>();
  const windows: ShopWindowsPort = {
    isOpen: (id) => open.has(id),
    open: async (shop: Shop) => {
      calls.push(`open:${shop.id}:${shop.proxy ?? "system"}`);
      open.add(shop.id);
    },
    close: (id) => {
      calls.push(`close:${id}`);
      open.delete(id);
    },
    applyProxy: async (shop) => {
      calls.push(`proxy:${shop.id}:${shop.proxy ?? "system"}`);
    },
    clearData: async (id) => {
      calls.push(`clear:${id}`);
    },
    currentUrl: (id) => (open.has(id) ? (opts.currentUrl ?? "about:blank") : null),
    probe: async (shop) => {
      calls.push(`probe:${shop.id}`);
      return opts.probeUrl === undefined ? "about:blank" : opts.probeUrl;
    },
  };
  let changes = 0;
  let clock = Date.parse("2026-12-14T10:00:00.000Z");
  const expired: string[] = [];
  const service = createShopsService({
    getStore: () => store,
    windows,
    onChanged: () => (changes += 1),
    onExpired: (shop) => expired.push(shop.name),
    now: () => new Date(clock),
  });
  return {
    service,
    store,
    calls,
    expired,
    changes: () => changes,
    advance: (ms: number) => (clock += ms),
  };
}

describe("店铺管理服务", () => {
  it("新建 → 列表里有，登录状态为未打开过，窗口未开", async () => {
    const { service, changes } = setup();
    const created = await service.create({ name: "示例店铺甲", platform: "taobao" });
    expect(created.ok).toBe(true);
    const list = await service.list();
    expect(list.ok && list.value.map((i) => [i.shop.name, i.login.status, i.windowOpen])).toEqual([
      ["示例店铺甲", "never_opened", false],
    ]);
    expect(changes()).toBe(1);
  });

  it("不合格输入返回中文说明而不是抛错", async () => {
    const { service } = setup();
    const bad = await service.create({ name: "", platform: "taobao" });
    expect(bad).toMatchObject({ ok: false });
    const badProxy = await service.create({
      name: "店",
      platform: "taobao",
      proxy: "http://u:p@1.2.3.4:80",
    });
    expect(badProxy).toMatchObject({ ok: false });
    expect(await service.open("shop_notexist00")).toEqual({ ok: false, message: "找不到这个店铺" });
    expect(await service.open({ evil: true })).toEqual({ ok: false, message: "找不到这个店铺" });
  });

  it("打开店铺：带代理打开窗口，登录状态改为待检测", async () => {
    const { service, calls } = setup();
    const created = await service.create({
      name: "甲",
      platform: "tmall",
      proxy: "socks5://127.0.0.1:1080",
    });
    if (!created.ok) throw new Error(created.message);
    expect(await service.open(created.value.id)).toEqual({ ok: true, value: null });
    expect(calls).toEqual([`open:${created.value.id}:socks5://127.0.0.1:1080`]);
    const list = await service.list();
    expect(list.ok && list.value[0]).toMatchObject({
      windowOpen: true,
      login: { status: "unknown" },
    });
  });

  it("改代理立即应用到店铺会话；只改名不动代理", async () => {
    const { service, calls } = setup();
    const created = await service.create({ name: "甲", platform: "taobao" });
    if (!created.ok) throw new Error(created.message);
    const id = created.value.id;
    await service.update({ id, name: "甲（改名）" });
    expect(calls).toEqual([]);
    await service.update({ id, proxy: "http://127.0.0.1:7890" });
    await service.update({ id, proxy: null });
    expect(calls).toEqual([`proxy:${id}:http://127.0.0.1:7890`, `proxy:${id}:system`]);
  });

  it("删除店铺：先关窗口、再清登录数据、最后标记删除", async () => {
    const { service, calls, store } = setup();
    const created = await service.create({ name: "甲", platform: "taobao" });
    if (!created.ok) throw new Error(created.message);
    const id = created.value.id;
    await service.open(id);
    expect(await service.remove(id)).toEqual({ ok: true, value: null });
    expect(calls.slice(1)).toEqual([`close:${id}`, `clear:${id}`]);
    expect(store.getShop(id)).toBeNull();
    const list = await service.list();
    expect(list.ok && list.value).toEqual([]);
  });
});

describe("登录检测（M1-4）", () => {
  async function newShop(s: ReturnType<typeof setup>) {
    const created = await s.service.create({ name: "甲", platform: "taobao" });
    if (!created.ok) throw new Error(created.message);
    return created.value.id;
  }

  it("店铺窗口停在登录页 → 未登录；进了千牛后台 → 已登录；又被踢回登录页 → 过期并提醒一次", async () => {
    const s = setup();
    const id = await newShop(s);
    s.service.observe(id, "https://loginmyseller.taobao.com/?redirect_url=x");
    expect(s.store.getLoginState(id).status).toBe("logged_out");
    expect(s.expired).toEqual([]);
    s.service.observe(id, "https://myseller.taobao.com/home.htm");
    expect(s.store.getLoginState(id)).toMatchObject({
      status: "logged_in",
      lastLoginAt: "2026-12-14T10:00:00.000Z",
    });
    s.service.observe(id, "https://login.taobao.com/");
    s.service.observe(id, "https://login.taobao.com/again");
    expect(s.store.getLoginState(id).status).toBe("expired");
    expect(s.expired).toEqual(["甲"]);
  });

  it("看不出来的地址、不存在的店铺：不改状态、不报错", async () => {
    const s = setup();
    const id = await newShop(s);
    s.service.observe(id, "https://www.baidu.com/");
    s.service.observe("shop_notexist00", "https://login.taobao.com/");
    expect(s.store.getLoginState(id).status).toBe("never_opened");
  });

  it("检查登录：窗口没开时在后台打开起始页，跳到登录页就判为未登录", async () => {
    const s = setup({ probeUrl: "https://loginmyseller.taobao.com/" });
    const id = await newShop(s);
    const result = await s.service.check(id);
    expect(result).toMatchObject({ ok: true, value: { status: "logged_out" } });
    expect(s.calls).toEqual([`probe:${id}`]);
  });

  it("检查登录：窗口开着时直接看当前地址，不再后台打开", async () => {
    const s = setup({ currentUrl: "https://myseller.taobao.com/" });
    const id = await newShop(s);
    await s.service.open(id);
    const result = await s.service.check(id);
    expect(result).toMatchObject({ ok: true, value: { status: "logged_in" } });
    expect(s.calls.some((c) => c.startsWith("probe:"))).toBe(false);
  });

  it("同一店铺 30 秒内只能检查一次；后台打开失败给出中文说明", async () => {
    const s = setup({ probeUrl: null });
    const id = await newShop(s);
    expect(await s.service.check(id)).toEqual({
      ok: false,
      message: "没能打开店铺页面，请检查网络或代理",
    });
    expect(await s.service.check(id)).toEqual({ ok: false, message: "刚检查过，请稍后再试" });
    s.advance(30_000);
    expect(s.calls.filter((c) => c.startsWith("probe:"))).toHaveLength(1);
    await s.service.check(id);
    expect(s.calls.filter((c) => c.startsWith("probe:"))).toHaveLength(2);
  });
});

describe("店铺管理接入点", () => {
  const root = join(__dirname, "..", "..", "..");
  const read = (p: string) => readFileSync(join(root, p), "utf8");

  it("每个平台都有起始页，且只用 https（other 为空白页）", () => {
    for (const platform of PLATFORMS) {
      const url = PLATFORM_HOME_URLS[platform];
      expect(platform === "other" ? url === "about:blank" : url.startsWith("https://")).toBe(true);
    }
  });

  it("preload 暴露 window.ecomShops，频道名与 ecom-core 一致", () => {
    const preload = read("packages/desktop/src/preload/index.ts");
    expect(preload).toContain("exposeEcomShopsBridge();");
    const bridge = read("packages/desktop/src/preload/ecomShopsBridge.ts");
    expect(bridge).toContain('exposeInMainWorld("ecomShops"');
    expect(Object.values(ECOM_SHOPS_CHANNELS).every((c) => c.startsWith("ecom:shops:"))).toBe(true);
  });

  it("主进程启动时注册店铺管理；店铺窗口沙箱、无 Node、只放行网页协议", () => {
    const main = read("packages/desktop/src/main/index.ts");
    expect(main).toMatch(/registerEcomShops\(\{\s*getDataDir: getDataBaseDir,\s*logger,/);
    // 问题报告（1.0 试用）必须接上脱敏规则。
    expect(main).toContain("redact: redactDiagnosticLogText");
    const win = read("packages/desktop/src/main/ecom-shops/electronShopWindows.ts");
    expect(win).toContain("sandbox: true");
    expect(win).toContain("nodeIntegration: false");
    expect(win).toContain("contextIsolation: true");
    expect(win).not.toMatch(/setUserAgent|userAgent\s*:/);
  });

  it("打包时内联 @ecom/core（它导出 TypeScript 源码，生产环境不能从 node_modules 直接加载）", () => {
    const tsup = read("packages/desktop/tsup.config.ts");
    expect(tsup).toContain('noExternal: ["@zcode/shared", "@ecom/core"]');
    expect(tsup.match(/"@ecom\/core",/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });

  it("左侧栏在「插件市场」下面有「店铺」入口，主区域渲染店铺页面", () => {
    const nav = read("packages/ui/src/project-sidebar/ProjectSidebarNavigation.tsx");
    expect(nav.indexOf("<EcomShopsNavButton")).toBeGreaterThan(
      nav.indexOf("workspace.openPluginsSettings"),
    );
    const shell = read("packages/ui/src/app-shell/WorkspaceShellLayout.tsx");
    expect(shell.match(/renderEcomShopsMain\(\)/g)).toHaveLength(2);
    expect(shell).toContain("<EcomShopsPage />");
  });
});
