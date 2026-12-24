// EcomPilot M5-1：数字员工的任务引擎、执行记录、7 个只读任务（店铺窗口、推送、Claude 都用假的）。
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Alert, CompetitorSummary, DailyReport, Shop, ShopLoginState } from "@ecom/core";
import { createEmployeeEngine } from "../src/main/ecom-shops/employeeEngine.js";
import { claudeThinkArgs } from "../src/main/ecom-shops/employeeIpc.js";
import { createEmployeeStore } from "../src/main/ecom-shops/employeeStore.js";
import {
  COMPETITOR_PATROL_GAP_MS,
  createEmployeeTasks,
  type EmployeeTaskDeps,
  sycmHomeUrl,
  taobaoItemUrl,
} from "../src/main/ecom-shops/employeeTasks.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

// 北京时间 2026-12-18 07:01。
const NOW = new Date("2026-12-17T23:01:00.000Z");

const shop = (id: string, name: string, platform: Shop["platform"] = "taobao") =>
  ({ id, name, platform }) as Shop;
const login = (status: ShopLoginState["status"]) => ({ status }) as ShopLoginState;

const report = {
  version: 1,
  date: "2026-12-17",
  generatedAt: "2026-12-17T23:01:00.000Z",
  shopCount: 2,
  alertCount: { alert: 1, warn: 0 },
  summary: [
    {
      label: "支付金额",
      value: 1000,
      previousDay: 1250,
      unit: "元",
      changePct: -20,
      shopsWithData: 1,
    },
  ],
  shops: [
    {
      shopName: "甲店",
      hasData: true,
      findings: [],
      sources: [],
      alerts: [
        { key: "a1", level: "alert", title: "访客下滑", detail: "-70%", rule: "metric_drop" },
      ],
    },
  ],
  shopsWithoutData: [],
} as unknown as DailyReport;

function setup(overrides: Partial<EmployeeTaskDeps> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "ecom-employees-"));
  dirs.push(dir);
  const store = createEmployeeStore({ dataDir: () => dir });
  const pushed: Array<{ title: string; text: string }> = [];
  const collected: string[] = [];
  const slept: number[] = [];
  const prompts: string[] = [];
  const deps: EmployeeTaskDeps = {
    now: () => NOW,
    shops: () => [
      { shop: shop("s1", "甲店"), login: login("logged_in") },
      { shop: shop("s2", "乙店", "tmall"), login: login("expired") },
      { shop: shop("s3", "丙店", "douyin"), login: login("logged_in") },
    ],
    collectAt: async (shopId, url) => {
      collected.push(`${shopId} ${url}`);
      return { ok: true, count: 1 };
    },
    generateReport: async () => report,
    alerts: () => [],
    competitors: async () => [],
    watches: async () => [],
    push: async (message) => {
      pushed.push(message);
      return [{ name: "运营群", ok: true, message: "已推送" }];
    },
    think: async (prompt) => {
      prompts.push(prompt);
      return "- 先看访客为什么掉了";
    },
    runsSince: async (iso) => (await store.runs()).filter((r) => r.startedAt >= iso),
    dropPercent: () => 10,
    unseen: (keys) => store.unseen(keys),
    remember: (keys, at) => store.remember(keys, at),
    sleep: async (ms) => {
      slept.push(ms);
    },
    ...overrides,
  };
  const engine = createEmployeeEngine({
    store,
    tasks: createEmployeeTasks(deps),
    now: () => NOW,
    thinker: async () => "claude",
    logger: { warn: () => undefined },
  });
  const enable = (id: Parameters<typeof engine.runNow>[0], trial = true) =>
    store.updateSettings((s) => {
      s.tasks[id] = { enabled: true, trial };
    });
  return { store, engine, pushed, collected, slept, prompts, enable };
}

describe("数据分析师：采集 → 日报", () => {
  it("只采淘宝 / 天猫店，没登录的店要人处理，采到的接着出日报；试用期不推送", async () => {
    const { store, engine, pushed, collected, prompts, enable } = setup();
    await enable("analyst.collect");
    await enable("analyst.report");
    expect(await engine.tick()).toEqual(["analyst.collect"]);
    await engine.idle();
    expect(collected).toEqual([`s1 ${sycmHomeUrl("2026-12-17")}`]);
    const runs = await store.runs();
    const collect = runs.find((r) => r.taskId === "analyst.collect")!;
    expect(collect.status).toBe("needs_human");
    expect(collect.summary).toBe("采集了 1 / 2 家；要重新登录：「乙店」");
    expect(collect.steps.map((s) => s.ok)).toEqual([true, false]);
    const daily = runs.find((r) => r.taskId === "analyst.report")!;
    expect(daily.trigger).toBe("after");
    expect(daily.status).toBe("ok");
    expect(daily.detail).toContain("**AI 诊断**\n- 先看访客为什么掉了");
    expect(daily.summary).toContain("试用期没推送");
    expect(prompts[0]).toContain("只能用下面给的数字");
    expect(pushed).toEqual([]);
    // 定时跑过了，今天不再跑。
    expect(await engine.tick()).toEqual([]);
  });

  it("转正后推送到群，推过的告警巡检不再推", async () => {
    const alert = {
      key: "a1",
      level: "alert",
      title: "访客下滑",
      detail: "-70%",
      rule: "metric_drop",
    } as Alert;
    const { engine, pushed, store } = setup({ alerts: () => [alert] });
    await store.updateSettings((s) => {
      s.tasks["analyst.report"].trial = false;
      s.tasks["analyst.patrol"].trial = false;
    });
    engine.runNow("analyst.report");
    await engine.idle();
    expect(pushed).toHaveLength(1);
    expect(pushed[0]!.text).toContain("**AI 诊断**");
    engine.runNow("analyst.patrol");
    await engine.idle();
    expect(pushed).toHaveLength(1);
    const patrol = (await store.runs()).find((r) => r.taskId === "analyst.patrol")!;
    expect(patrol.summary).toContain("没有新告警");
  });

  it("没有 Claude 时只发规则汇总；没有淘宝店时跳过", async () => {
    const { engine, store } = setup({ think: async () => null, shops: () => [] });
    engine.runNow("analyst.report");
    engine.runNow("analyst.collect");
    await engine.idle();
    const runs = await store.runs();
    const daily = runs.find((r) => r.taskId === "analyst.report")!;
    expect(daily.detail).not.toContain("AI 诊断");
    expect(daily.steps.find((s) => s.kind === "llm")?.note).toContain("没有可用的模型");
    expect(runs.find((r) => r.taskId === "analyst.collect")!.status).toBe("skipped");
  });
});

