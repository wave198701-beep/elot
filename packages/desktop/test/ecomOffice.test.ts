// 1.1：3D 办公室。显示的状态全部从 EmployeesView 算出来；人物行为只跟着状态走。
import { EMPLOYEES, type EmployeeId, type EmployeesView } from "@ecom/core";
import { describe, expect, it } from "vitest";
import {
  officeBoard,
  officePeople,
  pendingApprovals,
  placeTags,
} from "@/ecom/office/officeState.js";
import { officeText } from "@/ecom/office/officeText.js";
import { ROLES } from "../../ui/src/ecom/office/engine/roles.js";
import { Sim } from "../../ui/src/ecom/office/engine/sim.js";

const zh = officeText("zh-CN");
const TASK = "analyst.collect";

interface Run {
  status: string;
  summary?: string;
}

function view(patch: {
  enabled?: boolean;
  trial?: boolean;
  last?: Run;
  running?: boolean;
  approvals?: Array<{ kind: string; status: string }>;
  paused?: boolean;
}): EmployeesView {
  const run = patch.last
    ? { taskId: TASK, startedAt: "2026-12-25T01:00:00Z", summary: "", ...patch.last }
    : null;
  const live = { taskId: TASK, startedAt: "2026-12-25T02:00:00Z", summary: "", status: "running" };
  return {
    paused: patch.paused ?? false,
    approvals: patch.approvals ?? [],
    runs: [...(patch.running ? [live] : []), ...(run ? [run] : [])],
    counts: { doneToday: 3, needsHuman: 1, running: 0, failedToday: 2 },
    employees: EMPLOYEES.map((e) => ({
      ...e,
      tasks:
        e.id === "design"
          ? []
          : [
              {
                id: e.id === "analyst" ? TASK : `${e.id}.task`,
                title: "采集昨天数据",
                setting: { enabled: patch.enabled ?? true, trial: patch.trial ?? false },
                lastRun: e.id === "analyst" ? (patch.running ? live : run) : null,
              },
            ],
    })),
  } as unknown as EmployeesView;
}
const person = (v: EmployeesView, id: EmployeeId) => officePeople(v, zh).find((p) => p.id === id);

describe("3D 办公室：状态", () => {
  it("在岗、没上岗、你发起才干活", () => {
    expect(person(view({}), "analyst")).toMatchObject({ status: "idle", text: "在岗", detail: "" });
    expect(person(view({ enabled: false }), "analyst")).toMatchObject({ status: "off" });
    expect(person(view({}), "design")).toMatchObject({ status: "request", text: "你发起才干活" });
  });

  it("只有真的在执行的人显示进行中，带任务名", () => {
    const people = officePeople(view({ running: true }), zh);
    expect(people.filter((p) => p.status === "running").map((p) => p.id)).toEqual(["analyst"]);
    expect(people.find((p) => p.id === "analyst")?.detail).toBe("采集昨天数据");
  });

  it("失败、要你处理带原因，后来成功了就恢复在岗", () => {
    const failed = view({ last: { status: "failed", summary: "页面打不开" } });
    expect(person(failed, "analyst")).toMatchObject({ status: "failed", detail: "页面打不开" });
    const human = view({ last: { status: "needs_human", summary: "登录过期" } });
    expect(person(human, "analyst")).toMatchObject({ status: "human", detail: "登录过期" });
    expect(person(view({ last: { status: "ok" } }), "analyst")).toMatchObject({
      status: "idle",
      finished: true,
    });
  });

  it("审批单算到对应的员工，只数待批的", () => {
    const v = view({
      approvals: [
        { kind: "price_change", status: "pending" },
        { kind: "price_change", status: "done" },
        { kind: "image_upload", status: "pending" },
      ],
    });
    expect(person(v, "price")).toMatchObject({ status: "waiting", text: "等你批 1 件" });
    expect(person(v, "design")).toMatchObject({ status: "waiting", waiting: 1 });
    expect(pendingApprovals(v)).toBe(2);
  });

  it("全部暂停时在岗的人显示已暂停，手动执行的仍是进行中；试用期有标记", () => {
    const v = view({ paused: true, running: true, trial: true });
    expect(person(v, "manager")).toMatchObject({ text: "已全部暂停", trial: true });
    expect(person(v, "analyst")).toMatchObject({ status: "running", text: "进行中" });
  });

  it("大屏的数字就是值守台的四个总数", () => {
    const v = view({});
    const board = officeBoard(v, officePeople(v, zh), zh);
    expect(board.counts.map((c) => c.value)).toEqual([3, 1, 0, 2]);
    expect(board.people).toHaveLength(EMPLOYEES.length);
  });

  it("名牌不重叠、不出左右边", () => {
    const tags = Array.from({ length: 8 }, (_, i) => ({
      id: String(i),
      x: 10 + (i % 2) * 30,
      y: 200 + i,
      w: 100,
      h: 30,
    }));
    const placed = [...placeTags(tags, 600).values()];
    for (const [i, a] of placed.entries()) {
      expect(a[0]).toBeGreaterThanOrEqual(50);
      for (const b of placed.slice(i + 1))
        expect(Math.abs(a[0] - b[0]) >= 100 || Math.abs(a[1] - b[1]) >= 30).toBe(true);
    }
  });
});

