/**
 * ecom-adapters 模块清单（architecture-governance managed 模块）。
 * 内置采集规则：manifest.json + collectors/*.js，由主进程 ecom-collect 从磁盘加载，不被 TS 代码 import。
 * 修改 requires 时同步更新 architecture-policy.yaml（检查器会校验两者一致）。
 */
export const ecomAdaptersModule = {
  id: "ecom-adapters",
  requires: [],
  provides: ["ecom-adapters"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
