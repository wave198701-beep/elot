// 日报服务（M2-4）：按日期生成日报，存成 <数据目录>/ecom/reports/<日期>.json 和 .md；列出、读取已存的日报。
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  bizDateSchema,
  computeDailyReport,
  type DailyReport,
  type EcomToolPorts,
  renderReportMarkdown,
  type ReportListItem,
} from "@ecom/core";

export class ReportError extends Error {}

export function createReportService(options: { dataDir(): string; ports(): EcomToolPorts }) {
  const dir = () => join(options.dataDir(), "ecom", "reports");
  const checkDate = (date: unknown): string => {
    if (typeof date !== "string" || !bizDateSchema.safeParse(date).success) {
      throw new ReportError("日期格式应为 YYYY-MM-DD");
    }
    return date;
  };

  return {
    /** 生成并保存某天的日报（同一天再生成会覆盖）。 */
    async generate(date: unknown): Promise<DailyReport> {
      const day = checkDate(date);
      const report = computeDailyReport(options.ports(), day);
      await mkdir(dir(), { recursive: true });
      await writeFile(join(dir(), `${day}.json`), JSON.stringify(report, null, 2), "utf8");
      await writeFile(join(dir(), `${day}.md`), renderReportMarkdown(report), "utf8");
      return report;
    },

    /** 已有日报文件的日期（定时补跑时跳过这些）。 */
    async existingDates(): Promise<string[]> {
      try {
        return (await readdir(dir()))
          .map((name) => /^(\d{4}-\d{2}-\d{2})\.json$/.exec(name)?.[1])
          .filter((d): d is string => d !== undefined);
      } catch {
        return [];
      }
    },

    /** 已保存的日报，新的在前，最多 120 份。 */
    async list(): Promise<ReportListItem[]> {
      let names: string[];
      try {
        names = await readdir(dir());
      } catch {
        return [];
      }
      const dates = names
        .map((name) => /^(\d{4}-\d{2}-\d{2})\.json$/.exec(name)?.[1])
        .filter((d): d is string => d !== undefined)
        .sort()
        .reverse()
        .slice(0, 120);
      const items: ReportListItem[] = [];
      for (const date of dates) {
        try {
          const report = JSON.parse(
            await readFile(join(dir(), `${date}.json`), "utf8"),
          ) as DailyReport;
          items.push({
            date,
            generatedAt: report.generatedAt,
            alertCount: report.alertCount,
            shopCount: report.shopCount,
          });
        } catch {
          // 损坏的文件跳过。
        }
      }
      return items;
    },

    async read(date: unknown): Promise<{ report: DailyReport; markdown: string; path: string }> {
      const day = checkDate(date);
      try {
        const report = JSON.parse(
          await readFile(join(dir(), `${day}.json`), "utf8"),
        ) as DailyReport;
        return { report, markdown: renderReportMarkdown(report), path: join(dir(), `${day}.md`) };
      } catch {
        throw new ReportError(`没有 ${day} 的日报，请先生成`);
      }
    },
  };
}
