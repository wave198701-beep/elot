// 页面样本（M1-8）：把店铺窗口当前页面存成离线测试样本，存之前去掉个人信息。
// 存到 <数据目录>/ecom/samples/<店铺ID>/<时间>-<页面类型>.html；样本只留在本机，提交进仓库前还要人工再查一遍。
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { IpcMain } from "electron";
import {
  type AdapterManifest,
  classifyPage,
  decodeNicknameCookie,
  ECOM_SHOPS_CHANNELS,
  MAX_SAMPLE_BYTES,
  type SavedSample,
  scrubSampleHtml,
  type ShopsBridgeResult,
} from "@ecom/core";

export class SampleError extends Error {}

export interface SampleSaverPorts {
  dataDir(): string;
  manifests(): Promise<readonly AdapterManifest[]>;
  capturePage(shopId: string): Promise<{ url: string; html: string; nicknames: string[] } | null>;
  shopExists(shopId: string): boolean;
  now(): Date;
}

/** 北京时间 20261215-103000。 */
function stamp(at: Date): string {
  return new Date(at.getTime() + 8 * 3600 * 1000)
    .toISOString()
    .slice(0, 19)
    .replace(/[-:]/g, "")
    .replace("T", "-");
}

export function createSampleSaver(ports: SampleSaverPorts) {
  return {
    async save(shopId: unknown): Promise<SavedSample> {
      if (
        typeof shopId !== "string" ||
        !/^[A-Za-z0-9_-]{1,80}$/.test(shopId) ||
        !ports.shopExists(shopId)
      ) {
        throw new SampleError("找不到这个店铺");
      }
      const page = await ports.capturePage(shopId);
      if (!page) throw new SampleError("请先打开店铺窗口，并停在要保存的页面上");
      if (!/^https?:/.test(page.url)) throw new SampleError("店铺窗口还没有打开网页");
      if (!page.html) throw new SampleError("读取页面内容失败，请等页面加载完再试");
      const nicknames = page.nicknames.map(decodeNicknameCookie);
      const scrubbed = scrubSampleHtml(page.html, nicknames);
      const cleanUrl = scrubSampleHtml(page.url, nicknames).html;
      const total = Object.values(scrubbed.counts).reduce((a, b) => a + b, 0);
      const matched = classifyPage(await ports.manifests(), page.url);
      const at = ports.now();
      const fileName = `${stamp(at)}-${matched ? `${matched.adapterId}-${matched.pageType}` : "page"}.html`;
      const header = `<!-- EcomPilot 页面样本 ${JSON.stringify({
        url: cleanUrl,
        savedAt: at.toISOString(),
        page: matched ? `${matched.adapterId}/${matched.pageType}` : null,
        scrubbed: scrubbed.counts,
      }).replace(/--/g, "- -")} -->\n`;
      const content = header + scrubbed.html;
      if (Buffer.byteLength(content, "utf8") > MAX_SAMPLE_BYTES) {
        throw new SampleError("页面太大（超过 10 MB），没有保存");
      }
      const dir = join(ports.dataDir(), "ecom", "samples", shopId);
      await mkdir(dir, { recursive: true });
      const path = join(dir, fileName);
      await writeFile(path, content, "utf8");
      return { fileName, path, url: cleanUrl, pageLabel: matched?.label ?? "", scrubbed: total };
    },
  };
}

export function registerSampleIpc(options: {
  ipcMain: IpcMain;
  samples: ReturnType<typeof createSampleSaver>;
  show(path: string): void;
  logger: { warn: (...args: unknown[]) => void };
}): void {
  options.ipcMain.handle(
    ECOM_SHOPS_CHANNELS.saveSample,
    async (_event, shopId: unknown): Promise<ShopsBridgeResult<SavedSample>> => {
      try {
        const saved = await options.samples.save(shopId);
        options.show(saved.path);
        return { ok: true, value: saved };
      } catch (error) {
        if (error instanceof SampleError) return { ok: false, message: error.message };
        options.logger.warn("[ecom-shops] save sample failed", error);
        return { ok: false, message: "保存样本失败，请重试" };
      }
    },
  );
}
