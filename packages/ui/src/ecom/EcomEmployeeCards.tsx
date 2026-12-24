// EcomPilot：「数字员工」页的员工卡片网格和详情头部（M5-5）。卡片上有卡通头像、在岗情况、等你批的件数、最近一次干活。
import type { EmployeeId, EmployeesView, ShopActionKind } from "@ecom/core";
import { cn } from "@/components/lib/utils.js";
import { type AvatarStatus, EcomEmployeeAvatar } from "./EcomEmployeeAvatar.js";
import { employeesText } from "./employeesText.js";

type EmployeeEntry = EmployeesView["employees"][number];

/** 审批单是哪位员工的活。 */
const APPROVAL_OWNER: Record<ShopActionKind, EmployeeId> = {
  review_reply: "service",
  listing_draft: "ops",
  price_change: "price",
  image_upload: "design",
};

export interface EmployeeState {
  onDuty: number;
  total: number;
  waiting: number;
  needsHuman: boolean;
  avatar: AvatarStatus;
  last: { status: string; summary: string; at: string } | null;
}

export function employeeState(employee: EmployeeEntry, view: EmployeesView): EmployeeState {
  const onDuty = employee.tasks.filter((task) => task.setting.enabled).length;
  const waiting = view.approvals.filter(
    (item) => item.status === "pending" && APPROVAL_OWNER[item.kind] === employee.id,
  ).length;
  const needsHuman = employee.tasks.some((task) => task.lastRun?.status === "needs_human");
  let last: EmployeeState["last"] = null;
  for (const task of employee.tasks) {
    const run = task.lastRun;
    if (run && (!last || run.startedAt > last.at))
      last = { status: run.status, summary: run.summary, at: run.startedAt };
  }
  const avatar: AvatarStatus =
    waiting > 0 || needsHuman ? "waiting" : onDuty > 0 && !view.paused ? "on" : "off";
  return { onDuty, total: employee.tasks.length, waiting, needsHuman, avatar, last };
}

export function EmployeeGrid({
  view,
  locale,
  selected,
  onSelect,
}: {
  view: EmployeesView;
  locale: string;
  selected: EmployeeId;
  onSelect(id: EmployeeId): void;
}) {
  const t = employeesText(locale);
  return (
    <ul
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
      data-testid="ecom-team-grid"
    >
      {view.employees.map((employee) => {
        const state = employeeState(employee, view);
        const active = employee.id === selected;
        return (
          <li key={employee.id}>
            <button
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(employee.id)}
              data-testid={`ecom-team-card-${employee.id}`}
              className={cn(
                "flex h-full w-full flex-col items-center gap-1.5 rounded-lg border px-2 pt-3 pb-2.5 text-center transition-colors",
                active
                  ? "border-[var(--ecom-accent)] bg-card-selected"
                  : "border-border bg-card hover:bg-hover",
              )}
            >
              <EcomEmployeeAvatar id={employee.id} size={72} status={state.avatar} />
              <span className="text-ui-sm font-semibold text-foreground">{employee.name}</span>
              <span className="text-ui-xs text-muted-foreground">
                {state.total === 0
                  ? t.onRequest
                  : state.onDuty === 0
                    ? t.offDuty
                    : t.onDutyOf(state.onDuty, state.total)}
              </span>
              {state.waiting > 0 || state.needsHuman ? (
                <span className="rounded-md bg-amber-500/15 px-1.5 text-ui-xs text-amber-700 dark:text-amber-400">
                  {state.waiting > 0 ? t.waitingApprovals(state.waiting) : t.needsYou}
                </span>
              ) : null}
              <span className="mt-auto line-clamp-2 w-full border-t border-border pt-1.5 text-ui-xs text-muted-foreground">
                {state.last ? state.last.summary : t.neverWorked}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** 详情区头部：大头像、名字、职责、在岗情况。 */
export function EmployeeHeader({
  employee,
  view,
  locale,
}: {
  employee: EmployeeEntry;
  view: EmployeesView;
  locale: string;
}) {
  const t = employeesText(locale);
  const state = employeeState(employee, view);
  return (
    <div className="flex items-start gap-4">
      <EcomEmployeeAvatar id={employee.id} size={88} status={state.avatar} label={employee.name} />
      <div className="min-w-0 flex-1 pt-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h3 className="text-ui-lg font-semibold text-foreground">{employee.name}</h3>
          <span className="text-ui-xs text-muted-foreground">
            {state.total === 0
              ? t.onRequest
              : state.onDuty === 0
                ? t.offDuty
                : t.onDutyOf(state.onDuty, state.total)}
          </span>
        </div>
        <p className="mt-1 text-ui-sm text-muted-foreground">{employee.duty}</p>
      </div>
    </div>
  );
}

/** 团队概况里的一排小头像。 */
export function TeamFaces({ view }: { view: EmployeesView }) {
  return (
    <div className="flex -space-x-2" aria-hidden>
      {view.employees.map((employee) => (
        <EcomEmployeeAvatar
          key={employee.id}
          id={employee.id}
          size={32}
          className="rounded-full ring-2 ring-card"
        />
      ))}
    </div>
  );
}
