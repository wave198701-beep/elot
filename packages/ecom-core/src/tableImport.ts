// 表格导入（纯逻辑）：字节 → 文字（UTF-8 / GBK）→ CSV 行 → 认表头和表格种类 → 逐行转换校验。
// 坏行跳过并写原因（行号按表格里看到的行号，从 1 开始，含表头）；文件内重复的去重键只保留第一行。
import type { CollectRecord } from "./collectRuntime.js";
import { IMPORT_DATASETS, type ImportDataset, type ImportField } from "./importDatasets.js";

/** 单元格：CSV 里都是文字；Excel 里数字单元格是 number（日期是序列号）。 */
export type Cell = string | number | null;

export const MAX_IMPORT_ROWS = 50_000;
/** 返回给界面的坏行最多几条（总数另给）。 */
export const MAX_REPORTED_BAD_ROWS = 200;
/** 表头最多在前几行里找（生意参谋导出的表前面常有几行标题和说明）。 */
const HEADER_SCAN_ROWS = 15;

// ---------- 解码与 CSV ----------

/** 字节转文字：有 BOM 按 BOM；是合法 UTF-8 按 UTF-8；否则按 GB18030（兼容 GBK，国内后台导出常见）。 */
export function decodeTableText(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(bytes.subarray(3));
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("gb18030").decode(bytes);
  }
}

/** 解析 CSV（RFC 4180：双引号包裹、引号内可换行、"" 表示一个引号）。第一行只有制表符没有逗号时按制表符分隔。 */
export function parseCsv(text: string): string[][] {
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const sep = !firstLine.includes(",") && firstLine.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field.length === 0) quoted = true;
    else if (ch === sep) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// ---------- 认表头 ----------

/** 列头比较前的规整：去空白、去括号里的单位、去 %、英文转小写。 */
export function normalizeHeader(header: string): string {
  return header
    .replace(/[（(][^）)]*[）)]/g, "")
    .replace(/[\s%％:：*]/g, "")
    .toLowerCase();
}

export interface DetectedColumn {
  index: number;
  header: string;
  field: ImportField;
}

export interface TableDetection {
  dataset: ImportDataset;
  /** 表头所在行（从 0 开始的数组下标）。 */
  headerRow: number;
  columns: DetectedColumn[];
  /** 没用上的列头（不会保存）。 */
  ignored: string[];
}

function cellText(cell: Cell | undefined): string {
  if (cell === null || cell === undefined) return "";
  return String(cell).trim();
}

function matchColumns(dataset: ImportDataset, headers: readonly Cell[]): DetectedColumn[] {
  const columns: DetectedColumn[] = [];
  const used = new Set<string>();
  headers.forEach((cell, index) => {
    const name = normalizeHeader(cellText(cell));
    if (!name) return;
    const field = dataset.fields.find(
      (f) => !used.has(f.key) && f.aliases.some((alias) => normalizeHeader(alias) === name),
    );
    if (field) {
      used.add(field.key);
      columns.push({ index, header: cellText(cell), field });
    }
  });
  return columns;
}

/** 在前几行里找表头，判断是哪种表格：必填字段全有、可选字段够数，认出的列最多者胜。认不出返回 null。 */
export function detectTable(
  rows: readonly (readonly Cell[])[],
  datasets: readonly ImportDataset[] = IMPORT_DATASETS,
): TableDetection | null {
  let best: TableDetection | null = null;
  for (let r = 0; r < Math.min(rows.length, HEADER_SCAN_ROWS); r++) {
    const headers = rows[r] ?? [];
    for (const dataset of datasets) {
      const columns = matchColumns(dataset, headers);
      const keys = new Set(columns.map((c) => c.field.key));
      const requiredOk = dataset.fields.every((f) => !f.required || keys.has(f.key));
      const optionalCount = columns.filter((c) => !c.field.required).length;
      if (!requiredOk || optionalCount < dataset.minOptional) continue;
      if (!best || columns.length > best.columns.length) {
        const usedIdx = new Set(columns.map((c) => c.index));
        best = {
          dataset,
          headerRow: r,
          columns,
          ignored: headers.map(cellText).filter((h, i) => h && !usedIdx.has(i)),
        };
      }
    }
  }
  return best;
}

