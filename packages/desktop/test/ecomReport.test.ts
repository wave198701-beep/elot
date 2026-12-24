// EcomPilot M2-4：日报（多店汇总、告警、各店明细、来源）、保存为 JSON/Markdown、AI 工具 ecom_daily_report。
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildDailyReport,
  ECOM_DATASET_SCHEMAS,
  type EcomToolPorts,
  ecomTools,
  METRICS,
  renderReportMarkdown,
  runEcomTool,
} from "@ecom/core";
import { createImportService } from "../src/main/ecom-import/index.js";
import { createReportService } from "../src/main/ecom-shops/reportService.js";
import { createEcomStore } from "../src/main/ecom-store/index.js";

const series = (entries: Record<string, number | null>) => new Map(Object.entries(entries));

describe("日报（纯函数）", () => {
  it("多店汇总只加有数据的店铺，没数据的店铺单独列出；Markdown 有汇总、告警、明细、来源", () => {
    const report = buildDailyReport({
      date: "2026-12-14",
      generatedAt: "2026-12-15T01:00:00.000Z",
      defs: METRICS,
      alerts: [
        {
          key: "k",
          rule: "out_of_stock",
          level: "alert",
          shopId: "a",
          date: "2026-12-14",
          title: "「甲店」商品断货",
          detail: "连衣裙（1）库存为 0",
          sources: [],
        },
      ],
      shops: [
        {
          shopId: "a",
          shopName: "甲店",
          metrics: new Map([
            ["visitors", series({ "2026-12-13": 1000, "2026-12-14": 800 })],
            ["payAmount", series({ "2026-12-13": 5000, "2026-12-14": 6000 })],
          ]),
          sources: ["导入的文件「甲.csv」"],
        },
        {
          shopId: "b",
          shopName: "乙店",
          metrics: new Map([["visitors", series({ "2026-12-14": 200 })]]),
          sources: ["导入的文件「乙.csv」"],
        },
        { shopId: "c", shopName: "丙店", metrics: new Map(), sources: [] },
      ],
    });
    const visitors = report.summary.find((r) => r.metricId === "visitors");
    expect(visitors).toMatchObject({
      value: 1000,
      previousDay: 1000,
      changePct: 0,
      shopsWithData: 2,
    });
    expect(report.summary.find((r) => r.metricId === "payAmount")).toMatchObject({
      value: 6000,
      changePct: 20,
      shopsWithData: 1,
    });
    expect(report.alertCount).toEqual({ alert: 1, warn: 0 });
    expect(report.shopsWithoutData).toEqual(["丙店"]);
    expect(report.shops[0]?.alerts).toHaveLength(1);

    const md = renderReportMarkdown(report);
    expect(md).toContain("# 2026-12-14 店铺日报");
    expect(md).toContain("生成于 2026-12-15 09:00（北京时间）");
    expect(md).toContain("| 访客数 | 1,000 | 1,000 | 0% | 2/3 |");
    expect(md).toContain("🔴 **「甲店」商品断货**：连衣裙（1）库存为 0");
    expect(md).toContain("## 丙店\n\n最近 8 天没有数据");
    expect(md).toContain("- 甲店：导入的文件「甲.csv」");
  });
});

describe("日报服务与 AI 工具", () => {
  let dir: string | null = null;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  async function setup() {
    const db = new DatabaseSync(":memory:");
    let seq = 0;
    const randomId = () => `id${String(++seq).padStart(10, "0")}`;
    const store = createEcomStore(db, { datasets: ECOM_DATASET_SCHEMAS, randomId });
    const shop = store.createShop({ name: "甲店", platform: "taobao" });
    store.createShop({ name: "乙店", platform: "tmall" });
    const now = () => new Date("2026-12-15T02:00:00Z");
    const imports = createImportService({ getStore: () => store, randomId, now });
    const csv = "统计日期,访客数,支付金额\n2026-12-13,1000,5000\n2026-12-14,400,5200\n";
    await imports.commit(
      (await imports.preview(shop.id, "日报.csv", new TextEncoder().encode(csv))).token,
    );
    const ports: EcomToolPorts = {
      now,
      listShops: () =>
        store
          .listShops()
          .map((s) => ({ shop: s, login: store.getLoginState(s.id), windowOpen: false })),
      summarizeRecords: () => store.summarizeRecords(),
      queryRecords: (q) => store.queryRecords(q),
      dailyTotals: (q) => store.dailyTotals(q),
    };
    return { ports };
  }

  it("生成后存成 JSON 和 Markdown，可列出、读取；日期格式不对、没生成过都给中文提示", async () => {
    const { ports } = await setup();
    dir = mkdtempSync(join(tmpdir(), "ecom-report-"));
    const service = createReportService({ dataDir: () => dir!, ports: () => ports });
    const report = await service.generate("2026-12-14");
    expect(report.shopsWithoutData).toEqual(["乙店"]);
    expect(report.alertCount.alert).toBe(1);
    const md = readFileSync(join(dir, "ecom", "reports", "2026-12-14.md"), "utf8");
    expect(md).toContain("访客数异常下滑");
    expect(md).toContain("日报.csv");
    await service.generate("2026-12-13");
    expect((await service.list()).map((i) => i.date)).toEqual(["2026-12-14", "2026-12-13"]);
    const read = await service.read("2026-12-14");
    expect(read.report.date).toBe("2026-12-14");
    expect(read.path).toBe(join(dir, "ecom", "reports", "2026-12-14.md"));
    await expect(service.generate("../x")).rejects.toThrow("日期格式应为 YYYY-MM-DD");
    await expect(service.read("2026-01-01")).rejects.toThrow("没有 2026-01-01 的日报");
  });

  it("ecom_daily_report 默认昨天，返回 Markdown 和写分析的要求", async () => {
    const { ports } = await setup();
    const tool = ecomTools(ports).find((t) => t.name === "ecom_daily_report")!;
    const out = (await runEcomTool(tool, ports, {})) as any;
    expect(out.result).toMatchObject({ ok: true, date: "2026-12-14", shopsWithoutData: ["乙店"] });
    expect(out.result.markdown).toContain("# 2026-12-14 店铺日报");
    expect(out.result.rule).toContain("每个结论都要对应日报里的数字");
  });
});
