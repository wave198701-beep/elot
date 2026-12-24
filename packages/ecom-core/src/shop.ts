// 店铺：每个店铺一个独立登录分区，可按店设代理。店铺 ID 贯穿之后所有数据。
import { z } from "zod";
import { isoTimeSchema, shopIdSchema, type ShopId } from "./ids.js";
import { platformSchema } from "./platform.js";

/** 代理只接受 http / https / socks5 地址，形如 `http://127.0.0.1:7890`；不带用户名密码（凭据不进数据库）。 */
export const shopProxySchema = z
  .string()
  .trim()
  .regex(
    /^(https?|socks5):\/\/[A-Za-z0-9.-]+:\d{1,5}$/,
    "代理地址格式应为 http://主机:端口 或 socks5://主机:端口",
  );

export const shopNameSchema = z
  .string()
  .trim()
  .min(1, "店铺名称不能为空")
  .max(40, "店铺名称最多 40 个字");

export const shopSchema = z.object({
  id: shopIdSchema,
  name: shopNameSchema,
  platform: platformSchema,
  note: z.string().max(200).default(""),
  proxy: shopProxySchema.nullable().default(null),
  createdAt: isoTimeSchema,
  updatedAt: isoTimeSchema,
});
export type Shop = z.infer<typeof shopSchema>;

export const createShopInputSchema = z.object({
  name: shopNameSchema,
  platform: platformSchema,
  note: z.string().max(200).optional(),
  proxy: shopProxySchema.nullable().optional(),
});
export type CreateShopInput = z.infer<typeof createShopInputSchema>;

export const updateShopInputSchema = createShopInputSchema.partial().extend({ id: shopIdSchema });
export type UpdateShopInput = z.infer<typeof updateShopInputSchema>;

/**
 * 店铺的浏览器分区名。`persist:` 让登录状态跨重启保留；每店一个分区，cookie 和缓存互不相通（不串号）。
 * 这是会话隔离，不是指纹伪装。
 */
export function shopPartitionKey(shopId: ShopId): string {
  return `persist:ecom-shop-${shopIdSchema.parse(shopId)}`;
}

export const LOGIN_STATUSES = [
  "never_opened",
  "logged_in",
  "logged_out",
  "expired",
  "unknown",
] as const;
export const loginStatusSchema = z.enum(LOGIN_STATUSES);
export type LoginStatus = z.infer<typeof loginStatusSchema>;

export const LOGIN_STATUS_LABELS: Record<LoginStatus, string> = {
  never_opened: "未打开过",
  logged_in: "已登录",
  logged_out: "未登录",
  expired: "登录已过期",
  unknown: "未知",
};

export const shopLoginStateSchema = z.object({
  shopId: shopIdSchema,
  status: loginStatusSchema,
  /** 最近一次检测的时间；从没检测过为 null。 */
  checkedAt: isoTimeSchema.nullable(),
  /** 最近一次确认已登录的时间。 */
  lastLoginAt: isoTimeSchema.nullable(),
  /** 检测依据，如"跳转到了登录页"，给人看。 */
  detail: z.string().max(200).default(""),
});
export type ShopLoginState = z.infer<typeof shopLoginStateSchema>;