// ---------- 取值转换 ----------

type Converted = { ok: true; value: unknown } | { ok: false; message: string } | { ok: "empty" };

const EMPTY_MARKS = new Set(["", "-", "--", "—", "null", "NULL", "N/A", "n/a"]);

/** Excel 日期序列号 → 北京时间的年月日时分秒（序列号本身没有时区，按表格里看到的理解）。 */
function excelSerialParts(serial: number) {
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes(),
    s: d.getUTCSeconds(),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

function validDate(y: number, mo: number, d: number): boolean {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === mo - 1 &&
    dt.getUTCDate() === d &&
    y >= 2000 &&
    y <= 2100
  );
}

/** 文字里的日期时间：2026-12-13、2026/12/13 10:20、20261213、2026年12月13日 等。 */
function parseDateParts(text: string) {
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  const m =
    compact ??
    /^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(
      text,
    );
  if (!m) return null;
  const parts = {
    y: Number(m[1]),
    mo: Number(m[2]),
    d: Number(m[3]),
    h: Number(m[4] ?? 0),
    mi: Number(m[5] ?? 0),
    s: Number(m[6] ?? 0),
  };
  if (!validDate(parts.y, parts.mo, parts.d) || parts.h > 23 || parts.mi > 59 || parts.s > 59)
    return null;
  return parts;
}

