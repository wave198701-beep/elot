/**
 * ecom-shops 标准调用示例：主进程启动时注册一次。
 */
import { registerEcomShops } from "./index.js";

export function exampleEcomShops(
  getDataDir: () => string,
  logger: Parameters<typeof registerEcomShops>[0]["logger"],
  support: Parameters<typeof registerEcomShops>[0]["support"],
) {
  registerEcomShops({ getDataDir, logger, support });
}
