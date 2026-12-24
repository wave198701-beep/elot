/**
 * ecom-collect 对外契约：适配器加载（主进程）。
 *
 * - loadAdapterManifests(rootDir)：读 `<根>/<适配器ID>/manifest.json`，逐个用 ecom-core schema 校验；
 *   坏的适配器记进 errors，不影响别的。根目录不存在返回空。不跟随链接目录。
 * - createCollectorReader(rootDir)：返回采集运行时的 loadCollector。脚本路径只能在 collectors/ 下，
 *   解析真实路径后仍须在适配器目录内（防 `..` 和链接逃逸）；超过 256 KB 返回 collector_too_large。
 */
export type { LoadedAdapters } from "./adapterLoader.js";