/** 去掉导出工具为保留长数字加的包装：="123"、'123、末尾制表符。 */
function unwrapText(text: string): string {
  const formula = /^="(.*)"$/.exec(text);
  if (formula) return formula[1] ?? "";
  return text.replace(/^'/, "").trim();
}

function parseNumber(text: string, allowPercent: boolean): number | null {
  let t = text.replace(/[,，\s¥￥元]/g, "");
  if (allowPercent) t = t.replace(/[%％]$/, "");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

export function convertCell(field: ImportField, cell: Cell): Converted {
  if (cell === null || (typeof cell === "string" && EMPTY_MARKS.has(cell.trim())))
    return { ok: "empty" };
  const label = field.label;
  const shown = String(cell).trim().slice(0, 40);
  switch (field.type) {
    case "text": {
      if (typeof cell === "number" && !Number.isSafeInteger(cell) && Number.isInteger(cell)) {
        return {
          ok: false,
          message: `${label}在表格里被存成了数字，长编号可能已失真；请把这一列设为文本后重新导出`,
        };
      }
      const text = unwrapText(String(cell));
      return text ? { ok: true, value: text } : { ok: "empty" };
    }
    case "money":
    case "count":
    case "percent": {
      let value =
        typeof cell === "number" ? cell : parseNumber(unwrapText(cell), field.type === "percent");
      if (value === null) return { ok: false, message: `${label}「${shown}」不是数字` };
      // Excel 百分比单元格存的是小数（3.25% 存成 0.0325）。
      if (field.type === "percent" && typeof cell === "number")
        value = Math.round(value * 1e8) / 1e6;
      if (field.type === "count" && !Number.isInteger(value)) {
        return { ok: false, message: `${label}「${shown}」应为整数` };
      }
      return { ok: true, value };
    }
    case "date":
    case "datetime": {
      const parts =
        typeof cell === "number"
          ? cell > 0 && cell < 80000
            ? excelSerialParts(cell)
            : null
          : parseDateParts(unwrapText(cell));
      if (!parts || !validDate(parts.y, parts.mo, parts.d)) {
        return { ok: false, message: `${label}「${shown}」不是有效的日期` };
      }
      const date = `${parts.y}-${pad(parts.mo)}-${pad(parts.d)}`;
      if (field.type === "date") return { ok: true, value: date };
      return { ok: true, value: `${date}T${pad(parts.h)}:${pad(parts.mi)}:${pad(parts.s)}+08:00` };
    }
  }
}

// ---------- 逐行 ----------

export interface BadRow {
  /** 表格里的行号（从 1 开始，含表头）。 */
  line: number;
  message: string;
}

export interface TableAnalysis {
  ok: true;
  datasetId: string;
  datasetLabel: string;
  columns: Array<{ header: string; field: string }>;
  ignored: string[];
  records: CollectRecord[];
  totalRows: number;
  badRowCount: number;
  badRows: BadRow[];
}

export type TableAnalysisResult = TableAnalysis | { ok: false; message: string };

/** zod 的字段问题 → 给人看的中文（接在字段名后面）。 */
function describeIssue(
  issue: { code: string; message: string; minimum?: unknown; maximum?: unknown } | undefined,
): string {
  if (!issue) return "格式不对";
  if (issue.code === "too_small" && typeof issue.minimum === "number")
    return `不能小于 ${issue.minimum}`;
  if (issue.code === "too_big" && typeof issue.maximum === "number")
    return `不能大于 ${issue.maximum}`;
  if (issue.code === "too_big") return "太长了";
  // 自定义规则（如「金额最多两位小数」）本身就是中文。
  return /[\u4e00-\u9fff]/.test(issue.message) ? `：${issue.message}` : "格式不对";
}

export function analyzeTable(
  rows: readonly (readonly Cell[])[],
  datasets: readonly ImportDataset[] = IMPORT_DATASETS,
): TableAnalysisResult {
  const detection = detectTable(rows, datasets);
  if (!detection) {
    const names = datasets
      .map(
        (d) =>
          `${d.label}（需要：${d.fields
            .filter((f) => f.required)
            .map((f) => f.label)
            .join("、")}）`,
      )
      .join("；");
    return { ok: false, message: `认不出这是哪种表格。目前支持：${names}` };
  }
  const dataRows = rows.length - detection.headerRow - 1;
  if (dataRows > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      message: `表格有 ${dataRows} 行，超过单次 ${MAX_IMPORT_ROWS} 行的上限，请拆开导入`,
    };
  }

  const { dataset } = detection;
  const records: CollectRecord[] = [];
  const badRows: BadRow[] = [];
  let badRowCount = 0;
  let totalRows = 0;
  const firstLineOfKey = new Map<string, number>();
  const bad = (line: number, message: string) => {
    badRowCount++;
    if (badRows.length < MAX_REPORTED_BAD_ROWS) badRows.push({ line, message });
  };

  for (let r = detection.headerRow + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const line = r + 1;
    if (row.every((cell) => cellText(cell) === "")) continue;
    totalRows++;
    const value: Record<string, unknown> = {};
    const problems: string[] = [];
    for (const column of detection.columns) {
      const converted = convertCell(column.field, row[column.index] ?? null);
      if (converted.ok === true) value[column.field.key] = converted.value;
      else if (converted.ok === false) problems.push(converted.message);
      else if (column.field.required) problems.push(`缺少${column.field.label}`);
    }
    if (problems.length > 0) {
      bad(line, problems.join("；"));
      continue;
    }
    const parsed = dataset.schema.safeParse(value);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = dataset.fields.find((f) => f.key === issue?.path[0]);
      bad(line, `${field?.label ?? "数据"}${describeIssue(issue)}`);
      continue;
    }
    const data = parsed.data as Record<string, unknown>;
    const key = dataset.recordKey(data);
    const seen = firstLineOfKey.get(key);
    if (seen !== undefined) {
      bad(
        line,
        `和第 ${seen} 行重复（${dataset.fields.find((f) => f.required)?.label ?? "去重键"}相同），已跳过`,
      );
      continue;
    }
    firstLineOfKey.set(key, line);
    records.push({ recordKey: key, bizDate: dataset.bizDate(data), data });
  }

  return {
    ok: true,
    datasetId: dataset.id,
    datasetLabel: dataset.label,
    columns: detection.columns.map((c) => ({ header: c.header, field: c.field.label })),
    ignored: detection.ignored,
    records,
    totalRows,
    badRowCount,
    badRows,
  };
}
