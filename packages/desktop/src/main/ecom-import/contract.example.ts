/**
 * ecom-import 标准调用示例：预览后确认导入。
 */
import { randomUUID } from "node:crypto";
import type { EcomStore } from "../ecom-store/index.js";
import { createImportService } from "./index.js";

export async function exampleEcomImport(
  store: EcomStore,
  shopId: string,
  fileName: string,
  bytes: Uint8Array,
) {
  const service = createImportService({ getStore: () => store, randomId: randomUUID });
  const preview = await service.preview(shopId, fileName, bytes);
  return service.commit(preview.token);
}
