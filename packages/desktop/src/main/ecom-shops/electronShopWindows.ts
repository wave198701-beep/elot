// 店铺窗口（Electron）：每个店铺一个独立会话分区 persist:ecom-shop-<ID>，登录数据互不相通，可单独设代理。
// 这是会话隔离，不做浏览器指纹伪装；登录、验证码、扫码都由人在窗口里完成。
// M5-1：数字员工可以在后台（不显示）打开店铺窗口采集，用完关掉；人点「打开」时显示出来、不再关。
// M5-3：执行已批准的操作时给页面截图存档；动作脚本和采集脚本一样在隔离环境里跑。
// M5-4：传图时用调试协议的 DOM.setFileInputFiles 把本机文件放进页面的文件框（和人点「选择文件」效果一样），用完马上断开。
import { BrowserWindow, session, type Session } from "electron";
import { PLATFORM_HOME_URLS, PLATFORM_LABELS, type Shop, shopPartitionKey } from "@ecom/core";
import type { ShopWindowsPort } from "./service.js";

/** 淘宝登录态里存昵称的 Cookie（样本去个人信息时用）。 */
const NICKNAME_COOKIES = new Set(["tracknick", "_nk_", "lgc", "sn", "lid", "dnk"]);
/** 采集脚本运行的隔离环境编号（与页面主环境、其他扩展环境分开）。 */
const COLLECTOR_WORLD_ID = 1999;
/** 地址停止变化多久后才判定登录状态（避免页面脚本跳转途中误判）。 */
const URL_SETTLE_MS = 2500;
/** 「检查登录」时不显示的窗口最多等多久。 */
const PROBE_TIMEOUT_MS = 20_000;

const ALLOWED_PERMISSIONS = new Set(["fullscreen", "clipboard-sanitized-write"]);

function isWebUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

