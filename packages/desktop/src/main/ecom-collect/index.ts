// ecom-collect 入口：适配器加载（主进程）。采集运行时本身在 ecom-core（createCollectRuntime）。
export {
  createCollectorReader,
  loadAdapterManifests,
  MAX_COLLECTOR_BYTES,
  MAX_MANIFEST_BYTES,
} from "./adapterLoader.js";
export type { LoadedAdapters } from "./adapterLoader.js";
