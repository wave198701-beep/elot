// Modified by EcomPilot: 注入 __ECOM_DEVELOPER_SURFACES_ENABLED__（程序员界面开关）；branding/brand.json 的 zcodeServices.enabled 为 false 时，三项能力一律关闭，不受环境变量影响；
// 同时把开关本身注入 __ZCODE_SERVICES_ENABLED__，界面层据此隐藏套餐、额度、购买入口。
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { ECOM_BRAND } from "../packages/desktop/scripts/ecom-brand.generated.mjs";

/**
 * 桌面构建期可选能力的唯一解析入口：ARMS RUM 上报、事件上报、自动更新。
 * 优先级：构建进程环境变量 > config/private/build-defaults.json（仅内部仓库存在）> 关闭。
 * 规则见 docs/desktop/build-time-optional-capabilities.md。
 */
export const PRIVATE_BUILD_DEFAULTS_PATH = resolve(
  import.meta.dirname,
  "../config/private/build-defaults.json",
);

const ENABLED_VALUES = new Set(["1", "true", "yes"]);

async function readPrivateDefaults(path) {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`构建期私有默认配置必须是 JSON 对象：${path}`);
    }
    return parsed;
  } catch (error) {
    if (error?.code === "ENOENT") return {};
    throw error;
  }
}

function pickValue(env, defaults, key) {
  // 环境变量显式设置（包括空字符串）时优先，空字符串表示关闭该项能力
  if (typeof env[key] === "string") return env[key].trim();
  const value = defaults[key];
  return typeof value === "string" ? value.trim() : "";
}

export async function resolveBuildTimeConfig(
  env = process.env,
  { defaultsPath = PRIVATE_BUILD_DEFAULTS_PATH, zcodeServicesEnabled = ECOM_BRAND.zcodeServicesEnabled } = {},
) {
  // EcomPilot：不向智谱 / ZCode 上报，也不走它们的自动更新。构建机上残留的 ZCODE_* 变量不能把它们打开。
  if (!zcodeServicesEnabled) {
    return {
      armsRumEndpoint: "",
      telemetryReportEndpoint: "",
      autoUpdateEnabled: false,
      zcodeServicesEnabled: false,
    };
  }
  const defaults = await readPrivateDefaults(defaultsPath);
  return {
    armsRumEndpoint: pickValue(env, defaults, "ZCODE_ARMS_RUM_ENDPOINT"),
    telemetryReportEndpoint: pickValue(env, defaults, "ZCODE_TELEMETRY_REPORT_ENDPOINT"),
    autoUpdateEnabled: ENABLED_VALUES.has(
      pickValue(env, defaults, "ZCODE_AUTO_UPDATE").toLowerCase(),
    ),
    zcodeServicesEnabled: true,
  };
}

export function createBuildTimeConfigDefines(config) {
  return {
    __ZCODE_ARMS_RUM_ENDPOINT__: JSON.stringify(config.armsRumEndpoint),
    __ZCODE_TELEMETRY_REPORT_ENDPOINT__: JSON.stringify(config.telemetryReportEndpoint),
    __ZCODE_AUTO_UPDATE_ENABLED__: JSON.stringify(config.autoUpdateEnabled),
    __ZCODE_SERVICES_ENABLED__: JSON.stringify(config.zcodeServicesEnabled !== false),
    // EcomPilot：程序员界面开关与 ZCode 服务开关独立，直接取品牌配置。
    __ECOM_DEVELOPER_SURFACES_ENABLED__: JSON.stringify(
      config.developerSurfacesEnabled ?? ECOM_BRAND.developerSurfacesEnabled,
    ),
  };
}
