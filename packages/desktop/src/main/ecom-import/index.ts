// ecom-import 入口：表格导入（主进程）。解析和校验规则在 ecom-core（analyzeTable）。
export { createImportService, ImportError, readTableFile, TABLE_IMPORTER } from "./service.js";
export type { ImportService, ImportServiceOptions } from "./service.js";
export { readXlsx, XlsxError } from "./xlsxReader.js";
export type { XlsxSheet } from "./xlsxReader.js";
