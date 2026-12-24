// M5-1 数字员工的任务引擎：每分钟看一次哪些任务到点；任务排队一个一个做（同一时间只操作一个店铺窗口）；
// 每次执行都写执行记录（每一步做了什么、结果如何）；做完自动启动「完成后」的下一个任务。
import { randomUUID } from "node:crypto";
import {
  clipDetail,
  countRuns,
  dueEmployeeTasks,
  EMPLOYEE_TASKS,
  EMPLOYEES,
  type EmployeeRun,
  type EmployeeRunStatus,
  type EmployeeRunStep,
  type EmployeesView,
  type EmployeeTaskId,
  describeTrigger,
  employeeTask,
  followUpTasks,
  type WorkKind,
} from "@ecom/core";
import type { EmployeeStore } from "./employeeStore.js";

/** 任务里某一步失败：带给人看的原因。 */
export class StepError extends Error {}

export interface TaskContext {
  /** 试用期：只在值守台看结果，不推送到群。 */
  trial: boolean;
  now(): Date;
  /** 执行一步并记下来；work 返回的文字是这一步的说明。出错时记下原因并中止任务。 */
  step(label: string, kind: WorkKind, work: () => Promise<string | void>): Promise<void>;
  /** 记一步但不中止任务（比如某个店铺采集失败，其他店继续）。 */
  note(label: string, kind: WorkKind, ok: boolean, note?: string): void;
}

export interface TaskOutcome {
  status: Exclude<EmployeeRunStatus, "running">;
  summary: string;
  detail?: string;
  /** 是否接着启动「完成后」的任务；不填时只有完成（ok）才接着做。 */
  continue?: boolean;
}

export type TaskImpl = (ctx: TaskContext) => Promise<TaskOutcome>;