describe("3D 办公室：人物行为", () => {
  type Status = "running" | "waiting" | "human" | "failed" | "idle" | "request" | "off";
  const list = (status: Status, waiting = 0) =>
    ROLES.map((r: { id: string }) => ({ id: r.id, status, waiting, finished: false }));
  const run = (sim: Sim, seconds: number) => {
    for (let t = 0; t < seconds; t += 0.5) sim.step(0.5);
  };

  it("8 个人和员工编号一一对应", () => {
    expect(ROLES.map((r: { id: string }) => r.id)).toEqual(EMPLOYEES.map((e) => e.id));
  });

  it("没上岗的不出现；上岗后从门口走进来", () => {
    const sim = new Sim();
    sim.setState(list("off"), false);
    run(sim, 5);
    expect(sim.agents.some((a) => a.visible)).toBe(false);
    sim.setState(list("idle"), false);
    run(sim, 60);
    expect(sim.agents.every((a) => a.visible)).toBe(true);
  });

  it("进行中的人回到工位干活；没有任务时屏幕不亮", () => {
    const sim = new Sim();
    sim.setState(list("idle"), false);
    run(sim, 200);
    expect(sim.agents.every((a) => sim.screenOf(a.id) < 0.5)).toBe(true);
    sim.setState(list("running"), false);
    run(sim, 60);
    for (const a of sim.agents) {
      expect(a.vis).toBe("type");
      expect(Math.hypot(a.x - a.desk.seat.x, a.z - a.desk.seat.z)).toBeLessThan(0.01);
      expect(sim.screenOf(a.id)).toBe(1);
    }
  });

  it("等你批的人站到审批台前，文件份数等于件数", () => {
    const sim = new Sim();
    const people = list("idle").map((p) =>
      p.id === "ops" ? { ...p, status: "waiting" as const, waiting: 2 } : p,
    );
    sim.setState(people, false);
    run(sim, 30);
    expect(sim.byId.get("ops")?.at?.kind).toBe("owner");
    expect(sim.papers()).toEqual(["ops", "ops"]);
  });

  it("全部暂停时谁也不走动，恢复后继续", () => {
    const sim = new Sim();
    sim.setState(list("idle"), false);
    run(sim, 100);
    sim.setState(list("idle"), true);
    const before = sim.agents.map((a) => [a.x, a.z]);
    run(sim, 100);
    expect(sim.agents.map((a) => [a.x, a.z])).toEqual(before);
    sim.setState(list("idle"), false);
    run(sim, 200);
    expect(sim.agents.map((a) => [a.x, a.z])).not.toEqual(before);
  });
});
