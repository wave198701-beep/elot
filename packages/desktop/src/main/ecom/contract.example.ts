/**
 * ecom-desktop-main 标准调用示例。
 */
import { ECOM_BRAND, resolveEcomDataBaseDir } from "./index.js";

export function exampleEcomDesktopMain(): { scheme: string; dataDir: string | null } {
  // 深链协议一律读品牌常量，不要写死字符串。
  const scheme = ECOM_BRAND.deepLinkScheme;
  // 只想知道会落到哪里时用纯函数；不要自己改 process.env。
  const dataDir = resolveEcomDataBaseDir({}, "win32", "C:\\Users\\example");
  return { scheme, dataDir };
}