export function createElectronShopWindows(options: {
  onChanged: () => void;
  /** 店铺窗口地址稳定后回调，用于判定登录状态。 */
  onSettledUrl: (shopId: string, url: string) => void;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void };
}): ShopWindowsPort & {
  closeAll(): void;
  /** 店铺窗口当前页面地址和版本号（主框架每跳转一次加一）；窗口没开为 null。 */
  pageState(shopId: string): { url: string; revision: number } | null;
  /** 在店铺页面的隔离环境里运行采集脚本（整段脚本，最后一个表达式的值；是 Promise 时等它完成）。 */
  runCollector(shopId: string, source: string): Promise<unknown>;
  /** 取当前页面的 HTML 和这个店铺登录态里的昵称（用来去掉个人信息）；窗口没开为 null。 */
  capturePage(shopId: string): Promise<{ url: string; html: string; nicknames: string[] } | null>;
  /**
   * 在后台（不显示）打开店铺窗口到 url，等地址稳定后返回（登录判定照常进行）。
   * 店铺窗口已经开着（人在用）时返回 busy，不打扰。
   */
  openBackground(
    shop: Shop,
    url: string,
    timeoutMs?: number,
  ): Promise<{ ok: true; url: string } | { ok: false; reason: "busy" | "load_failed" }>;
  /** 关掉后台打开的窗口；人已经把它显示出来用了就不关。 */
  closeBackground(shopId: string): void;
  /** 当前页面截图（PNG）；窗口没开或截不到时为 null。 */
  screenshot(shopId: string): Promise<Buffer | null>;
  /** 把本机文件放进页面主框架里 selector 找到的文件框；找不到返回 false。 */
  uploadFile(shopId: string, selector: string, file: string): Promise<boolean>;
} {
  const windows = new Map<string, BrowserWindow>();
  const revisions = new Map<string, number>();
  const configured = new Set<string>();
  /** 后台打开、还没被人显示出来的店铺窗口。 */
  const background = new Set<string>();

  function shopSession(shopId: string): Session {
    const ses = session.fromPartition(shopPartitionKey(shopId));
    if (!configured.has(shopId)) {
      configured.add(shopId);
      // 摄像头、麦克风、定位、通知等一律拒绝；只放行全屏和写剪贴板。
      ses.setPermissionRequestHandler((_contents, permission, callback) => {
        callback(ALLOWED_PERMISSIONS.has(permission));
      });
      ses.setPermissionCheckHandler((_contents, permission) => ALLOWED_PERMISSIONS.has(permission));
    }
    return ses;
  }

  async function applyProxy(shop: Shop): Promise<void> {
    // 没设代理时跟随系统代理，和普通浏览器一致。
    await shopSession(shop.id).setProxy(
      shop.proxy ? { proxyRules: shop.proxy, proxyBypassRules: "<local>" } : { mode: "system" },
    );
  }

  function secureWebPreferences(shopId: string) {
    return {
      partition: shopPartitionKey(shopId),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
    };
  }

  function guardContents(win: BrowserWindow, shop: Shop): void {
    const contents = win.webContents;
    // 店铺页面里的弹窗（如扫码登录）在同一分区的新窗口里打开；非网页协议一律拒绝。
    contents.setWindowOpenHandler(({ url }) =>
      isWebUrl(url)
        ? {
            action: "allow",
            overrideBrowserWindowOptions: {
              autoHideMenuBar: true,
              webPreferences: secureWebPreferences(shop.id),
            },
          }
        : { action: "deny" },
    );
    contents.on("will-navigate", (event, url) => {
      if (!isWebUrl(url)) event.preventDefault();
    });
    contents.on("did-create-window", (child) => {
      child.webContents.on("will-navigate", (event, url) => {
        if (!isWebUrl(url)) event.preventDefault();
      });
    });
  }

  return {
    isOpen: (shopId) => {
      const win = windows.get(shopId);
      return Boolean(win && !win.isDestroyed());
    },

    async open(shop) {
      const existing = windows.get(shop.id);
      if (existing && !existing.isDestroyed()) {
        if (!existing.isVisible()) existing.show();
        background.delete(shop.id);
        if (existing.isMinimized()) existing.restore();
        existing.focus();
        return;
      }
      await applyProxy(shop);
      const titlePrefix = `${shop.name} · ${PLATFORM_LABELS[shop.platform]}`;
      const win = new BrowserWindow({
        width: 1280,
        height: 860,
        title: titlePrefix,
        autoHideMenuBar: true,
        webPreferences: secureWebPreferences(shop.id),
      });
      windows.set(shop.id, win);
      guardContents(win, shop);
      // 主框架每次跳转后等地址稳定，再交给登录判定（只看地址，不读页面内容）。
      let settleTimer: ReturnType<typeof setTimeout> | undefined;
      const scheduleSettle = () => {
        revisions.set(shop.id, (revisions.get(shop.id) ?? 0) + 1);
        clearTimeout(settleTimer);
        settleTimer = setTimeout(() => {
          if (!win.isDestroyed()) options.onSettledUrl(shop.id, win.webContents.getURL());
        }, URL_SETTLE_MS);
      };
      win.webContents.on("did-navigate", scheduleSettle);
      win.webContents.on("did-navigate-in-page", (_event, _url, isMainFrame) => {
        if (isMainFrame) scheduleSettle();
      });
      // 标题始终带店铺名，避免多个店铺窗口分不清。
      win.on("page-title-updated", (event, title) => {
        event.preventDefault();
        win.setTitle(title ? `${titlePrefix} — ${title}` : titlePrefix);
      });
      win.on("closed", () => {
        clearTimeout(settleTimer);
        windows.delete(shop.id);
        options.onChanged();
      });
      options.logger.info("[ecom-shops] shop window opened", {
        shopId: shop.id,
        platform: shop.platform,
      });
      void win.loadURL(PLATFORM_HOME_URLS[shop.platform]).catch((error: unknown) => {
        options.logger.warn(
          "[ecom-shops] shop home page failed to load",
          { shopId: shop.id },
          error,
        );
      });
    },

    close(shopId) {
      const win = windows.get(shopId);
      if (win && !win.isDestroyed()) win.destroy();
      windows.delete(shopId);
    },

    applyProxy,

    currentUrl(shopId) {
      const win = windows.get(shopId);
      return win && !win.isDestroyed() ? win.webContents.getURL() : null;
    },

    async probe(shop) {
      await applyProxy(shop);
      const win = new BrowserWindow({ show: false, webPreferences: secureWebPreferences(shop.id) });
      guardContents(win, shop);
      win.webContents.setAudioMuted(true);
      try {
        return await new Promise<string | null>((resolve) => {
          let settleTimer: ReturnType<typeof setTimeout> | undefined;
          const finish = (url: string | null) => {
            clearTimeout(settleTimer);
            clearTimeout(timeout);
            resolve(url);
          };
          const timeout = setTimeout(
            () => finish(win.isDestroyed() ? null : win.webContents.getURL() || null),
            PROBE_TIMEOUT_MS,
          );
          const scheduleSettle = () => {
            clearTimeout(settleTimer);
            settleTimer = setTimeout(() => finish(win.webContents.getURL()), URL_SETTLE_MS);
          };
          win.webContents.on("did-navigate", scheduleSettle);
          win.webContents.on("did-navigate-in-page", (_event, _url, isMainFrame) => {
            if (isMainFrame) scheduleSettle();
          });
          win.webContents.on("did-fail-load", (_event, code, _desc, _url, isMainFrame) => {
            // -3 是被后续跳转打断，不算失败。
            if (isMainFrame && code !== -3) finish(null);
          });
          void win.loadURL(PLATFORM_HOME_URLS[shop.platform]).catch(() => undefined);
        });
      } finally {
        if (!win.isDestroyed()) win.destroy();
      }
    },

    async clearData(shopId) {
      const ses = shopSession(shopId);
      await ses.clearStorageData();
      await ses.clearCache();
    },

    closeAll() {
      for (const win of windows.values()) if (!win.isDestroyed()) win.destroy();
      windows.clear();
    },

    pageState(shopId) {
      const win = windows.get(shopId);
      if (!win || win.isDestroyed()) return null;
      return { url: win.webContents.getURL(), revision: revisions.get(shopId) ?? 0 };
    },

    async capturePage(shopId) {
      const win = windows.get(shopId);
      if (!win || win.isDestroyed()) return null;
      const html = (await win.webContents.executeJavaScriptInIsolatedWorld(
        COLLECTOR_WORLD_ID,
        [{ code: '"<!DOCTYPE html>\\n" + document.documentElement.outerHTML' }],
        false,
      )) as unknown;
      const cookies = await shopSession(shopId).cookies.get({});
      const nicknames = cookies
        .filter((c) => NICKNAME_COOKIES.has(c.name) && c.value)
        .map((c) => c.value);
      return {
        url: win.webContents.getURL(),
        html: typeof html === "string" ? html : "",
        nicknames,
      };
    },

    async openBackground(shop, url, timeoutMs = 30_000) {
      const existing = windows.get(shop.id);
      if (existing && !existing.isDestroyed()) return { ok: false, reason: "busy" };
      await applyProxy(shop);
      const titlePrefix = `${shop.name} · ${PLATFORM_LABELS[shop.platform]}`;
      const win = new BrowserWindow({
        show: false,
        width: 1280,
        height: 860,
        title: titlePrefix,
        autoHideMenuBar: true,
        webPreferences: { ...secureWebPreferences(shop.id), backgroundThrottling: false },
      });
      windows.set(shop.id, win);
      background.add(shop.id);
      guardContents(win, shop);
      win.webContents.setAudioMuted(true);
      win.on("page-title-updated", (event, title) => {
        event.preventDefault();
        win.setTitle(title ? `${titlePrefix} — ${title}` : titlePrefix);
      });
      options.onChanged();
      return new Promise((resolveOpen) => {
        let settleTimer: ReturnType<typeof setTimeout> | undefined;
        let settled = false;
        const finish = (
          result: { ok: true; url: string } | { ok: false; reason: "load_failed" },
        ) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          resolveOpen(result);
        };
        const timeout = setTimeout(() => {
          const current = win.isDestroyed() ? "" : win.webContents.getURL();
          finish(current ? { ok: true, url: current } : { ok: false, reason: "load_failed" });
        }, timeoutMs);
        const scheduleSettle = () => {
          revisions.set(shop.id, (revisions.get(shop.id) ?? 0) + 1);
          clearTimeout(settleTimer);
          settleTimer = setTimeout(() => {
            if (win.isDestroyed()) return;
            const current = win.webContents.getURL();
            options.onSettledUrl(shop.id, current);
            finish({ ok: true, url: current });
          }, URL_SETTLE_MS);
        };
        win.webContents.on("did-navigate", scheduleSettle);
        win.webContents.on("did-navigate-in-page", (_event, _url, isMainFrame) => {
          if (isMainFrame) scheduleSettle();
        });
        win.webContents.on("did-fail-load", (_event, code, _desc, _url, isMainFrame) => {
          if (isMainFrame && code !== -3) finish({ ok: false, reason: "load_failed" });
        });
        win.on("closed", () => {
          clearTimeout(settleTimer);
          windows.delete(shop.id);
          background.delete(shop.id);
          finish({ ok: false, reason: "load_failed" });
          options.onChanged();
        });
        void win.loadURL(url).catch(() => undefined);
      });
    },

    closeBackground(shopId) {
      const win = windows.get(shopId);
      if (!background.has(shopId) || !win || win.isDestroyed() || win.isVisible()) return;
      win.destroy();
    },

    async screenshot(shopId) {
      const win = windows.get(shopId);
      if (!win || win.isDestroyed()) return null;
      try {
        const image = await win.webContents.capturePage();
        return image.isEmpty() ? null : image.toPNG();
      } catch {
        return null;
      }
    },

    async uploadFile(shopId, selector, file) {
      const win = windows.get(shopId);
      if (!win || win.isDestroyed()) return false;
      const dbg = win.webContents.debugger;
      const attachedBefore = dbg.isAttached();
      if (!attachedBefore) dbg.attach("1.3");
      try {
        const { root } = (await dbg.sendCommand("DOM.getDocument", { depth: 0 })) as {
          root: { nodeId: number };
        };
        const { nodeId } = (await dbg.sendCommand("DOM.querySelector", {
          nodeId: root.nodeId,
          selector,
        })) as { nodeId: number };
        if (!nodeId) return false;
        await dbg.sendCommand("DOM.setFileInputFiles", { nodeId, files: [file] });
        return true;
      } catch (error) {
        options.logger.warn("[ecom-shops] 放图片失败", error instanceof Error ? error.message : "");
        return false;
      } finally {
        if (!attachedBefore && dbg.isAttached()) dbg.detach();
      }
    },

    async runCollector(shopId, source) {
      const win = windows.get(shopId);
      if (!win || win.isDestroyed()) throw new Error("店铺窗口已关闭");
      // 隔离环境：能读页面 DOM，但和页面自己的脚本变量互不可见；不暴露任何 Node 或 Electron 能力。
      return win.webContents.executeJavaScriptInIsolatedWorld(
        COLLECTOR_WORLD_ID,
        [{ code: source }],
        true,
      );
    },
  };
}