export function createEmployeeEngine(options: {
  store: EmployeeStore;
  tasks: Record<EmployeeTaskId, TaskImpl>;
  now(): Date;
  thinker(): Promise<EmployeesView["thinker"]>;
  /** 小模型通道现在用哪家（M5-2）；不传 = 只用规则。 */
  classifier?(): Promise<EmployeesView["classifier"]>;
  /** 审批收件箱（M5-3）；不传 = 空。 */
  approvals?(): Promise<EmployeesView["approvals"]>;
  onChanged?(): void;
  logger: { warn(message: string, error?: unknown): void; info?(message: string): void };
}) {
  const queue: Array<{ taskId: EmployeeTaskId; trigger: EmployeeRun["trigger"] }> = [];
  let draining: Promise<void> | null = null;
  let current: EmployeeTaskId | null = null;

  async function execute(taskId: EmployeeTaskId, trigger: EmployeeRun["trigger"]): Promise<void> {
    const def = employeeTask(taskId);
    const { settings } = await options.store.state();
    const startedAt = options.now().toISOString();
    if (trigger !== "manual") await options.store.setLastRun(taskId, startedAt);
    const run: EmployeeRun = {
      id: randomUUID(),
      taskId,
      employee: def.employee,
      trigger,
      trial: settings.tasks[taskId].trial,
      startedAt,
      status: "running",
      summary: "进行中",
      steps: [],
    };
    await options.store.saveRun(run);
    options.onChanged?.();
    const steps: EmployeeRunStep[] = run.steps;
    const ctx: TaskContext = {
      trial: run.trial,
      now: options.now,
      async step(label, kind, work) {
        try {
          const note = await work();
          steps.push({ label, kind, ok: true, ...(note ? { note } : {}) });
        } catch (error) {
          const note = error instanceof StepError ? error.message : "出错了，详情见日志";
          if (!(error instanceof StepError))
            options.logger.warn(`[ecom-employees] ${taskId} ${label}`, error);
          steps.push({ label, kind, ok: false, note });
          throw new StepError(`${label}：${note}`);
        }
      },
      note(label, kind, ok, note) {
        steps.push({ label, kind, ok, ...(note ? { note } : {}) });
      },
    };
    let outcome: TaskOutcome;
    try {
      outcome = await options.tasks[taskId](ctx);
    } catch (error) {
      if (!(error instanceof StepError))
        options.logger.warn(`[ecom-employees] ${taskId} failed`, error);
      outcome = {
        status: "failed",
        summary: error instanceof StepError ? error.message : "出错了，详情见日志",
      };
    }
    const done: EmployeeRun = {
      ...run,
      steps,
      status: outcome.status,
      summary: outcome.summary,
      ...(outcome.detail ? { detail: clipDetail(outcome.detail) } : {}),
      finishedAt: options.now().toISOString(),
    };
    await options.store.saveRun(done);
    options.onChanged?.();
    if (outcome.continue ?? done.status === "ok") {
      for (const next of followUpTasks(taskId, (await options.store.state()).settings))
        enqueue(next, "after");
    }
  }

  function enqueue(taskId: EmployeeTaskId, trigger: EmployeeRun["trigger"]): boolean {
    if (current === taskId || queue.some((item) => item.taskId === taskId)) return false;
    queue.push({ taskId, trigger });
    if (!draining) {
      draining = (async () => {
        while (queue.length > 0) {
          const item = queue.shift()!;
          current = item.taskId;
          try {
            await execute(item.taskId, item.trigger);
          } catch (error) {
            options.logger.warn(`[ecom-employees] ${item.taskId} 记录失败`, error);
          } finally {
            current = null;
          }
        }
      })().finally(() => {
        draining = null;
      });
    }
    return true;
  }

  async function tick(): Promise<EmployeeTaskId[]> {
    const { settings, lastRuns } = await options.store.state();
    const due = dueEmployeeTasks({ now: options.now(), settings, lastRuns });
    return due.filter((taskId) => enqueue(taskId, "schedule"));
  }

  async function view(): Promise<EmployeesView> {
    const [{ settings }, runs, thinker, classifier, approvals] = await Promise.all([
      options.store.state(),
      options.store.runs(),
      options.thinker(),
      options.classifier?.() ?? Promise.resolve(null),
      options.approvals?.() ?? Promise.resolve([]),
    ]);
    return {
      paused: settings.paused,
      thinker,
      classifier,
      reviewUrl: settings.reviewUrl,
      publishUrl: settings.publishUrl,
      replyTone: settings.replyTone,
      itemEditUrl: settings.itemEditUrl,
      allowedItems: settings.allowedItems,
      promos: settings.promos,
      approvals,
      employees: EMPLOYEES.map((employee) => ({
        ...employee,
        tasks: EMPLOYEE_TASKS.filter((t) => t.employee === employee.id).map((t) => ({
          ...t,
          triggerText: describeTrigger(t.trigger),
          setting: settings.tasks[t.id],
          lastRun: runs.find((r) => r.taskId === t.id) ?? null,
        })),
      })),
      runs: runs.slice(0, 60),
      counts: countRuns(runs, options.now()),
    };
  }

  return {
    tick,
    view,
    /** 手动执行一次（不管有没有上岗、是否全部暂停）。已经在排队或在做时返回 false。 */
    runNow: (taskId: EmployeeTaskId) => enqueue(taskId, "manual"),
    /** 等队列里的任务做完（测试用）。 */
    idle: async () => {
      while (draining) await draining;
    },
    /** 启动：标记上次没做完的记录，马上检查一次，之后每 intervalMs 检查一次。返回停止函数。 */
    start(intervalMs = 60_000): () => void {
      void options.store
        .markInterrupted(options.now().toISOString())
        .then(() => tick())
        .catch((error: unknown) => options.logger.warn("[ecom-employees] 启动检查失败", error));
      const timer = setInterval(() => {
        void tick().catch((error: unknown) =>
          options.logger.warn("[ecom-employees] 检查失败", error),
        );
      }, intervalMs);
      timer.unref?.();
      return () => clearInterval(timer);
    },
  };
}

export type EmployeeEngine = ReturnType<typeof createEmployeeEngine>;
