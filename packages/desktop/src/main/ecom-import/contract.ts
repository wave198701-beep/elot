/**
 * ecom-import 对外契约：表格导入（主进程）。
 *
 * - createImportService({ getStore, randomId })：
 *   - preview(shopId, fileName, bytes)：读 .csv（UTF-8/GBK）或 .xlsx，认出表格种类、逐行校验，返回预览和 token；不写库。
 *     失败抛 ImportError / EcomStoreError，消息是给人看的中文。
 *   - commit(token)：10 分钟内有效、只能用一次；按每批 5000 条写入 ecom-store，每条带文件溯源（文件名、SHA-256、导入器版本）。
 * - readTableFile / readXlsx：只读需要的 XML，不执行公式和宏；解压有总量上限。
 */
export type { ImportService, ImportServiceOptions } from "./service.js";
export type { XlsxSheet } from "./xlsxReader.js";
