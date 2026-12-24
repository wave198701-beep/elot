// EcomPilot：3D 办公室显示什么，全部从 EmployeesView 算出来，不另外编数据。
// 先后顺序：进行中 → 等你批 → 要你处理 → 失败 → 在岗 / 你发起才干活 → 没上岗。
import type { EmployeeId, EmployeesView } from "@ecom/core";
import { employeeState } from "../EcomEmployeeCards.js";
import type { OfficeBoard, OfficeStatus } from "./engine/index.js";
import type { OfficeText } from "./officeText.js";

export interface OfficePerson {
  id: EmployeeId;
  name: string;
  status: OfficeStatus;
  /** 等你批的件数。 */
  waiting: number;
  /** 最近一次执行是「完成」：从进行中变过来时才庆祝一下。 */
  finished: boolean;
  /** 在岗任务都在试用期。 */
  trial: boolean;
  /** 状态文字。 */
  text: string;
  /** 正在做的任务名，或失败、要你处理时的一句话原因；没有就是空。 */
  detail: string;
}

export function officePeople(view: EmployeesView, t: OfficeText): OfficePerson[] {
  return view.employees.map((employee) => {
    const state = employeeState(employee, view);
    const taskIds = new Set(employee.tasks.map((task) => task.id));
    const mine = view.runs.filter((run) => taskIds.has(run.taskId));
    const running = mine.find((run) => run.status === "running");
    const enabled = employee.tasks.filter((task) => task.setting.enabled);
    let status: OfficeStatus;
    let detail = "";
    if (running) {
      status = "running";
      detail = employee.tasks.find((task) => task.id === running.taskId)?.title ?? "";
    } else if (state.waiting > 0) status = "waiting";
    else if (state.needsHuman) {
      status = "human";
      detail =
        employee.tasks.find((task) => task.lastRun?.status === "needs_human")?.lastRun?.summary ??
        "";
    } else if (state.last?.status === "failed") {
      status = "failed";
      detail = state.last.summary;
    } else if (employee.tasks.length === 0) status = "request";
    else status = enabled.length > 0 ? "idle" : "off";
    return {
      id: employee.id,
      name: employee.name,
      status,
      waiting: state.waiting,
      finished: state.last?.status === "ok",
      trial: enabled.length > 0 && enabled.every((task) => task.setting.trial),
      text: statusText(status, state.waiting, view.paused, t),
      detail,
    };
  });
}

function statusText(status: OfficeStatus, waiting: number, paused: boolean, t: OfficeText) {
  if (status === "waiting") return t.waiting(waiting);
  if (status === "idle" && paused) return t.paused;
  return t[status];
}

/** 全部等你批的件数，和审批收件箱一致。 */
export function pendingApprovals(view: EmployeesView): number {
  return view.approvals.filter((item) => item.status === "pending").length;
}

/** 墙上大屏：数字只来自值守台的四个总数。 */
export function officeBoard(
  view: EmployeesView,
  people: readonly OfficePerson[],
  t: OfficeText,
): OfficeBoard {
  const { counts } = view;
  return {
    title: t.boardTitle,
    note: view.paused ? t.paused : t.boardNote,
    counts: [
      { label: t.doneToday, value: counts.doneToday, color: "#2E8B57" },
      { label: t.needsHuman, value: counts.needsHuman, color: "#C56A00" },
      { label: t.runningCount, value: counts.running, color: "#2673C4" },
      { label: t.failedToday, value: counts.failedToday, color: "#CF3A31" },
    ],
    people: people.map((p) => ({ name: p.name, text: p.text, color: STATUS_COLOR[p.status] })),
  };
}

/** 画在白底大屏上的状态色。 */
export const STATUS_COLOR: Record<OfficeStatus, string> = {
  running: "#2673C4",
  waiting: "#C56A00",
  human: "#C56A00",
  failed: "#CF3A31",
  idle: "#2E8B57",
  request: "#2E8B57",
  off: "#7C8890",
};

export interface TagBox {
  id: string;
  /** 名牌底边中点。 */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 名牌互相挡住时，把后面的往上挪；左右、上边不出画面。 */
export function placeTags(tags: readonly TagBox[], width: number): Map<string, [number, number]> {
  const done: TagBox[] = [];
  const out = new Map<string, [number, number]>();
  for (const tag of [...tags].sort((a, b) => b.y - a.y)) {
    const x = Math.max(tag.w / 2 + 4, Math.min(width - tag.w / 2 - 4, tag.x));
    let y = Math.max(tag.h + 4, tag.y);
    for (let i = 0; i <= done.length; i++) {
      const hit = done.find(
        (q) =>
          Math.abs(q.x - x) < (q.w + tag.w) / 2 + 3 && y > q.y - q.h - 2 && y - tag.h < q.y + 2,
      );
      if (!hit) break;
      y = hit.y - hit.h - 3;
    }
    done.push({ ...tag, x, y });
    out.set(tag.id, [Math.round(x), Math.round(y)]);
  }
  return out;
}
