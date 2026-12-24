/**
 * ecom-store 标准调用示例：打开数据库、建店、导入一批数据、带溯源查询。
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { countSchema, moneyYuanSchema } from "@ecom/core";
import { createEcomStore, openEcomDatabase } from "./index.js";

export function exampleEcomStore(dataDir: string) {
  const store = createEcomStore(openEcomDatabase(dataDir), {
    datasets: { DailySales: z.object({ orders: countSchema, amount: moneyYuanSchema }) },
    randomId: randomUUID,
  });
  const shop = store.createShop({ name: "示例店铺甲", platform: "taobao" });
  return store.queryRecords({
    dataset: "DailySales",
    shopId: shop.id,
    fromDate: "2026-12-01",
    toDate: "2026-12-07",
  });
}