describe("竞品盯防员", () => {
  it("逐个打开竞品页（中间隔几秒），新降价只推一次", async () => {
    const item = {
      itemId: "111",
      label: "对手保温杯",
      title: "保温杯",
      lastSeen: "2026-12-18",
      priceChangePct: -15,
      latestPrice: 85,
      summary: "现价 85 元，比上次降 15%",
    } as CompetitorSummary;
    const { engine, pushed, collected, slept, store } = setup({
      watches: async () => [
        { shopId: "s1", itemId: "111", label: "对手保温杯", addedAt: "" },
        { shopId: "s1", itemId: "222", label: "", addedAt: "" },
      ],
      competitors: async () => [{ shopId: "s1", shop: "甲店", items: [item] }],
    });
    await store.updateSettings((s) => {
      s.tasks["competitor.patrol"].trial = false;
    });
    engine.runNow("competitor.patrol");
    await engine.idle();
    expect(collected).toEqual([`s1 ${taobaoItemUrl("111")}`, `s1 ${taobaoItemUrl("222")}`]);
    expect(slept).toEqual([COMPETITOR_PATROL_GAP_MS]);
    expect(pushed).toHaveLength(1);
    expect(pushed[0]!.text).toContain("「甲店」关注的 对手保温杯：现价 85 元");
    expect(pushed[0]!.text).toContain("不会改你的店铺");
    engine.runNow("competitor.patrol");
    await engine.idle();
    expect(pushed).toHaveLength(1);
  });

  it("没关注竞品时跳过；全部读不到算失败", async () => {
    const { engine, store } = setup();
    engine.runNow("competitor.patrol");
    await engine.idle();
    expect((await store.runs())[0]!.status).toBe("skipped");
    const failing = setup({
      watches: async () => [{ shopId: "s1", itemId: "111", label: "", addedAt: "" }],
      collectAt: async () => ({ ok: false, needsLogin: false, message: "页面打不开" }),
    });
    failing.engine.runNow("competitor.patrol");
    await failing.engine.idle();
    const r = (await failing.store.runs())[0]!;
    expect(r.status).toBe("failed");
    expect(r.steps[0]!.note).toBe("页面打不开");
  });
});

describe("AI 店长和引擎", () => {
  it("早会简报汇总过去 24 小时；全部暂停时不按定时跑，手动仍可跑；同一任务不重复排队", async () => {
    const { engine, store, enable, pushed } = setup();
    await enable("manager.briefing", false);
    await engine.tick();
    await engine.idle();
    expect((await store.runs()).length).toBe(0); // 07:01 还没到 08:30
    engine.runNow("analyst.collect");
    await engine.idle();
    expect(engine.runNow("manager.briefing")).toBe(true);
    expect(engine.runNow("manager.briefing")).toBe(false);
    await engine.idle();
    expect(pushed[0]!.text).toContain("**要你处理**\n- 采集昨日数据");
    await store.updateSettings((s) => {
      s.paused = true;
      s.tasks["analyst.collect"].enabled = true;
    });
    expect(await engine.tick()).toEqual([]);
    const view = await engine.view();
    expect(view.paused).toBe(true);
    expect(view.counts.needsHuman).toBe(1);
    // M5-2 起多了评价与客服专员、订单与财务专员；M5-3 起店长多了「执行已批准的操作」、客服多了「差评回复草稿」、多了商品运营（2 个任务）。
    // M5-4 起多了价格与活动专员（活动日历、底价巡检）和美工设计（传图由人发起，没有定时任务）。
    expect(view.employees.map((e) => e.tasks.length)).toEqual([3, 3, 2, 4, 2, 2, 2, 0]);
  });

  it("任务出错记为失败；软件关掉时没做完的记录改成失败", async () => {
    const { engine, store } = setup({
      generateReport: async () => {
        throw new Error("磁盘坏了");
      },
    });
    engine.runNow("analyst.report");
    await engine.idle();
    const r = (await store.runs())[0]!;
    expect(r.status).toBe("failed");
    expect(r.summary).toBe("生成 2026-12-17 日报：出错了，详情见日志");
    await store.saveRun({
      ...r,
      id: "x",
      status: "running",
      startedAt: "2026-12-18T00:00:00.000Z",
    });
    await store.markInterrupted("2026-12-18T01:00:00.000Z");
    expect((await store.runs()).find((x) => x.id === "x")!.summary).toBe("软件关闭时这次还没做完");
  });

  it("让 Claude 写字时不给任何工具、不接 MCP", () => {
    const args = claudeThinkArgs("quick");
    expect(args).toEqual(
      expect.arrayContaining(["-p", "--strict-mcp-config", "--no-session-persistence"]),
    );
    expect(args[args.indexOf("--tools") + 1]).toBe("");
    expect(args[args.indexOf("--model") + 1]).toBe("haiku");
  });
});
