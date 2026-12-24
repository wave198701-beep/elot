// EcomPilot：关闭智谱 / ZCode 的在线服务（运行时部分）。
//
// branding/brand.json 的 zcodeServices.enabled 为 false 时，在主进程最早期改写 process.env：
// - 关闭智谱账号登录：ZAI_OAUTH_ENABLED、BIGMODEL_OAUTH_ENABLED = false。
//   services/src/oauth/providers/*ProviderConfig.ts 读这两个变量决定 provider 是否启用，
//   OAuthService 只列出、只恢复已启用的 provider；Z.ai (CN) 继承 Z.ai 的开关。
// - 关闭模型遥测：ZCODE_MODEL_TELEMETRY_ENABLED = false，并删除所有 OTEL_EXPORTER_OTLP_*。
//   Agent 的 telemetry/bootstrap.ts 在没有 OTLP 地址或显式关闭时不加载 OTel SDK。
// - 关闭营销触达：ZCODE_MARKETING_TOUCH_ENABLED = false（services/src/node.ts 读它，不再请求 /api/v1/marketing/touch）。
// - 关闭套餐相关请求（M0-5）：ZCODE_CODING_PLAN_ENABLED = false（client/configs、企业套餐定价），
//   ZCODE_CLIENT_CONFIG_ENABLED = false（公开客户端配置）。界面层另由构建期 __ZCODE_SERVICES_ENABLED__ 隐藏入口。
// - 关闭服务端推荐场景和 ZCode 官方插件市场（M0-6）：ZCODE_CLIENT_SCENES_ENABLED、
//   ZCODE_OFFICIAL_PLUGIN_MARKETPLACE_ENABLED = false（Agent 不再访问 cdn-zcode.z.ai 的市场清单和图标清单）。
// - 预装工具（Python、LibreOffice 等）不再从 cdn-zcode.z.ai 下载：
//   ZCODE_PREINSTALLED_TOOLS_CDN_BASE_URL 指向品牌的停用地址（desktop/src/preinstalled-tools/catalog.ts 读它），
//   下载会失败，工具显示为未安装。以后要预装，换成自有 CDN（M3）。
// host、Agent 子进程从主进程环境继承这些值（这几个键不在 runtimeEnv 的清洗名单里，
// 遥测键会被 captureZCodeAgentTelemetryEnv 定向传给 Agent）。
// 构建期部分（ARMS、事件上报、安装包 OTLP、自动更新）见 scripts/build-time-config.mjs。
// 以后接入自有崩溃上报（M3）时，从这里加自己的开关，不要重新打开 ZCode 的上报。
export const ECOM_DISABLED_SERVICE_ENV = Object.freeze({
  ZAI_OAUTH_ENABLED: "false",
  BIGMODEL_OAUTH_ENABLED: "false",
  ZCODE_MODEL_TELEMETRY_ENABLED: "false",
  ZCODE_MARKETING_TOUCH_ENABLED: "false",
  ZCODE_CODING_PLAN_ENABLED: "false",
  ZCODE_CLIENT_CONFIG_ENABLED: "false",
  ZCODE_CLIENT_SCENES_ENABLED: "false",
  ZCODE_OFFICIAL_PLUGIN_MARKETPLACE_ENABLED: "false",
} as const);

/** 改写传入的 env；返回被删除的 OTLP 键名，便于测试和日志。服务开启时不做任何事。 */
export function applyEcomServiceSwitches(
  env: NodeJS.ProcessEnv,
  zcodeServicesEnabled: boolean,
  disabledServicesOrigin?: string,
): string[] {
  if (zcodeServicesEnabled) return [];
  Object.assign(env, ECOM_DISABLED_SERVICE_ENV);
  if (disabledServicesOrigin)
    env.ZCODE_PREINSTALLED_TOOLS_CDN_BASE_URL = `${disabledServicesOrigin.replace(/\/+$/, "")}/zcode/preinstalled-tools`;
  const removed = Object.keys(env).filter((key) => key.toUpperCase().startsWith("OTEL_EXPORTER_OTLP_"));
  for (const key of removed) delete env[key];
  return removed;
}
