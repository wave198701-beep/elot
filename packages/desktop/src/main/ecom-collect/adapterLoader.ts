// 适配器加载：从适配器目录读清单和采集脚本。每个适配器一个子目录：<根>/<适配器ID>/manifest.json、collectors/*.js。
// 防路径逃逸：脚本路径先过 ecom-core 的格式校验（只能在 collectors/ 下），再解析真实路径（含链接）确认仍在适配器目录内。
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { join, sep } from "node:path";
import {
  type AdapterManifest,
  adapterIdSchema,
  adapterManifestSchema,
  type CollectorSource,
  collectorPathSchema,
} from "@ecom/core";

/** 单个采集脚本上限 256 KB，超过拒绝运行。 */
export const MAX_COLLECTOR_BYTES = 256 * 1024;
/** 清单文件上限 64 KB。 */
export const MAX_MANIFEST_BYTES = 64 * 1024;

export interface LoadedAdapters {
  manifests: AdapterManifest[];
  /** 加载失败的适配器（目录名 + 中文原因），不影响其他适配器。 */
  errors: Array<{ dir: string; message: string }>;
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === "ENOENT";
}

function inside(base: string, target: string): boolean {
  const prefix = base.endsWith(sep) ? base : base + sep;
  // Windows 路径不分大小写，其他系统区分。
  return process.platform === "win32"
    ? target.toLowerCase().startsWith(prefix.toLowerCase())
    : target.startsWith(prefix);
}

/** 读根目录下所有适配器的清单；根目录不存在返回空。只认真实子目录（不跟随链接）。 */
export async function loadAdapterManifests(rootDir: string): Promise<LoadedAdapters> {
  const result: LoadedAdapters = { manifests: [], errors: [] };
  let entries;
  try {
    entries = await readdir(rootDir, { withFileTypes: true });
  } catch (error) {
    if (isMissing(error)) return result;
    throw error;
  }
  const seen = new Set<string>();
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const dir = entry.name;
    const fail = (message: string) => result.errors.push({ dir, message });
    if (!adapterIdSchema.safeParse(dir).success) {
      fail("目录名不是合法的适配器 ID");
      continue;
    }
    const file = join(rootDir, dir, "manifest.json");
    try {
      const info = await stat(file);
      if (info.size > MAX_MANIFEST_BYTES) {
        fail("manifest.json 超过 64 KB");
        continue;
      }
      const parsed = adapterManifestSchema.safeParse(JSON.parse(await readFile(file, "utf8")));
      if (!parsed.success) {
        fail(`manifest.json 不合格：${parsed.error.issues[0]?.message ?? "格式不对"}`);
        continue;
      }
      if (parsed.data.id !== dir) {
        fail(`清单里的 ID（${parsed.data.id}）和目录名不一致`);
        continue;
      }
      if (seen.has(parsed.data.id)) continue;
      seen.add(parsed.data.id);
      result.manifests.push(parsed.data);
    } catch (error) {
      fail(isMissing(error) ? "缺少 manifest.json" : "manifest.json 不是合法的 JSON");
    }
  }
  return result;
}

/** 返回 ecom-core 采集运行时要的 loadCollector：按适配器 ID 和清单里的脚本路径读脚本。 */
export function createCollectorReader(rootDir: string) {
  return async (adapterId: string, collectorPath: string): Promise<CollectorSource> => {
    const notFound = (message: string): CollectorSource => ({
      ok: false,
      reason: "adapter_not_found",
      message,
    });
    if (!adapterIdSchema.safeParse(adapterId).success) return notFound("适配器 ID 不合法");
    if (!collectorPathSchema.safeParse(collectorPath).success) {
      return notFound("采集脚本路径不合法");
    }
    try {
      const base = await realpath(join(rootDir, adapterId));
      const target = await realpath(join(base, collectorPath));
      if (!inside(base, target)) return notFound("采集脚本不在适配器目录内，已拒绝");
      const info = await stat(target);
      if (!info.isFile()) return notFound("采集脚本不是文件");
      if (info.size > MAX_COLLECTOR_BYTES) {
        return {
          ok: false,
          reason: "collector_too_large",
          message: `采集脚本 ${Math.ceil(info.size / 1024)} KB，超过 256 KB 上限`,
        };
      }
      return { ok: true, source: await readFile(target, "utf8") };
    } catch (error) {
      return notFound(isMissing(error) ? "采集脚本不存在" : "读取采集脚本失败");
    }
  };
}
