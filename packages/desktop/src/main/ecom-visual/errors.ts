// 出图错误：带 ecom-core 统一的错误码；message 是给用户看的中文。
import { VISUAL_ERROR_MESSAGES, type VisualErrorCode } from "@ecom/core";

export class VisualError extends Error {
  constructor(
    readonly code: VisualErrorCode,
    message?: string,
    /** 服务商返回的请求编号（对账用）。 */
    readonly requestId: string | null = null,
  ) {
    super(message ?? VISUAL_ERROR_MESSAGES[code]);
  }
}

/** 团队服务器自己的错误码 → 出图错误码（M4-14）。 */
const RELAY_CODES: Record<string, VisualErrorCode> = {
  insufficient_points: "quota",
  license_required: "quota",
  unauthorized: "bad_key",
  conflict: "no_key",
  forbidden: "bad_key",
  upstream_unavailable: "network",
  payload_too_large: "invalid_input",
  invalid_input: "invalid_input",
};

/**
 * 经团队服务器出图时，服务器自己拒绝的（点数不够、没填 Key、登录过期……）返回 { ok: false, error: { code, message } }，
 * 和服务商的错误格式不同：认出来就原样用服务器给的中文说明。不是这种格式返回 null。
 */
export function relayErrorOf(json: unknown, requestId: string | null = null): VisualError | null {
  if (typeof json !== "object" || json === null) return null;
  const body = json as { ok?: unknown; error?: unknown };
  if (body.ok !== false || typeof body.error !== "object" || body.error === null) return null;
  const error = body.error as { code?: unknown; message?: unknown };
  const code = typeof error.code === "string" ? error.code : "";
  const message =
    typeof error.message === "string" && error.message.length <= 200 ? error.message : undefined;
  return new VisualError(RELAY_CODES[code] ?? "server", message ?? "团队服务器出错了", requestId);
}
