// 问题报告（1.0 试用）：用户遇到问题时导出一个压缩包，自己发给我们；软件不上传任何东西。
// 只按白名单取：版本、系统、店铺平台和登录状态、员工执行情况、审批单结果、软件里电商部分的日志。
// 不取：API Key、Cookie、店铺名、评价、订单、商品、审批内容。页面样本默认不带，用户自己勾选才带。
import { createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { IpcMain } from "electron";
import { ZipFile } from "yazl";
import {
  type ApprovalItem,
  ECOM_SHOPS_CHANNELS,
  type EmployeeRun,
  type ShopListItem,
  type ShopsBridgeResult,
} from "@ecom/core";

type Log = (...args: unknown[]) => void;
const DAY = 24 * 60 * 60 * 1000;
const LOG_DAYS = 3;
const SAMPLE_DAYS = 7;
const MAX_LOG_LINES = 2000;
const MAX_SAMPLES = 5;

/** 日志写文件时会把对象转成 JSON，Error 转出来是 {}；先换成能看懂的文字。 */
export function withErrorText<T extends { info: Log; warn: Log }>(
  logger: T,
): { info: Log; warn: Log } {
  const text = (value: unknown): unknown => {
    if (!(value instanceof Error)) return value;
    const where = (value.stack ?? "")
      .split("\n")
      .filter((line) => line.trimStart().startsWith("at "))
      .slice(0, 4)
      .map((line) => line.trim().replace(/\(.*[\\/]([^\\/]+)\)$/, "($1)"));
    return `${value.name}: ${value.message}${where.length > 0 ? ` | ${where.join(" < ")}` : ""}`;
  };
  return {
    info: (...args) => logger.info(...args.map(text)),
    warn: (...args) => logger.warn(...args.map(text)),
  };
}

export interface ProblemReportInput {
  now: Date;
  /** 用户写的「发生了什么」。 */
  note: string;
  /** 版本、系统等，一行一条。 */
  about: readonly string[];
  shops: readonly ShopListItem[];
  /** 模型设置情况，一行一条，不含 Key。 */
  models: readonly string[];
  runs: readonly EmployeeRun[];
  approvals: readonly ApprovalItem[];
  logLines: readonly string[];
  redact(text: string): string;
}

/** 报告正文。店铺名换成「店铺1」，手机号、Key、用户目录换掉。 */
export function buildProblemReport(input: ProblemReportInput): string {
  const alias = new Map(input.shops.map((item, i) => [item.shop.id, `店铺${i + 1}`]));
  // 长的名字先换，免得「云朵」把「云朵家居」换掉一半。
  const names = input.shops
    .flatMap((item) => [
      [item.shop.name, alias.get(item.shop.id)!] as const,
      [item.shop.id, alias.get(item.shop.id)!] as const,
    ])
    .filter(([name]) => name.length > 0)
    .sort((a, b) => b[0].length - a[0].length);
  const clean = (text: string) => {
    let out = text;
    for (const [name, to] of names) out = out.replaceAll(name, to);
    return input
      .redact(out)
      .replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/g, "$1")
      .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, "[手机号]");
  };
  // 说明文字里可能引用评价、商品标题，引号里的内容不带。
  const noQuotes = (text: string) => clean(text).replace(/「[^」]*」|“[^”]*”/g, "「…」");
  const steps = (list: EmployeeRun["steps"] | ApprovalItem["steps"]) =>
    (list ?? []).map(
      (s) =>
        `    ${s.ok ? "✓" : "✗"} ${noQuotes(s.label)}${!s.ok && s.note ? `：${noQuotes(s.note)}` : ""}`,
    );

  const lines = [
    "波动数字电商 问题报告",
    `导出时间：${input.now.toISOString()}`,
    "",
    "== 发生了什么（用户填写）==",
    clean(input.note.trim()) || "（没有填写）",
    "",
    "== 软件和电脑 ==",
    ...input.about.map(clean),
    "",
    "== 模型 ==",
    ...input.models.map(clean),
    "",
    "== 店铺（名字已隐去）==",
    ...(input.shops.length === 0 ? ["还没有添加店铺"] : []),
    ...input.shops.map(
      (item) =>
        `${alias.get(item.shop.id)}：平台 ${item.shop.platform}，登录状态 ${item.login.status}，窗口${item.windowOpen ? "开着" : "没开"}`,
    ),
    "",
    "== 数字员工最近的执行（最多 60 条）==",
    ...input.runs.slice(0, 60).flatMap((run) => [
      `${run.startedAt} ${run.taskId} ${run.trigger}${run.trial ? " 试用期" : ""} → ${run.status}`,
      // 成功的结果里有经营数字，不带；没成功的才带原因。
      ...(run.status === "failed" ? [`    原因：${noQuotes(run.summary)}`] : []),
      ...steps(run.steps),
    ]),
    "",
    "== 审批单（最多 40 张，不含内容）==",
    ...input.approvals
      .slice(0, 40)
      .flatMap((item) => [
        `${item.createdAt} ${item.kind} ${alias.get(item.shopId) ?? "已删除的店铺"} → ${item.status}`,
        ...(item.status === "failed" && item.result ? [`    原因：${noQuotes(item.result)}`] : []),
        ...steps(item.steps),
      ]),
    "",
    `== 日志（最近 ${LOG_DAYS} 天，只含电商部分）==`,
    ...input.logLines.slice(-MAX_LOG_LINES).map(clean),
  ];
  return `${lines.join("\n")}\n`;
}

