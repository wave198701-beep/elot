// EcomPilot M2-5：定时生成日报与补跑、自动化设置文件。
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_ALERT_SETTINGS, dueReportDates } from "@ecom/core";
import { createAutomationConfig } from "../src/main/ecom-shops/automationConfig.js";
import { createReportScheduler } from "../src/main/ecom-shops/scheduler.js";

// 北京时间 2026-12-15 09:30 = UTC 01:30。
const at = (iso: string) => new Date(iso);
const on = { enabled: true, time: "09:00" };

describe("该生成哪些日期", () => {
  it("没打开、时间格式不对都不生成", () => {
    const now = at("2026-12-15T01:30:00Z");
    expect(
      dueReportDates({
        now,
        settings: { enabled: false, time: "09:00" },
        existingDates: new Set(),
      }),
    ).toEqual([]);
    expect(
      dueReportDates({ now, settings: { enabled: true, time: "9:00" }, existingDates: new Set() }),
    ).toEqual([]);
  });

  it("到点后是昨天，没到点是前天；刚打开不往回补", () => {
    const empty = new Set<string>();
    expect(
      dueReportDates({ now: at("2026-12-15T01:30:00Z"), settings: on, existingDates: empty }),
    ).toEqual(["2026-12-14"]);
    expect(
      dueReportDates({ now: at("2026-12-15T00:30:00Z"), settings: on, existingDates: empty }),
    ).toEqual(["2026-12-13"]);
  });

  it("补跑：从上次之后到最新，最多 7 天；已有日报的跳过", () => {
    const now = at("2026-12-15T01:30:00Z");
    expect(
      dueReportDates({
        now,
        settings: on,
        lastRunDate: "2026-12-11",
        existingDates: new Set(["2026-12-13"]),
      }),
    ).toEqual(["2026-12-12", "2026-12-14"]);
    expect(
      dueReportDates({ now, settings: on, lastRunDate: "2026-11-01", existingDates: new Set() }),
    ).toEqual([
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
      "2026-12-14",
    ]);
    expect(
      dueReportDates({ now, settings: on, lastRunDate: "2026-12-14", existingDates: new Set() }),
    ).toEqual([]);
  });
});

describe("自动化设置与定时器", () => {
  let dir: string | null = null;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it("文件坏了用默认值；格式不对拒绝；打开定时时清掉上次记录", async () => {
    dir = mkdtempSync(join(tmpdir(), "ecom-auto-"));
    mkdirSync(join(dir, "ecom"));
    writeFileSync(join(dir, "ecom", "automation.json"), "{坏了");
    const config = createAutomationConfig({ dataDir: () => dir! });
    expect(await config.get()).toEqual({
      schedule: { enabled: false, time: "09:00" },
      alerts: DEFAULT_ALERT_SETTINGS,
    });
    await expect(config.update({ schedule: { time: "25:00" } })).rejects.toThrow("设置格式不对");
    await expect(config.update({ alerts: { lowStock: -1 } })).rejects.toThrow("设置格式不对");
    await config.setLastRunDate("2026-12-01");
    const next = await config.update({
      schedule: { enabled: true, time: "08:30" },
      alerts: { lowStock: 5 },
    });
    expect(next).toEqual({
      schedule: { enabled: true, time: "08:30" },
      alerts: { ...DEFAULT_ALERT_SETTINGS, lowStock: 5 },
    });
    expect(await config.lastRunDate()).toBeUndefined();
    expect(config.alertSettingsSync().lowStock).toBe(5);
    // 重新读文件也一样。
    const again = createAutomationConfig({ dataDir: () => dir! });
    expect((await again.get()).schedule.time).toBe("08:30");
    expect(
      JSON.parse(readFileSync(join(dir, "ecom", "automation.json"), "utf8")).alerts.lowStock,
    ).toBe(5);
  });

  it("定时器补跑错过的日期，按顺序记下进度；生成失败就停，推送失败不影响", async () => {
    let last: string | undefined = "2026-12-11";
    const generated: string[] = [];
    const pushed: string[] = [];
    const warns: string[] = [];
    const scheduler = createReportScheduler({
      now: () => at("2026-12-15T01:30:00Z"),
      schedule: async () => on,
      lastRunDate: async () => last,
      setLastRunDate: async (d) => {
        last = d;
      },
      existingDates: async () => [],
      generate: async (d) => {
        if (d === "2026-12-14" && generated.includes("fail-once") === false) {
          generated.push("fail-once");
          throw new Error("磁盘满");
        }
        generated.push(d);
      },
      afterGenerate: async (d) => {
        pushed.push(d);
        if (d === "2026-12-12") throw new Error("推送失败");
      },
      logger: { warn: (m) => warns.push(m) },
    });
    expect(await scheduler.tick()).toEqual(["2026-12-12", "2026-12-13"]);
    expect(last).toBe("2026-12-13");
    expect(pushed).toEqual(["2026-12-12", "2026-12-13"]);
    expect(warns).toEqual([
      "[ecom-scheduler] 2026-12-12 日报生成后的推送失败",
      "[ecom-scheduler] 生成 2026-12-14 日报失败",
    ]);
    // 下一次检查接着补。
    expect(await scheduler.tick()).toEqual(["2026-12-14"]);
    expect(last).toBe("2026-12-14");
    expect(await scheduler.tick()).toEqual([]);
  });
});
