// 采集请求与结果。结果要么成功（带数据和溯源），要么失败（带原因码），没有第三种。
import { z } from "zod";
import { isoTimeSchema, requestIdSchema, shopIdSchema } from "./ids.js";
import {
  adapterIdSchema,
  pageProvenanceSchema,
  resourceIdSchema,
  semverSchema,
} from "./provenance.js";
import { reasonCodeSchema } from "./reasons.js";

export const collectTriggerSchema = z.enum(["manual", "schedule", "agent"]);
export type CollectTrigger = z.infer<typeof collectTriggerSchema>;

export const collectRequestSchema = z.object({
  requestId: requestIdSchema,
  shopId: shopIdSchema,
  resourceId: resourceIdSchema,
  /** 发起时看到的页面地址；执行前地址变了返回 page_changed。 */
  expectedUrl: z.url({ protocol: /^https?$/ }),
  /** 发起时的页面版本号（页面每次跳转或内容大变加一）；不一致返回 revision_mismatch。 */
  expectedPageRevision: z.number().int().min(0).optional(),
  trigger: collectTriggerSchema,
  requestedAt: isoTimeSchema,
});
export type CollectRequest = z.infer<typeof collectRequestSchema>;

export const validationIssueSchema = z.object({
  /** 出问题的字段路径，如 `items.3.price`；整体问题为空串。 */
  path: z.string().max(200),
  message: z.string().max(300),
});
export type ValidationIssue = z.infer<typeof validationIssueSchema>;

export const collectSuccessSchema = z.object({
  ok: z.literal(true),
  requestId: requestIdSchema,
  shopId: shopIdSchema,
  adapterId: adapterIdSchema,
  adapterVersion: semverSchema,
  resourceId: resourceIdSchema,
  /** 数据用哪个 schema 校验过，如 `TaobaoSearchList`。 */
  schemaName: z.string().min(1).max(80),
  data: z.unknown(),
  recordCount: z.number().int().min(0),
  provenance: pageProvenanceSchema,
  durationMs: z.number().int().min(0),
  fromCache: z.boolean(),
});

export const collectFailureSchema = z.object({
  ok: z.literal(false),
  requestId: requestIdSchema,
  shopId: shopIdSchema,
  reason: reasonCodeSchema,
  /** 补充说明（如脚本错误摘要），最多 300 字。 */
  message: z.string().max(300).default(""),
  /** 校验失败时的字段问题，最多 50 条。 */
  issues: z.array(validationIssueSchema).max(50).default([]),
  durationMs: z.number().int().min(0),
});

export const collectResultSchema = z.discriminatedUnion("ok", [
  collectSuccessSchema,
  collectFailureSchema,
]);
export type CollectResult = z.infer<typeof collectResultSchema>;
export type CollectSuccess = z.infer<typeof collectSuccessSchema>;
export type CollectFailure = z.infer<typeof collectFailureSchema>;