/** 只留主进程里电商部分自己写的行；对话内容、其他进程的行不要。 */
export function pickEcomLogLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .filter((line) => /^\[[^\]]+\] \[\w+\] \[pid:\d+\] \[main\] \[ecom-/.test(line));
}

async function readRecentLogs(logDir: string, now: Date): Promise<string[]> {
  const names = (await readdir(logDir).catch(() => [] as string[]))
    .filter((name) => /^\d{4}-\d{2}-\d{2}\.log$/.test(name))
    .sort()
    .slice(-LOG_DAYS);
  const out: string[] = [];
  for (const name of names) {
    const path = join(logDir, name);
    const info = await stat(path).catch(() => null);
    if (!info || now.getTime() - info.mtimeMs > LOG_DAYS * DAY) continue;
    out.push(...pickEcomLogLines(await readFile(path, "utf8").catch(() => "")));
  }
  return out;
}

async function recentSamples(dataDir: string, now: Date): Promise<string[]> {
  const root = join(dataDir, "ecom", "samples");
  const found: Array<{ path: string; at: number }> = [];
  for (const shop of await readdir(root).catch(() => [] as string[])) {
    for (const name of await readdir(join(root, shop)).catch(() => [] as string[])) {
      if (!name.endsWith(".html")) continue;
      const path = join(root, shop, name);
      const info = await stat(path).catch(() => null);
      if (info?.isFile() && now.getTime() - info.mtimeMs <= SAMPLE_DAYS * DAY)
        found.push({ path, at: info.mtimeMs });
    }
  }
  return found
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_SAMPLES)
    .map((f) => f.path);
}

async function readList<T>(path: string, key: string): Promise<T[]> {
  try {
    const raw = JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
    return Array.isArray(raw[key]) ? (raw[key] as T[]) : [];
  } catch {
    return [];
  }
}

export interface ProblemReportPorts {
  dataDir(): string;
  logDir(): string;
  outputDir(): string;
  about(): readonly string[];
  models(): readonly string[];
  shops(): Promise<readonly ShopListItem[]>;
  redact(text: string): string;
  now(): Date;
}

/** 写出压缩包，返回完整路径。 */
export async function exportProblemReport(
  ports: ProblemReportPorts,
  input: { note: string; withSamples: boolean },
): Promise<string> {
  const now = ports.now();
  const ecom = join(ports.dataDir(), "ecom");
  const text = buildProblemReport({
    now,
    note: input.note,
    about: ports.about(),
    models: ports.models(),
    shops: await ports.shops(),
    runs: await readList<EmployeeRun>(join(ecom, "employee-runs.json"), "runs"),
    approvals: await readList<ApprovalItem>(join(ecom, "approvals.json"), "items"),
    logLines: await readRecentLogs(ports.logDir(), now),
    redact: ports.redact,
  });
  const zip = new ZipFile();
  // 带 BOM，Windows 记事本直接打开不乱码。
  zip.addBuffer(Buffer.from(`\uFEFF${text}`, "utf8"), "问题报告.txt");
  const samples = input.withSamples ? await recentSamples(ports.dataDir(), now) : [];
  for (const [i, path] of samples.entries())
    zip.addBuffer(await readFile(path), `页面样本/${i + 1}.html`);
  zip.end();
  const stamp = new Date(now.getTime() + 8 * 3600 * 1000)
    .toISOString()
    .slice(0, 19)
    .replace(/[-:]/g, "")
    .replace("T", "-");
  await mkdir(ports.outputDir(), { recursive: true });
  const target = join(ports.outputDir(), `波动数字电商-问题报告-${stamp}.zip`);
  await pipeline(zip.outputStream, createWriteStream(target));
  return target;
}

export function registerProblemReportIpc(
  options: ProblemReportPorts & {
    ipcMain: IpcMain;
    logger: { warn: Log };
    show(path: string): void;
  },
): void {
  options.ipcMain.handle(
    ECOM_SHOPS_CHANNELS.problemReport,
    async (_event, note: unknown, withSamples: unknown): Promise<ShopsBridgeResult<string>> => {
      try {
        const path = await exportProblemReport(options, {
          note: typeof note === "string" ? note.slice(0, 2000) : "",
          withSamples: withSamples === true,
        });
        options.show(path);
        return { ok: true, value: path };
      } catch (error) {
        options.logger.warn("[ecom-shops] problem report failed", error);
        return { ok: false, message: "导出失败，请检查「下载」文件夹能不能写入，再试一次" };
      }
    },
  );
}
