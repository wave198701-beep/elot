/**
 * ecom-core 标准调用示例：采集脚本跑完后，先校验再决定入库还是返回原因码。
 */
import { z } from "zod";
import { countSchema, moneyYuanSchema, textSchema, validateCollected } from "./index.js";
import type { CollectedValidation } from "./contract.js";

const searchListSchema = z.object({
  items: z.array(z.object({ title: textSchema, price: moneyYuanSchema, sales: countSchema })),
});

export function exampleEcomCore(
  raw: unknown,
): CollectedValidation<z.infer<typeof searchListSchema>> {
  const result = validateCollected(searchListSchema, raw);
  // 失败时只把原因码和字段问题交给调用方显示，绝不入库、绝不用空数组冒充成功。
  return result;
}
