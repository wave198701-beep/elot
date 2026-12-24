// 店铺管理服务：界面请求 → 本地数据库 + 店铺窗口。不依赖 Electron，便于测试。
import {
  type CreateShopInput,
  nextLoginState,
  type ShopLoginState,
  type ShopListItem,
  type ShopsBridgeResult,
  type Shop,
  type UpdateShopInput,
  shopIdSchema,
} from "@ecom/core";
import { EcomStoreError, type EcomStore } from "../ecom-store/index.js";

/** 店铺窗口的能力（Electron 实现见 electronShopWindows.ts）。 */
export interface ShopWindowsPort {
  isOpen(shopId: string): boolean;
  /** 打开或聚焦店铺窗口；打开前先应用代理。 */
  open(shop: Shop): Promise<void>;
  close(shopId: string): void;
  /** 更新店铺会话的代理（窗口开着时立即生效）。 */
  applyProxy(shop: Shop): Promise<void>;
  /** 清掉店铺会话的登录数据（Cookie、缓存、本地存储）。 */
  clearData(shopId: string): Promise<void>;
  /** 店铺窗口当前地址；窗口没开时为 null。 */
  currentUrl(shopId: string): string | null;
  /** 在不显示的窗口里用店铺会话打开起始页，等地址稳定后返回最终地址并关闭；失败返回 null。 */
  probe(shop: Shop): Promise<string | null>;
}

/** 两次「检查登录」之间至少间隔（毫秒），避免频繁访问平台。 */
export const LOGIN_CHECK_MIN_INTERVAL_MS = 30_000;

export interface ShopsServiceOptions {
  getStore(): EcomStore;
  windows: ShopWindowsPort;
  onChanged?: () => void;
  /** 某个店铺从已登录变为登录已过期时调用（桌面端弹系统通知）。 */
  onExpired?: (shop: Shop) => void;
  now?: () => Date;
  logger?: { warn: (...args: unknown[]) => void };
}

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

export function createShopsService(options: ShopsServiceOptions) {
  const changed = () => options.onChanged?.();
  const now = () => (options.now ?? (() => new Date()))();
  const lastCheckAt = new Map<string, number>();

  /** 记录一次观察到的地址，返回最新登录状态。 */
  function observeUrl(shop: Shop, url: string): ShopLoginState {
    const store = options.getStore();
    const previous = store.getLoginState(shop.id);
    const next = nextLoginState(previous, shop.platform, url, now().toISOString());
    if (!next) return previous;
    store.setLoginState(next);
    if (next.status === "expired" && previous.status !== "expired") options.onExpired?.(shop);
    changed();
    return next;
  }

  async function guard<T>(
    action: string,
    work: () => Promise<T> | T,
  ): Promise<ShopsBridgeResult<T>> {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      if (error instanceof EcomStoreError) return fail(error.message);
      options.logger?.warn(`[ecom-shops] ${action} failed`, error);
      return fail("操作失败，请重试");
    }
  }

  function requireShop(shopId: unknown): Shop {
    const parsed = shopIdSchema.safeParse(shopId);
    const shop = parsed.success ? options.getStore().getShop(parsed.data) : null;
    if (!shop) throw new EcomStoreError("shop_not_found", "找不到这个店铺");
    return shop;
  }

  return {
    list: () =>
      guard("list", (): ShopListItem[] => {
        const store = options.getStore();
        return store.listShops().map((shop) => ({
          shop,
          login: store.getLoginState(shop.id),
          windowOpen: options.windows.isOpen(shop.id),
        }));
      }),

    create: (input: unknown) =>
      guard("create", () => {
        const shop = options.getStore().createShop(input as CreateShopInput);
        changed();
        return shop;
      }),

    update: (input: unknown) =>
      guard("update", async () => {
        const before = requireShop((input as { id?: unknown } | null)?.id);
        const shop = options.getStore().updateShop(input as UpdateShopInput);
        if (shop.proxy !== before.proxy) await options.windows.applyProxy(shop);
        changed();
        return shop;
      }),

    remove: (shopId: unknown) =>
      guard("remove", async () => {
        const shop = requireShop(shopId);
        options.windows.close(shop.id);
        await options.windows.clearData(shop.id);
        options.getStore().deleteShop(shop.id);
        changed();
        return null;
      }),

    open: (shopId: unknown) =>
      guard("open", async () => {
        const shop = requireShop(shopId);
        await options.windows.open(shop);
        const store = options.getStore();
        if (store.getLoginState(shop.id).status === "never_opened") {
          // 打开过但还没检测登录（M1-4 登录中心负责检测）。
          store.setLoginState({
            shopId: shop.id,
            status: "unknown",
            checkedAt: null,
            lastLoginAt: null,
            detail: "",
          });
        }
        changed();
        return null;
      }),

    /** 店铺窗口地址稳定后由窗口层调用（不经过界面）。 */
    observe(shopId: string, url: string): void {
      const shop = options.getStore().getShop(shopId);
      if (shop) observeUrl(shop, url);
    },

    /** 「检查登录」：窗口开着看当前地址，没开就在不显示的窗口里打开起始页看会不会跳到登录页。 */
    check: (shopId: unknown) =>
      guard("check", async () => {
        const shop = requireShop(shopId);
        const at = now().getTime();
        const last = lastCheckAt.get(shop.id);
        if (last !== undefined && at - last < LOGIN_CHECK_MIN_INTERVAL_MS) {
          throw new EcomStoreError("invalid_input", "刚检查过，请稍后再试");
        }
        lastCheckAt.set(shop.id, at);
        const url = options.windows.isOpen(shop.id)
          ? options.windows.currentUrl(shop.id)
          : await options.windows.probe(shop);
        if (!url) throw new EcomStoreError("invalid_input", "没能打开店铺页面，请检查网络或代理");
        return observeUrl(shop, url);
      }),
  };
}

export type ShopsService = ReturnType<typeof createShopsService>;
