// 常用字段的合理范围。适配器的数据 schema 用这些拼出来，超出范围的数值返回 value_out_of_range，不入库。
import { z } from "zod";

const MAX_MONEY_YUAN = 1_000_000_000;
const MAX_COUNT = 1_000_000_000;

/** 金额（元），0～10 亿，最多两位小数。 */
export const moneyYuanSchema = z
  .number()
  .finite()
  .min(0)
  .max(MAX_MONEY_YUAN)
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, { message: "金额最多两位小数" });

/** 可以为负的金额（元），如环比变化、退款冲减。 */
export const signedMoneyYuanSchema = z.number().finite().min(-MAX_MONEY_YUAN).max(MAX_MONEY_YUAN);

/** 计数（访客、件数、订单数），非负整数。 */
export const countSchema = z.number().int().min(0).max(MAX_COUNT);

/** 百分比，0～100（如转化率 3.25 表示 3.25%）。 */
export const percentSchema = z.number().finite().min(0).max(100);

/** 可正可负的百分比变化（如环比 -12.5），限制在 ±100000%。 */
export const percentChangeSchema = z.number().finite().min(-100_000).max(100_000);

/** 页面上的文字（标题、店名），去掉首尾空白后非空，最多 500 字。 */
export const textSchema = z.string().trim().min(1).max(500);

/** 日期 YYYY-MM-DD（业务日期，按北京时间理解）。 */
export const bizDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式应为 YYYY-MM-DD");
