// EcomPilot M2-2：异常检测（和前一天、上周同日比，超阈值标黄/标红，缺数据标出，样本太小不判断）与 AI 工具 ecom_anomalies。
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  detectAnomaly,
  ECOM_DATASET_SCHEMAS,
  type EcomToolPorts,
  ecomTools,
  metricById,
  runEcomTool,
  sortFindings,
} from "@ecom/core";
import { createImportService } from "../src/main/ecom-import/index.js";
import { createEcomStore } from "../src/main/ecom-store/index.js";

const visitors = metricById("visitors")!;
const refund = metricById("refundOrderRate")!;
const series = (entries: Record<string, number | null>) => new Map(Object.entries(entries));

describe("异常检测", () => {
  it("比前一天、上周同日变化超阈值：标黄或标红；按指标方向判断好坏", () => {
    const drop = detectAnomaly(
      visitors,
      series({ "2026-12-13": 1000, "2026-12-07": 900, "2026-12-14": 500 }),
      "2026-12-14",
    );
    expect(drop).toMatchObject({
      level: "alert",
      good: false,
      previousDay: { date: "2026-12-13", value: 1000, changePct: -50 },
      lastWeek: { date: "2026-12-07", value: 900, changePct: -44.4 },
    });
    expect(drop.summary).toBe("访客数 500 人，比前一天 -50%，比上周同日 -44.4%（异常下滑）");
    const rise = detectAnomaly(
      visitors,
      series({ "2026-12-13": 1000, "2026-12-14": 1250 }),
      "2026-12-14",
    );
    expect(rise).toMatchObject({ level: "warn", good: true });
    expect(
      detectAnomaly(visitors, series({ "2026-12-13": 1000, "2026-12-14": 1100 }), "2026-12-14")
        .level,
    ).toBe("ok");
    // 退款占比上升是坏事。
    expect(
      detectAnomaly(refund, series({ "2026-12-13": 2, "2026-12-14": 5 }), "2026-12-14"),
    ).toMatchObject({
      level: "alert",
      good: false,
    });
  });

  it("当天没数据标 missing；没有对比数据只报数；样本太小不判断", () => {
    expect(detectAnomaly(visitors, series({ "2026-12-13": 1000 }), "2026-12-14")).toMatchObject({
      level: "missing",
      summary: "访客数：2026-12-14 没有数据",
    });
    expect(detectAnomaly(visitors, series({ "2026-12-14": 1000 }), "2026-12-14")).toMatchObject({
      level: "ok",
      summary: expect.stringContaining("没有可对比"),
    });
    expect(
      detectAnomaly(visitors, series({ "2026-12-13": 10, "2026-12-14": 2 }), "2026-12-14").level,
    ).toBe("low_base");
  });

  it("排序：标红 → 缺数据 → 标黄 → 样本太小 → 正常；同级里不好的在前", () => {
    const f = (level: string, good: boolean | null) => ({ level, good }) as never;
    const sorted = sortFindings([
      f("ok", null),
      f("warn", true),
      f("alert", true),
      f("missing", null),
      f("warn", false),
      f("alert", false),
    ]);
    expect(sorted.map((x: any) => `${x.level}:${x.good}`)).toEqual([
      "alert:false",
      "alert:true",
      "missing:null",
      "warn:false",
      "warn:true",
      "ok:null",
    ]);
  });
});

describe("AI 工具 ecom_anomalies", () => {
  it("默认看昨天；多店分开；没数据的店铺和指标标出；带来源", async () => {
    const db = new DatabaseSync(":memory:");
    let seq = 0;
    const randomId = () => `id${String(++seq).padStart(10, "0")}`;
    const store = createEcomStore(db, { datasets: ECOM_DATASET_SCHEMAS, randomId });
    const shopA = store.createShop({ name: "甲店", platform: "taobao" });
    store.createShop({ name: "乙店", platform: "taobao" });
    const imports = createImportService({
      getStore: () => store,
      randomId,
      now: () => new Date("2026-12-15T02:00:00Z"),
    });
    const csv =
      "统计日期,访客数,支付金额,支付买家数\n2026-12-07,1000,5000,50\n2026-12-13,1000,5200,52\n2026-12-14,500,5100,51\n";
    imports.commit(
      (await imports.preview(shopA.id, "甲店日报.csv", new TextEncoder().encode(csv))).token,
    );
    const ports: EcomToolPorts = {
      now: () => new Date("2026-12-15T02:00:00Z"),
      listShops: () =>
        store
          .listShops()
          .map((shop) => ({ shop, login: store.getLoginState(shop.id), windowOpen: false })),
      summarizeRecords: () => store.summarizeRecords(),
      queryRecords: (q) => store.queryRecords(q),
      dailyTotals: (q) => store.dailyTotals(q),
    };
    const tool = ecomTools(ports).find((t) => t.name === "ecom_anomalies")!;
    const out = (await runEcomTool(tool, ports, {
      metrics: ["visitors", "payAmount", "conversionRate", "orderCount"],
    })) as any;
    expect(out.ok).toBe(true);
    expect(out.result.date).toBe("2026-12-14");
    const [a, b] = out.result.shops;
    expect(a).toMatchObject({
      shop: "甲店",
      hasData: true,
      counts: { alert: 2, warn: 0, missing: 1 },
    });
    expect(a.findings.map((f: any) => [f.metricId, f.level])).toEqual([
      ["visitors", "alert"],
      ["conversionRate", "alert"],
      ["orderCount", "missing"],
      ["payAmount", "ok"],
    ]);
    expect(a.findings[1]).toMatchObject({ good: true, value: 10.2 });
    expect(a.sources[0]).toContain("甲店日报.csv");
    expect(b).toMatchObject({ shop: "乙店", hasData: false, counts: { missing: 4 } });
  });
});
