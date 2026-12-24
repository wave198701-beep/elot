// 表格导入服务：预览（解析、认表、逐行校验，不写库）→ 确认（分批写入，带文件溯源）。不依赖 Electron，便于测试。
import { createHash } from "node:crypto";
import {
  analyzeTable,
  type Cell,
  type CollectRecord,
  decodeTableText,
  formatId,
  IMPORT_DATASETS,
  type ImportCommitResult,
  type ImportPreview,
  MAX_IMPORT_FILE_BYTES,
  parseCsv,
  shopIdSchema,
  type TableAnalysis,
} from "@ecom/core";
import { EcomStoreError, type EcomStore } from "../ecom-store/index.js";
import { readXlsx, XlsxError } from "./xlsxReader.js";

/** 导入器标识，写进每条数据的溯源。规则有变化时升版本。 */
export const TABLE_IMPORTER = { id: "table-import", version: "1.0.0" } as const;
/** 数据库单次写入上限（ecom-store 每批最多 5000 条）。 */
const WRITE_BATCH = 5000;
/** 预览后多久内可以确认（毫秒）。 */
const PREVIEW_TTL_MS = 10 * 60 * 1000;

export class ImportError extends Error {}

interface PendingImport {
  shopId: string;
  fileName: string;
  sha256: string;
  analysis: TableAnalysis;
  expiresAt: number;
}

export interface ImportServiceOptions {
  getStore(): EcomStore;
  randomId(): string;
  now?: () => Date;
}

/** 表格文件 → 各工作表的行。按内容判断格式，不只看扩展名。 */
export async function readTableFile(
  fileName: string,
  bytes: Uint8Array,
): Promise<Array<{ name: string; rows: Cell[][] }>> {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  if (isOle || /\.xls$/i.test(fileName)) {
    throw new ImportError("暂不支持旧版 .xls，请在 Excel 里另存为 .xlsx 或 .csv 再导入");
  }
  if (isZip) {
    try {
      return await readXlsx(bytes);
    } catch (error) {
      throw new ImportError(
        error instanceof XlsxError ? error.message : "文件不是有效的 .xlsx 表格",
      );
    }
  }
  if (!/\.(csv|txt|tsv)$/i.test(fileName)) {
    throw new ImportError("只支持 .csv 和 .xlsx 表格");
  }
  return [{ name: "", rows: parseCsv(decodeTableText(bytes)) }];
}

export function createImportService(options: ImportServiceOptions) {
  const now = () => (options.now ?? (() => new Date()))();
  const pending = new Map<string, PendingImport>();

  function sweep() {
    const at = now().getTime();
    for (const [token, item] of pending) if (item.expiresAt <= at) pending.delete(token);
  }

  return {
    async preview(shopId: unknown, fileName: unknown, bytes: unknown): Promise<ImportPreview> {
      sweep();
      const id = shopIdSchema.safeParse(shopId);
      if (!id.success || !options.getStore().getShop(id.data)) {
        throw new EcomStoreError("shop_not_found", "找不到这个店铺");
      }
      if (typeof fileName !== "string" || fileName.length === 0 || fileName.length > 260) {
        throw new ImportError("文件名不对");
      }
      if (!(bytes instanceof Uint8Array)) throw new ImportError("没有收到文件内容");
      if (bytes.byteLength === 0) throw new ImportError("文件是空的");
      if (bytes.byteLength > MAX_IMPORT_FILE_BYTES)
        throw new ImportError("文件超过 20 MB，请拆开导入");

      const sheets = await readTableFile(fileName, bytes);
      let firstError = "表格里没有内容";
      for (const sheet of sheets) {
        const analysis = analyzeTable(sheet.rows, IMPORT_DATASETS);
        if (!analysis.ok) {
          if (firstError === "表格里没有内容") firstError = analysis.message;
          continue;
        }
        const token = formatId("imp", options.randomId());
        pending.set(token, {
          shopId: id.data,
          fileName,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          analysis,
          expiresAt: now().getTime() + PREVIEW_TTL_MS,
        });
        return {
          token,
          fileName,
          sheetName: sheet.name,
          datasetLabel: analysis.datasetLabel,
          columns: analysis.columns,
          ignored: analysis.ignored,
          totalRows: analysis.totalRows,
          goodRows: analysis.records.length,
          badRowCount: analysis.badRowCount,
          badRows: analysis.badRows,
        };
      }
      throw new ImportError(firstError);
    },

    commit(token: unknown): ImportCommitResult {
      sweep();
      const item = typeof token === "string" ? pending.get(token) : undefined;
      if (!item) throw new ImportError("预览已过期，请重新选择文件");
      pending.delete(token as string);
      const { analysis } = item;
      if (analysis.records.length === 0) throw new ImportError("没有可以导入的行");
      const store = options.getStore();
      const provenance = {
        kind: "file" as const,
        shopId: item.shopId,
        importId: token as string,
        fileName: item.fileName.slice(-260),
        fileSha256: item.sha256,
        importerId: TABLE_IMPORTER.id,
        importerVersion: TABLE_IMPORTER.version,
        importedAt: now().toISOString(),
      };
      const total = { inserted: 0, updated: 0, unchanged: 0 };
      for (let i = 0; i < analysis.records.length; i += WRITE_BATCH) {
        const batch: CollectRecord[] = analysis.records.slice(i, i + WRITE_BATCH);
        const written = store.writeRecords(item.shopId, analysis.datasetId, batch, provenance);
        if (!written.ok) {
          // 预览时已逐行校验过，走到这里说明规则不一致；已写入的批次保留，如实报告。
          throw new ImportError(
            `第 ${i + 1} 条起写入失败：${written.message}（之前已写入 ${total.inserted + total.updated + total.unchanged} 条）`,
          );
        }
        total.inserted += written.inserted;
        total.updated += written.updated;
        total.unchanged += written.unchanged;
      }
      return { datasetLabel: analysis.datasetLabel, ...total, skipped: analysis.badRowCount };
    },
  };
}

export type ImportService = ReturnType<typeof createImportService>;
