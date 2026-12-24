/**
 * ecom-ui 模块清单（architecture-governance managed 模块）。
 * 修改 requires 时同步更新 architecture-policy.yaml（检查器会校验两者一致）。
 */
export const ecomUiModule = {
  id: "ecom-ui",
  requires: ["ui", "shared", "ecom-core"],
  provides: ["ecom-ui"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
