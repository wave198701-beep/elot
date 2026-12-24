/**
 * ecom-desktop-main 对外契约。
 *
 * - ECOM_BRAND：品牌常量，由 branding/scripts/apply-brand.mjs 根据 branding/brand.json 生成，只读。
 * - resolveEcomDataBaseDir：纯函数，无副作用；环境里已有 ZCODE_DATA_BASE_DIR 时返回 null（表示不覆盖），
 *   否则返回 <系统应用数据目录>/<dataBaseDirName>。真正写入 process.env 的是 index.ts 引入的副作用模块。
 * - applyEcomServiceSwitches：服务关闭时改写 env（关智谱登录、关模型遥测、删 OTLP 地址、预装工具下载改指停用地址），返回删掉的键名。
 */
import type { ECOM_BRAND } from "./brand.generated.js";

export type EcomBrand = typeof ECOM_BRAND;

export type EcomDataBaseDirResolver = (
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  home: string,
) => string | null;

export type EcomServiceSwitchApplier = (
  env: NodeJS.ProcessEnv,
  zcodeServicesEnabled: boolean,
  disabledServicesOrigin?: string,
) => string[];
