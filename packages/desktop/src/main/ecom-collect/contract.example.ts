/**
 * ecom-collect 标准调用示例：加载适配器，交给 ecom-core 的采集运行时。
 */
import { createCollectorReader, loadAdapterManifests } from "./index.js";

export async function exampleEcomCollect(adaptersDir: string) {
  const { manifests, errors } = await loadAdapterManifests(adaptersDir);
  const loadCollector = createCollectorReader(adaptersDir);
  return { manifests, errors, loadCollector };
}
