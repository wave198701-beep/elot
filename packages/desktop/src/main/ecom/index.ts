// EcomPilot 主进程模块（ecom-desktop-main）的唯一入口。
// 第一个副作用 import 设置独立数据目录、主目录和应用名，必须早于任何读取它们的模块。
import "./homeIsolationBootstrap.js";
import "./dataBaseDirBootstrap.js";
// 第二个副作用 import：按品牌开关关闭智谱登录和模型遥测（改写 process.env，子进程继承）。
import "./serviceSwitchesBootstrap.js";

export { ECOM_BRAND } from "./brand.generated.js";
export { resolveEcomDataBaseDir } from "./dataBaseDirPath.js";
export { resolveEcomApplicationName, resolveEcomUserDataName } from "./applicationName.js";
export { applyEcomServiceSwitches, ECOM_DISABLED_SERVICE_ENV } from "./serviceSwitches.js";
export { createConfigSealKeyReader, loadConfigSealKey } from "./configSealKey.js";
export type { EcomBrand, EcomDataBaseDirResolver } from "./contract.js";
