// EcomPilot M5-1：数字员工的岗位、触发规则、早会简报（纯逻辑）。
import { describe, expect, it } from "vitest";
import {
  buildBriefing,
  buildWeeklyReview,
  countRuns,
  defaultEmployeeSettings,
  describeTrigger,
  dueEmployeeTasks,
  EMPLOYEE_TASK_IDS,
  EMPLOYEE_TASKS,
  EMPLOYEES,
  type EmployeeRun,
  followUpTasks,
  isTaskDue,
  normalizeEmployeeSettings,
} from "../src/index.js";

// 北京时间 = UTC + 8。2026-12-18 是周五。
const bj = (local: string) => new Date(`${local}+08:00`);

function run(partial: Partial<EmployeeRun> & Pick<EmployeeRun, "taskId" | "status">): EmployeeRun {
  return {
    id: Math.random().toString(36),
    employee: EMPLOYEE_TASKS.find((t) => t.id === partial.taskId)!.employee,
    trigger: "schedule",
    trial: false,
    startedAt: "2026-12-18T00:00:00.000Z",
    summary: "",
    steps: [],
    ...partial,
  };
}

describe("岗位和任务清单", () => {
  it("每个任务都属于一个岗位，id 不重复，完成后触发的上游存在", () => {
    expect(new Set(EMPLOYEE_TASKS.map((t) => t.id)).size).toBe(EMPLOYEE_TASK_IDS.length);
    for (const task of EMPLOYEE_TASKS) {
      expect(EMPLOYEES.some((e) => e.id === task.employee)).toBe(true);
      if (task.trigger.kind === "after") expect(EMPLOYEE_TASK_IDS).toContain(task.trigger.taskId);
      // 第 1、2 步只有只读任务；第 3 步（M5-3）起只有这 3 个任务会动店铺，都要「先问我」。
      if (task.tier === "ask")
        expect(["manager.execute", "service.reply", "ops.titles"]).toContain(task.id);
    }
  });

  it("触发规则的中文说明", () => {
    expect(describeTrigger({ kind: "daily", time: "07:00" })).toBe("每天 07:00");
    expect(describeTrigger({ kind: "weekly", weekday: 1, time: "09:30" })).toBe("每周一 09:30");
    expect(describeTrigger({ kind: "interval", minutes: 120, from: "09:00", to: "22:00" })).toBe(
      "09:00–22:00 每 2 小时",
    );
    expect(describeTrigger({ kind: "after", taskId: "analyst.collect" })).toBe(
      "「采集昨日数据」完成后",
    );
  });

  it("设置默认都不上岗、都在试用期；坏文件补齐", () => {
    const d = defaultEmployeeSettings();
    expect(Object.values(d.tasks).every((s) => !s.enabled && s.trial)).toBe(true);
    const n = normalizeEmployeeSettings({
      paused: true,
      tasks: { "analyst.collect": { enabled: true, trial: false }, bogus: { enabled: true } },
    });
    expect(n.paused).toBe(true);
    expect(n.tasks["analyst.collect"]).toEqual({ enabled: true, trial: false });
    expect(n.tasks["analyst.report"]).toEqual({ enabled: false, trial: true });
    expect(normalizeEmployeeSettings("坏了").tasks["manager.briefing"].enabled).toBe(false);
  });
});

