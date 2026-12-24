// EcomPilot M3-8：授权（服务器签发、桌面端离线校验）的格式和降级规则。纯函数，服务器和桌面端共用。
//
// 授权码格式：<载荷 base64url>.<Ed25519 签名 base64url>。签名用服务器的私钥，校验用公钥；
// 签名的计算和校验在各自的 adapters 里用 node:crypto 做，这里只管格式、状态和降级。
//
// 降级约定（授权过期后桌面端怎么办）：
// - 有效：全部功能。
// - 宽限期（过期后 7 天内）：全部功能照常，界面提示续费。
// - 已过期（过了宽限期）或授权无效：只读——本机已有的数据、日报、看板照样能看、能导出；
//   不再新采集、不再回传服务器、不再定时生成和推送日报。数据不删、不锁。
import { z } from "zod";
import { isoTimeSchema } from "./ids.js";

export const LICENSE_PLANS = ["trial", "standard", "enterprise"] as const;
export const LICENSE_PLAN_LABELS: Readonly<Record<(typeof LICENSE_PLANS)[number], string>> = {
  trial: "试用版",
  standard: "标准版",
  enterprise: "企业版",
};

export const LICENSE_GRACE_DAYS = 7;

export const licensePayloadSchema = z.object({
  v: z.literal(1),
  licenseId: z.string().min(1).max(64),
  teamId: z.string().min(1).max(64),
  teamName: z.string().min(1).max(60),
  plan: z.enum(LICENSE_PLANS),
  /** 账号数上限（含老板）。 */
  seats: z.number().int().min(1).max(10_000),
  maxShops: z.number().int().min(1).max(100_000),
  maxNodes: z.number().int().min(1).max(10_000),
  issuedAt: isoTimeSchema,
  expiresAt: isoTimeSchema,
  graceDays: z.number().int().min(0).max(60).default(LICENSE_GRACE_DAYS),
});
export type LicensePayload = z.infer<typeof licensePayloadSchema>;

export type LicenseState = "valid" | "grace" | "expired" | "invalid";

export const LICENSE_STATE_LABELS: Readonly<Record<LicenseState, string>> = {
  valid: "授权有效",
  grace: "授权已到期（宽限期内）",
  expired: "授权已过期",
  invalid: "授权无效",
};

export interface LicenseCapabilities {
  /** 看本机数据、日报、看板、导出。任何状态下都可以。 */
  viewData: true;
  /** 新采集（打开店铺窗口采集、导入文件）。 */
  collect: boolean;
  /** 回传团队服务器。 */
  upload: boolean;
  /** 定时生成日报、推送到群。 */
  schedule: boolean;
}

const DAY_MS = 86_400_000;

export function licenseState(payload: LicensePayload | null, now: number): LicenseState {
  if (!payload) return "invalid";
  const expires = Date.parse(payload.expiresAt);
  if (now < expires) return "valid";
  if (now < expires + payload.graceDays * DAY_MS) return "grace";
  return "expired";
}

export function licenseCapabilities(state: LicenseState): LicenseCapabilities {
  const full = state === "valid" || state === "grace";
  return { viewData: true, collect: full, upload: full, schedule: full };
}

/** 还剩几天（有效期内为到期天数，宽限期内为宽限剩余天数，向上取整）；过期为 0。 */
export function licenseDaysLeft(payload: LicensePayload, now: number): number {
  const expires = Date.parse(payload.expiresAt);
  const end = now < expires ? expires : expires + payload.graceDays * DAY_MS;
  return Math.max(0, Math.ceil((end - now) / DAY_MS));
}

function base64UrlToBytes(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  try {
    const binary = atob(base64);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

export interface SplitLicenseToken {
  /** 被签名的原文（载荷段的 UTF-8 字节）。 */
  signedBytes: Uint8Array;
  signature: Uint8Array;
  payload: LicensePayload;
}

/** 拆开授权码并校验载荷格式；签名对不对由调用方用公钥再验。格式不对返回 null。 */
export function splitLicenseToken(token: string): SplitLicenseToken | null {
  if (token.length > 4096) return null;
  const parts = token.trim().split(".");
  if (parts.length !== 2) return null;
  const [payloadPart = "", signaturePart = ""] = parts;
  const payloadBytes = base64UrlToBytes(payloadPart);
  const signature = base64UrlToBytes(signaturePart);
  if (!payloadBytes || !signature || signature.length !== 64) return null;
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return null;
  }
  const parsed = licensePayloadSchema.safeParse(json);
  if (!parsed.success) return null;
  return { signedBytes: new TextEncoder().encode(payloadPart), signature, payload: parsed.data };
}

/** 版本号比较（1.2.3），a < b 返回负数。 */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const pb = b.split(".").map((part) => Number.parseInt(part, 10) || 0);
  for (let index = 0; index < 3; index += 1) {
    const diff = (pa[index] ?? 0) - (pb[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
