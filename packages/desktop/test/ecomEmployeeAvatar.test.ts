// M5-5：数字员工卡通头像和员工卡片状态（等你批的件数、在岗情况、头像状态点）。
import { writeFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EMPLOYEES, type EmployeeId, type EmployeesView } from "@ecom/core";
import { EcomEmployeeAvatar } from "@/ecom/EcomEmployeeAvatar.js";
import { employeeState } from "@/ecom/EcomEmployeeCards.js";

const ids = EMPLOYEES.map((e) => e.id);

function view(patch: Partial<EmployeesView> = {}): EmployeesView {
  return {
    paused: false,
    thinker: null,
    classifier: null,
    reviewUrl: "",
    publishUrl: "",
    replyTone: "",
    itemEditUrl: "",
    allowedItems: [],
    promos: [],
    approvals: [],
    employees: [],
    runs: [],
    counts: { doneToday: 0, needsHuman: 0, running: 0, failedToday: 0 },
    ...patch,
  } as EmployeesView;
}

function task(id: string, enabled: boolean, lastRun: unknown = null) {
  return { id, setting: { enabled, trial: true }, lastRun } as never;
}

describe("数字员工卡通头像", () => {
  it("8 位员工各画一个，互不相同，带名字和状态点", () => {
    const marks = ids.map((id) =>
      renderToStaticMarkup(createElement(EcomEmployeeAvatar, { id, label: id, status: "on" })),
    );
    for (const mark of marks) {
      expect(mark).toContain("<svg");
      expect(mark).toContain('data-status="on"');
    }
    expect(new Set(marks).size).toBe(ids.length);
    if (process.env.ECOM_AVATAR_DUMP)
      writeFileSync(
        process.env.ECOM_AVATAR_DUMP,
        `<!doctype html><meta charset="utf-8"><body style="display:flex;gap:16px;flex-wrap:wrap;padding:24px;font-family:sans-serif">${ids
          .map(
            (id) =>
              `<figure style="text-align:center">${renderToStaticMarkup(
                createElement(EcomEmployeeAvatar, { id: id as EmployeeId, size: 120 }),
              )}<figcaption>${id}</figcaption></figure>`,
          )
          .join("")}</body>`,
      );
  });

  it("不传名字时对读屏隐藏；不传状态时没有状态点", () => {
    const mark = renderToStaticMarkup(createElement(EcomEmployeeAvatar, { id: "manager" }));
    expect(mark).toContain('aria-hidden="true"');
    expect(mark).not.toContain("data-status");
  });
});

describe("员工卡片状态", () => {
  it("等你批的单子按动作归到对应员工，头像变黄", () => {
    const price = {
      ...EMPLOYEES.find((e) => e.id === "price")!,
      tasks: [task("price.calendar", true)],
    };
    const v = view({
      approvals: [
        { kind: "price_change", status: "pending" },
        { kind: "price_change", status: "done" },
        { kind: "review_reply", status: "pending" },
      ] as never,
    });
    const state = employeeState(price, v);
    expect(state.waiting).toBe(1);
    expect(state.avatar).toBe("waiting");
    expect(state.onDuty).toBe(1);
  });

  it("没上岗是灰，上岗是绿，全部暂停时也是灰", () => {
    const off = { ...EMPLOYEES[0]!, tasks: [task("manager.brief", false)] };
    const on = { ...EMPLOYEES[0]!, tasks: [task("manager.brief", true)] };
    expect(employeeState(off, view()).avatar).toBe("off");
    expect(employeeState(on, view()).avatar).toBe("on");
    expect(employeeState(on, view({ paused: true })).avatar).toBe("off");
  });

  it("最近一次干活取各任务里最新的，要你处理时头像变黄", () => {
    const e = {
      ...EMPLOYEES[1]!,
      tasks: [
        task("a", true, { status: "ok", summary: "旧", startedAt: "2026-12-18T01:00:00.000Z" }),
        task("b", true, {
          status: "needs_human",
          summary: "新",
          startedAt: "2026-12-19T01:00:00.000Z",
        }),
      ],
    };
    const state = employeeState(e, view());
    expect(state.last?.summary).toBe("新");
    expect(state.needsHuman).toBe(true);
    expect(state.avatar).toBe("waiting");
  });
});
