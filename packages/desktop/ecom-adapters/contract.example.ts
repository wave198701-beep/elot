/**
 * ecom-adapters 标准调用示例：主进程按目录加载内置规则（见 ecom-collect 的 loadAdapterManifests）。
 */
import { ECOM_ADAPTER_IDS } from "./index.js";

export function exampleEcomAdapters(rootDir: string): string[] {
  return ECOM_ADAPTER_IDS.map((id) => `${rootDir}/${id}/manifest.json`);
}
