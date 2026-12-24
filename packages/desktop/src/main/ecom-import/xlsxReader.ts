// 读 .xlsx（Office Open XML）：只解出工作簿、共享字符串和工作表，不执行公式、不读宏和外部链接。
// 解压有总量上限，防压缩炸弹。数字单元格保留为 number（日期是 Excel 序列号，交给 ecom-core 按字段类型转换）。
import type { Cell } from "@ecom/core";
import * as yauzl from "yauzl";

/** 单个条目解压后上限 64 MB，合计上限 160 MB。 */
const ENTRY_LIMIT = 64 * 1024 * 1024;
const TOTAL_LIMIT = 160 * 1024 * 1024;

export interface XlsxSheet {
  name: string;
  rows: Cell[][];
}

export class XlsxError extends Error {}

const WANTED =
  /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/;

async function unzipWanted(bytes: Uint8Array): Promise<Map<string, string>> {
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) => {
    yauzl.fromBuffer(
      Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
      { lazyEntries: true, validateEntrySizes: true },
      (error, value) => (error || !value ? reject(error ?? new Error("zip")) : resolve(value)),
    );
  });
  const files = new Map<string, string>();
  let total = 0;
  try {
    await new Promise<void>((resolve, reject) => {
      zip.on("error", reject);
      zip.on("end", resolve);
      zip.on("entry", (entry: yauzl.Entry) => {
        void (async () => {
          if (!WANTED.test(entry.fileName)) {
            zip.readEntry();
            return;
          }
          if (entry.generalPurposeBitFlag & 1)
            throw new XlsxError("文件加了密码，请先取消密码再导入");
          if (
            entry.uncompressedSize > ENTRY_LIMIT ||
            total + entry.uncompressedSize > TOTAL_LIMIT
          ) {
            throw new XlsxError("表格解压后太大，请拆开导入");
          }
          const stream = await new Promise<NodeJS.ReadableStream>((res, rej) =>
            zip.openReadStream(entry, (error, value) =>
              error || !value ? rej(error) : res(value),
            ),
          );
          const chunks: Buffer[] = [];
          for await (const chunk of stream) {
            const buffer = Buffer.from(chunk as Uint8Array);
            total += buffer.length;
            if (total > TOTAL_LIMIT) throw new XlsxError("表格解压后太大，请拆开导入");
            chunks.push(buffer);
          }
          files.set(entry.fileName, Buffer.concat(chunks).toString("utf8"));
          zip.readEntry();
        })().catch(reject);
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
  return files;
}

function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (_, entity: string) => {
    switch (entity) {
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "amp":
        return "&";
      case "quot":
        return '"';
      case "apos":
        return "'";
      default: {
        const code = entity.startsWith("#x")
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10);
        return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : "";
      }
    }
  });
}

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? decodeXml(m[1] ?? "") : undefined;
}

/** 一段 XML 里所有 <t> 文字（富文本有多段；拼音注音 <rPh> 去掉）。 */
function allText(xml: string): string {
  const cleaned = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let out = "";
  for (const m of cleaned.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += decodeXml(m[1] ?? "");
  return out;
}

function columnIndex(ref: string | undefined): number | null {
  const letters = ref ? /^([A-Z]+)/.exec(ref)?.[1] : undefined;
  if (!letters) return null;
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function parseSheet(xml: string, shared: readonly string[]): Cell[][] {
  const rows: Cell[][] = [];
  const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let nextRow = 0;
  for (const rm of xml.matchAll(rowRe)) {
    const r = Number(attr(rm[1] ?? "", "r"));
    const rowIndex = Number.isInteger(r) && r > 0 ? r - 1 : nextRow;
    nextRow = rowIndex + 1;
    if (rowIndex > 1_000_000) break;
    const row: Cell[] = [];
    let nextCol = 0;
    for (const cm of (rm[2] ?? "").matchAll(cellRe)) {
      const head = cm[1] ?? "";
      const body = cm[2] ?? "";
      const col = columnIndex(attr(head, "r")) ?? nextCol;
      nextCol = col + 1;
      if (col > 16_384) continue;
      const type = attr(head, "t");
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value: Cell = null;
      if (type === "s") value = v !== undefined ? (shared[Number(v)] ?? null) : null;
      else if (type === "inlineStr") value = allText(body);
      else if (type === "str" || type === "b") value = v !== undefined ? decodeXml(v) : null;
      else if (type === "e") value = null;
      else if (v !== undefined) {
        const n = Number(v);
        value = Number.isFinite(n) ? n : decodeXml(v);
      }
      while (row.length < col) row.push(null);
      row[col] = value;
    }
    while (rows.length < rowIndex) rows.push([]);
    rows[rowIndex] = row;
  }
  return rows;
}

/** 按工作簿里的顺序返回所有工作表。 */
export async function readXlsx(bytes: Uint8Array): Promise<XlsxSheet[]> {
  let files: Map<string, string>;
  try {
    files = await unzipWanted(bytes);
  } catch (error) {
    if (error instanceof XlsxError) throw error;
    throw new XlsxError("文件不是有效的 .xlsx 表格");
  }
  const workbook = files.get("xl/workbook.xml");
  if (!workbook) throw new XlsxError("文件不是有效的 .xlsx 表格");
  const rels = new Map<string, string>();
  for (const m of (files.get("xl/_rels/workbook.xml.rels") ?? "").matchAll(
    /<Relationship\b[^>]*>/g,
  )) {
    const id = attr(m[0], "Id");
    const target = attr(m[0], "Target");
    if (id && target) rels.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  }
  const shared: string[] = [];
  for (const m of (files.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    shared.push(allText(m[1] ?? ""));
  }
  const sheets: XlsxSheet[] = [];
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = attr(m[0], "name") ?? `工作表${sheets.length + 1}`;
    const target = rels.get(attr(m[0], "r:id") ?? "");
    const xml = target ? files.get(target) : undefined;
    if (xml) sheets.push({ name, rows: parseSheet(xml, shared) });
  }
  return sheets;
}
