/**
 * ecom-adapters 对外契约：内置采集规则的目录约定（数据在磁盘上，不是 TS 接口）。
 *
 * - 每个子目录一个适配器：`<id>/manifest.json`（ecom-core 的 adapterManifestSchema）和 `<id>/collectors/*.js`。
 * - 采集脚本是整段脚本，最后一个表达式是 `(async () => { ... })()`；在店铺页面的隔离环境里运行，
 *   返回数据对象，或 `{ reason, message }` 报告失败（原因码见 ecom-core/reasons.ts）。
 * - 清单里每个资源的 schema 名必须在 ecom-core 的 ADAPTER_SCHEMA_BINDINGS 里登记。
 * - 打包时整个目录（不含 .ts）复制到 resources/ecom-adapters。
 */
export const ECOM_ADAPTER_IDS = ["taobao", "sycm"] as const;
export type EcomAdapterId = (typeof ECOM_ADAPTER_IDS)[number];
