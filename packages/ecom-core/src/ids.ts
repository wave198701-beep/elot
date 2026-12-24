// 各类 ID 的格式。ID 由调用方生成（桌面端用 crypto.randomUUID），这里只规定格式，保证能安全地拼进分区名和文件名。
import { z } from "zod";

const idPattern = (prefix: string) => new RegExp(`^${prefix}_[a-z0-9]{8,40}$`);

/** 把随机串规整成 `<前缀>_<小写字母数字>`，去掉 UUID 里的连字符。 */
export function formatId(prefix: "shop" | "run" | "req" | "imp", random: string): string {
  const body = random
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 40);
  if (body.length < 8) throw new Error(`ID 随机部分太短：${random}`);
  return `${prefix}_${body}`;
}

export const shopIdSchema = z.string().regex(idPattern("shop"), "店铺 ID 格式不对");
export const runIdSchema = z.string().regex(idPattern("run"), "采集记录 ID 格式不对");
export const requestIdSchema = z.string().regex(idPattern("req"), "采集请求 ID 格式不对");
export const importIdSchema = z.string().regex(idPattern("imp"), "导入批次 ID 格式不对");

export type ShopId = z.infer<typeof shopIdSchema>;

/** ISO 8601 时间，带时区（如 2026-12-14T08:00:00.000Z 或 +08:00）。 */
export const isoTimeSchema = z.iso.datetime({ offset: true });
