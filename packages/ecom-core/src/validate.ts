// 采集结果校验：采集脚本的原始返回值 → 通过 schema 的数据，或原因码 + 字段问题。
// 规则：脚本主动报告的原因码原样透传；缺字段、类型不对 → schema_invalid；只有数值越界 → value_out_of_range。
import type { z } from "zod";
import type { ValidationIssue } from "./collect.js";
import { type ReasonCode, reasonCodeSchema } from "./reasons.js";

export type CollectedValidation<T> =
  | { ok: true; data: T; recordCount: number }
  | { ok: false; reason: ReasonCode; message: string; issues: ValidationIssue[] };

const MAX_ISSUES = 50;
const RANGE_ISSUE_CODES = new Set(["too_small", "too_big"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 条数：数组取长度；对象里有 `items` 数组取其长度；其他单个对象算 1 条。 */
export function countRecords(data: unknown): number {
  if (Array.isArray(data)) return data.length;
  if (isPlainObject(data) && Array.isArray(data.items)) return data.items.length;
  return 1;
}

export function validateCollected<S extends z.ZodType>(
  schema: S,
  raw: unknown,
): CollectedValidation<z.infer<S>> {
  if (!isPlainObject(raw) && !Array.isArray(raw)) {
    return { ok: false, reason: "script_error", message: "采集脚本没有返回对象", issues: [] };
  }
  // 采集脚本用 { reason: "no_items_found" } 这类对象主动报告失败。
  if (isPlainObject(raw) && "reason" in raw) {
    const reported = reasonCodeSchema.safeParse(raw.reason);
    const message = typeof raw.message === "string" ? raw.message.slice(0, 300) : "";
    if (reported.success) return { ok: false, reason: reported.data, message, issues: [] };
    return {
      ok: false,
      reason: "script_error",
      message: `采集脚本报告了未知原因：${String(raw.reason).slice(0, 80)}`,
      issues: [],
    };
  }
  const parsed = schema.safeParse(raw);
  if (parsed.success) {
    return { ok: true, data: parsed.data, recordCount: countRecords(parsed.data) };
  }
  const issues: ValidationIssue[] = parsed.error.issues.slice(0, MAX_ISSUES).map((issue) => ({
    path: issue.path.map(String).join("."),
    message: issue.message.slice(0, 300),
  }));
  const onlyRange = parsed.error.issues.every((issue) => RANGE_ISSUE_CODES.has(issue.code));
  return {
    ok: false,
    reason: onlyRange ? "value_out_of_range" : "schema_invalid",
    message: `${parsed.error.issues.length} 处字段不符合要求`,
    issues,
  };
}
