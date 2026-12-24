# ecom-desktop-main

EcomPilot 在 ZCode 桌面主进程里的品牌与数据目录接入点。

意图：把对 ZCode 主进程的品牌改动收拢到一个受管模块，其余文件只引用 `./ecom/index.js`。

不变量：

- `brand.generated.ts` 只由 `pnpm brand:apply` 生成，不手改；内容与 `branding/brand.json` 一致（`pnpm brand:check` 校验）。
- 主进程入口 `src/main/index.ts` 的第一个 import 必须是本模块，保证 `ZCODE_DATA_BASE_DIR` 早于 `services/src/paths.ts` 被设置。
- 已设置的 `ZCODE_DATA_BASE_DIR` 永远不被覆盖（开发、测试、用户显式指定优先）。
- `.zcode` 目录名不变。
- `brand.json` 的 `zcodeServices.enabled` 为 false 时，`serviceSwitchesBootstrap.ts` 在主进程最早期关闭智谱登录（`ZAI_OAUTH_ENABLED`、`BIGMODEL_OAUTH_ENABLED`）、模型遥测（`ZCODE_MODEL_TELEMETRY_ENABLED`，删除 `OTEL_EXPORTER_OTLP_*`）和营销触达（`ZCODE_MARKETING_TOUCH_ENABLED`），并把预装工具下载地址（`ZCODE_PREINSTALLED_TOOLS_CDN_BASE_URL`）指向 `zcodeServicesOrigin`；子进程继承。构建期上报由 `scripts/build-time-config.mjs` 关闭。
- 主目录隔离（`homeIsolationBootstrap.ts`，最先执行）：ZCode 把会话库、插件、日志、设置硬编码在 `<home>/.zcode`。EcomPilot 进程把 `HOME`（Windows 另加 `USERPROFILE`）改成数据目录（`%APPDATA%\EcomPilot` 等），真实值存进 `ECOM_REAL_HOME_JSON`，从而不读写官方 ZCode 的 `~/.zcode`。改之前先查询一遍 Electron 的系统目录（appData 等），否则 Chromium 之后取不到。
- 用户工具看到真实主目录：Bash 工具（`buildExecutionEnv`）和终端（`resolveTerminalEnv`）用 `@zcode/shared` 的 `restoreEcomRealHomeEnv` 还原。MCP 进程不还原——官方插件的 MCP 宿主是 ZCode 代码，会写 `~/.zcode`。
- 应用名：未设置 `ZCODE_DESKTOP_APPLICATION_NAME` 时设为品牌名（开发版 `EcomPilot Dev`），userData 和单实例锁不与官方 ZCode 共用。
- 模型设置加密（`configSealKey.ts`）：随机密钥用系统加密存在 `<userData>/ecom-config-key`，由主进程经环境变量给 Host 和 Agent，读到后立刻从环境里删掉，不传给 Bash、MCP 等子进程。拿不到可靠的密钥就返回 null，照旧存明文，不能让用户的 Key 丢掉。
- 测试只引用纯函数文件（`serviceSwitches.ts`、`dataBaseDirPath.ts`、`applicationName.ts`），不要引用 `index.ts` 或 `*Bootstrap.ts`，它们会改写当前进程的环境变量。

交集：深链协议（`desktopDeepLinkUrl.ts`、`desktopOAuthDeepLink.ts`）读取 `ECOM_BRAND.deepLinkScheme`。

## M0-6 新增

- `homeIsolationBootstrap` 在隔离主目录后调用 `seedEcomDefaultInstructions`：`<隔离主目录>/.zcode/AGENTS.md` 不存在时写入品牌默认指令（`branding/default-instructions.md` → `defaultInstructions.generated.ts`），已存在不覆盖。没有隔离主目录时不写，不会碰真实主目录。
- `ECOM_DISABLED_SERVICE_ENV` 新增 `ZCODE_CLIENT_SCENES_ENABLED`、`ZCODE_OFFICIAL_PLUGIN_MARKETPLACE_ENABLED`（均为 "false"）。
- 主进程 `index.ts` 的手机远控功能开关跟随 `ECOM_BRAND.zcodeServicesEnabled`。
