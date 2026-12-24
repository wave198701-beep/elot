// 采集失败的原因码。失败必须返回原因码，禁止编造空数据假装成功。
import { z } from "zod";

export const REASON_CODES = [
  // 请求本身
  "duplicate_request",
  "shop_not_found",
  "shop_busy",
  "cancelled",
  // 页面与适配器
  "auth_required",
  "page_not_matched",
  "page_changed",
  "revision_mismatch",
  "adapter_not_found",
  "resource_not_found",
  // 采集脚本
  "collector_too_large",
  "collector_timeout",
  "script_error",
  "no_items_found",
  // 结果校验
  "schema_invalid",
  "value_out_of_range",
  // 限速与配额
  "rate_limited",
  "quota_exceeded",
] as const;

export const reasonCodeSchema = z.enum(REASON_CODES);
export type ReasonCode = z.infer<typeof reasonCodeSchema>;

export const REASON_LABELS: Record<ReasonCode, string> = {
  duplicate_request: "同一个采集请求已经在进行中",
  shop_not_found: "找不到这个店铺",
  shop_busy: "这个店铺正在采集别的内容，请稍后再试",
  cancelled: "采集已取消",
  auth_required: "需要先登录店铺",
  page_not_matched: "当前页面没有对应的采集规则",
  page_changed: "采集过程中页面跳转了，请重试",
  revision_mismatch: "页面内容已经变化，请重试",
  adapter_not_found: "找不到对应的适配器",
  resource_not_found: "这个页面没有这项采集内容",
  collector_too_large: "采集脚本太大，已拒绝运行",
  collector_timeout: "采集超时",
  script_error: "采集脚本出错，可能是页面改版",
  no_items_found: "页面上没有找到数据（可能是页面改版或确实没有结果）",
  schema_invalid: "采集到的数据缺字段或类型不对，未入库",
  value_out_of_range: "采集到的数值超出合理范围，未入库",
  rate_limited: "请求太频繁，已暂缓",
  quota_exceeded: "今天的采集次数已用完",
};

/** 稍后重试可能成功的原因（页面变化、限速、超时）。登录、改版、配额类问题重试无用。 */
const RETRYABLE: ReadonlySet<ReasonCode> = new Set([
  "shop_busy",
  "page_changed",
  "revision_mismatch",
  "collector_timeout",
  "rate_limited",
]);

export function isRetryableReason(reason: ReasonCode): boolean {
  return RETRYABLE.has(reason);
}
