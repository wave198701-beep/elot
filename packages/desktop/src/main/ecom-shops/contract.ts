/**
 * ecom-shops 对外契约：店铺管理（主进程）。
 *
 * - registerEcomShops({ getDataDir, logger, support })：应用启动时调用一次。注册 `ECOM_SHOPS_CHANNELS` 的 IPC，
 *   按当前数据目录懒打开 ecom.db（数据目录变了自动换库），退出时关闭店铺窗口和数据库。
 * - createShopsService({ getStore, windows })：不依赖 Electron 的服务层，所有方法返回 `{ ok, value | message }`，
 *   失败只给中文说明，不抛到界面。删除店铺 = 关窗口 + 清登录数据 + 标记删除（已采集数据保留）。
 */
export type { ShopsService, ShopWindowsPort } from "./service.js";
