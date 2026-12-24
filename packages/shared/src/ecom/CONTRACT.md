# ecom-shared

EcomPilot 放在 `@zcode/shared` 里的接入点（Modified by EcomPilot：新增目录）。`shared/src/index.ts` 用 `export * from "./ecom/index.js"` 整体导出，其他包从 `@zcode/shared` 引用。

意图：主进程、Agent 的 Bash 工具、host 的终端都要用到"主目录隔离 / 还原"，只能放在它们共同依赖的 shared 包里。

不变量：

- `isolateEcomHomeEnv` 只由 EcomPilot 主进程最早期调用一次（`packages/desktop/src/main/ecom/homeIsolationBootstrap.ts`）；已隔离（存在 `ECOM_REAL_HOME_JSON`）时不重复改写。
- `restoreEcomRealHomeEnv` 只改传入的目标环境，不改 `process.env`；没有 `ECOM_REAL_HOME_JSON` 时什么都不做，所以对原版 ZCode 行为无影响。
- Windows 上按不区分大小写匹配环境变量名。
- 只用于用户工具（Bash、终端）。MCP 进程不还原：官方插件的 MCP 宿主是 ZCode 代码，会写 `~/.zcode`。