describe("什么时候该跑", () => {
  const daily = { kind: "daily", time: "07:00" } as const;
  it("每天：到点后跑一次；今天跑过不再跑；超过 12 小时不补", () => {
    expect(isTaskDue(daily, bj("2026-12-18T06:59:00"), undefined)).toBe(false);
    expect(isTaskDue(daily, bj("2026-12-18T07:00:00"), undefined)).toBe(true);
    expect(isTaskDue(daily, bj("2026-12-18T09:00:00"), "2026-12-17T23:00:30.000Z")).toBe(false);
    expect(isTaskDue(daily, bj("2026-12-18T09:00:00"), "2026-12-17T08:00:00.000Z")).toBe(true);
    expect(isTaskDue(daily, bj("2026-12-18T19:01:00"), undefined)).toBe(false);
  });

  it("每周：只在那一天到点后", () => {
    const fri = { kind: "weekly", weekday: 5, time: "18:00" } as const;
    expect(isTaskDue(fri, bj("2026-12-18T18:05:00"), undefined)).toBe(true);
    expect(isTaskDue(fri, bj("2026-12-18T17:59:00"), undefined)).toBe(false);
    expect(isTaskDue(fri, bj("2026-12-19T03:00:00"), undefined)).toBe(true);
    expect(isTaskDue(fri, bj("2026-12-19T10:00:00"), undefined)).toBe(false);
    const mon = { kind: "weekly", weekday: 1, time: "09:30" } as const;
    expect(isTaskDue(mon, bj("2026-12-21T09:31:00"), undefined)).toBe(true);
    expect(isTaskDue(mon, bj("2026-12-18T09:31:00"), undefined)).toBe(false);
  });

  it("间隔：只在时间段里，离上次够久才跑", () => {
    const every = { kind: "interval", minutes: 120, from: "09:00", to: "22:00" } as const;
    expect(isTaskDue(every, bj("2026-12-18T08:59:00"), undefined)).toBe(false);
    expect(isTaskDue(every, bj("2026-12-18T22:00:00"), undefined)).toBe(false);
    expect(isTaskDue(every, bj("2026-12-18T09:00:00"), undefined)).toBe(true);
    expect(
      isTaskDue(every, bj("2026-12-18T10:59:00"), bj("2026-12-18T09:00:00").toISOString()),
    ).toBe(false);
    expect(
      isTaskDue(every, bj("2026-12-18T11:00:00"), bj("2026-12-18T09:00:00").toISOString()),
    ).toBe(true);
  });

  it("没上岗、全部暂停不跑；完成后接着跑下一个", () => {
    const settings = defaultEmployeeSettings();
    const now = bj("2026-12-18T07:01:00");
    expect(dueEmployeeTasks({ now, settings, lastRuns: {} })).toEqual([]);
    settings.tasks["analyst.collect"].enabled = true;
    settings.tasks["analyst.report"].enabled = true;
    expect(dueEmployeeTasks({ now, settings, lastRuns: {} })).toEqual(["analyst.collect"]);
    expect(followUpTasks("analyst.collect", settings)).toEqual(["analyst.report"]);
    settings.paused = true;
    expect(dueEmployeeTasks({ now, settings, lastRuns: {} })).toEqual([]);
    expect(followUpTasks("analyst.collect", settings)).toEqual([]);
  });
});

describe("简报和统计", () => {
  const now = bj("2026-12-18T08:30:00");
  const runs = [
    run({
      taskId: "analyst.collect",
      status: "needs_human",
      summary: "要重新登录：「甲店」",
      startedAt: "2026-12-17T23:05:00.000Z",
    }),
    run({
      taskId: "analyst.collect",
      status: "ok",
      summary: "采集了 2 / 2 家",
      startedAt: "2026-12-17T23:00:00.000Z",
    }),
    run({
      taskId: "competitor.patrol",
      status: "failed",
      summary: "3 个竞品都没读到",
      startedAt: "2026-12-17T10:00:00.000Z",
    }),
    run({ taskId: "analyst.report", status: "running", summary: "进行中" }),
  ];

  it("早会简报：各岗位最近一次结果、要你处理、失败", () => {
    const b = buildBriefing(runs, now);
    expect(b.title).toBe("波动数字电商 早会简报 2026-12-18");
    expect(b.needsHuman).toBe(1);
    expect(b.failed).toBe(1);
    expect(b.text).toContain("**数据分析师**：完成 1 次，共 2 次");
    expect(b.text).toContain("**要你处理**\n- 采集昨日数据：要重新登录：「甲店」");
    expect(b.text).toContain("**失败**\n- 竞品巡检：3 个竞品都没读到");
    expect(buildBriefing([], now).text).toContain("没有执行记录");
  });

  it("周绩效表格和值守台计数", () => {
    const review = buildWeeklyReview(runs, now);
    expect(review.text).toContain("| 数据分析师 | 1 | 0 | 1 | 0 |");
    expect(countRuns(runs, now)).toEqual({
      doneToday: 1,
      failedToday: 0,
      needsHuman: 1,
      running: 1,
    });
  });
});
