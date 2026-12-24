// 溯源：每条入库数据都要能查到店铺、来源、采集或导入时间、适配器（或导入器）版本。
// 日报和 AI 回答里没有来源的数字不得出现（路线图设计原则第 2 条）。
import { z } from "zod";
import { importIdSchema, isoTimeSchema, shopIdSchema } from "./ids.js";

export const adapterIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]{1,40}$/, "适配器 ID 只能用小写字母、数字和连字符");
export const semverSchema = z.string().regex(/^\d+\.\d+\.\d+$/, "版本号格式应为 1.2.3");
export const resourceIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,40}$/, "资源 ID 只能用小写字母、数字和连字符");

/** 浏览器页面上采集的数据。 */
export const pageProvenanceSchema = z.object({
  kind: z.literal("page"),
  shopId: shopIdSchema,
  url: z.url({ protocol: /^https?$/ }),
  adapterId: adapterIdSchema,
  adapterVersion: semverSchema,
  resourceId: resourceIdSchema,
  collectedAt: isoTimeSchema,
});

/** 在已登录页面的会话里调用页面接口拿到的数据（经内核限速）。 */
export const apiProvenanceSchema = z.object({
  kind: z.literal("api"),
  shopId: shopIdSchema,
  endpoint: z.url({ protocol: /^https?$/ }),
  adapterId: adapterIdSchema,
  adapterVersion: semverSchema,
  resourceId: resourceIdSchema,
  collectedAt: isoTimeSchema,
});

/** 用户导入的文件（CSV、Excel）。 */
export const fileProvenanceSchema = z.object({
  kind: z.literal("file"),
  shopId: shopIdSchema,
  importId: importIdSchema,
  fileName: z.string().min(1).max(260),
  fileSha256: z.string().regex(/^[a-f0-9]{64}$/),
  importerId: adapterIdSchema,
  importerVersion: semverSchema,
  /** 文件里的行号（从 1 开始，不含表头）。 */
  rowNumber: z.number().int().min(1).optional(),
  importedAt: isoTimeSchema,
});

export const provenanceSchema = z.discriminatedUnion("kind", [
  pageProvenanceSchema,
  apiProvenanceSchema,
  fileProvenanceSchema,
]);
export type Provenance = z.infer<typeof provenanceSchema>;
export type PageProvenance = z.infer<typeof pageProvenanceSchema>;
export type FileProvenance = z.infer<typeof fileProvenanceSchema>;

/** 给人看的一行来源说明，例如"店铺 shop_x · 页面 https://… · taobao@1.0.0 · 2026-12-14T08:00:00Z"。 */
export function describeProvenance(p: Provenance): string {
  switch (p.kind) {
    case "page":
      return `店铺 ${p.shopId} · 页面 ${p.url} · ${p.adapterId}@${p.adapterVersion}/${p.resourceId} · ${p.collectedAt}`;
    case "api":
      return `店铺 ${p.shopId} · 接口 ${p.endpoint} · ${p.adapterId}@${p.adapterVersion}/${p.resourceId} · ${p.collectedAt}`;
    case "file":
      return `店铺 ${p.shopId} · 文件 ${p.fileName}${p.rowNumber ? ` 第 ${p.rowNumber} 行` : ""} · ${p.importerId}@${p.importerVersion} · ${p.importedAt}`;
  }
}
