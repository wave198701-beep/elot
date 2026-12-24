// EcomPilot：Electron 应用名（菜单「退出 …」、单实例锁）用品牌的显示名，与官方 ZCode 分开。
// 2026-12-19 改名「波动数字电商」：userData 目录名单独固定为改名前的 EcomPilot（resolveEcomUserDataName），
// 应用名变了也不会换目录，店铺登录、窗口状态都还在。
import { ECOM_BRAND } from "./brand.generated.js";

export function resolveEcomApplicationName(isPackaged: boolean, flavor: string): string {
  if (!isPackaged) return `${ECOM_BRAND.displayName} Dev`;
  return flavor === "preview" ? ECOM_BRAND.previewDisplayName : ECOM_BRAND.displayName;
}

/** userData 目录名：%APPDATA%\<这个名字>。和改名前的应用名一样。 */
export function resolveEcomUserDataName(isPackaged: boolean, flavor: string): string {
  if (!isPackaged) return `${ECOM_BRAND.appDataName} Dev`;
  return flavor === "preview" ? ECOM_BRAND.previewAppDataName : ECOM_BRAND.appDataName;
}
