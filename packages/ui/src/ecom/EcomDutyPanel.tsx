// EcomPilot：「店铺」页里的「值守台」标签（M5-1）。数字员工的岗位、任务开关（上岗 / 试用期）、立即执行、执行记录。
// 每 4 秒刷新一次；所有任务都在主进程按定时运行，这里只看和开关。
// M5-2：小模型通道状态、「评价与客服专员」卡片里的评价页地址。
// M5-3：审批收件箱；客服卡片里的店铺语气、商品运营卡片里的发布页地址。
// M5-4：价格与活动专员卡片（可动商品清单、改价单、活动日历、编辑页地址）、美工设计卡片（传图单）。
// 1.1：团队区可以切换「卡片 / 办公室」，办公室是只看的 3D 画面（office/）。
// M5-5：改成左侧栏「数字员工」页：团队概况 + 卡通头像员工卡片，点卡片看这位员工的设置、任务和最近执行。
import type { EmployeeRun, EmployeeRunStatus, EmployeesView, EmployeeTaskView } from "@ecom/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { Switch } from "@/components/ui/switch.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { DutyOptionField, EcomApprovalInbox } from "./EcomApprovalInbox.js";
import { EmployeeGrid, EmployeeHeader, TeamFaces } from "./EcomEmployeeCards.js";
import { DesignCard, PriceCard } from "./EcomPriceDesign.js";
import { employeesText } from "./employeesText.js";
import { type DutyText, dutyText } from "./dutyText.js";
import { setEcomEmployee, setEcomSection, useEcomEmployee } from "./ecomSection.js";
import { EcomOfficeView } from "./office/EcomOfficeView.js";
import { type DutyView, readDutyView, saveDutyView } from "./office/officePrefs.js";
import { officeText } from "./office/officeText.js";
import { getEcomShopsBridge } from "./shopsBridge.js";

const STATUS_CLASS: Record<EmployeeRunStatus, string> = {
  running: "text-sky-600",
  ok: "text-emerald-600",
  failed: "text-destructive",
  needs_human: "text-amber-600",
  skipped: "text-muted-foreground",
};

function when(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(locale, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function EcomDutyPanel({ onOpenShops }: { onOpenShops(): void }) {
  const { locale } = useZCodeIntl();
  const t = dutyText(locale);
  const te = employeesText(locale);
  const bridge = getEcomShopsBridge();
  const [view, setView] = useState<EmployeesView | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const selected = useEcomEmployee();
  const [mode, setMode] = useState<DutyView>(readDutyView);
  const inbox = useRef<HTMLDivElement>(null);

  const reload = useCallback(async () => {
    if (!bridge) return;
    const result = await bridge.employeesView();
    if (result.ok) setView(result.value);
  }, [bridge]);
  useEffect(() => {
    void reload();
    const timer = setInterval(() => void reload(), 4000);
    return () => clearInterval(timer);
  }, [reload]);

  if (!bridge) return <p className="text-ui-sm text-muted-foreground">{t.unavailable}</p>;
  if (!view) return null;

  const act = async (
    work: () => Promise<{ ok: true; value: EmployeesView } | { ok: false; message: string }>,
    done?: string,
  ) => {
    setPending(true);
    setMessage(null);
    try {
      const result = await work();
      if (result.ok) {
        setView(result.value);
        if (done) setMessage({ ok: true, text: done });
      } else setMessage({ ok: false, text: result.message });
    } finally {
      setPending(false);
    }
  };

  const tasks = view.employees.flatMap((e) => e.tasks);
  const onDuty = tasks.filter((task) => task.setting.enabled).length;
  const human = tasks.filter((task) => task.lastRun?.status === "needs_human");

  const employee = view.employees.find((e) => e.id === selected) ?? view.employees[0];
  const employeeTaskIds = new Set(employee?.tasks.map((task) => task.id) ?? []);
  const employeeRuns = view.runs.filter((run) => employeeTaskIds.has(run.taskId)).slice(0, 10);

  const cards = (
    <EmployeeGrid view={view} locale={locale} selected={selected} onSelect={setEcomEmployee} />
  );

  return (
    <div className="flex flex-col gap-4" data-testid="ecom-duty">
      <section className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <TeamFaces view={view} />
          <div className="min-w-0 flex-1">
            <h3 className="text-ui-lg font-semibold text-foreground">{te.teamTitle}</h3>
            <p className="text-ui-xs text-muted-foreground" data-testid="ecom-duty-state">
              {view.paused ? t.pausedState : te.teamSummary(view.employees.length, onDuty)}
            </p>
          </div>
          <ViewSwitch
            mode={mode}
            locale={locale}
            onChange={(next) => {
              setMode(next);
              saveDutyView(next);
            }}
          />
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => void act(() => bridge.employeesSetPaused(!view.paused))}
            data-testid="ecom-duty-pause"
          >
            {view.paused ? t.resume : t.pauseAll}
          </Button>
        </div>
        {mode === "office" ? (
          <div className="mt-3">
            <EcomOfficeView
              view={view}
              locale={locale}
              selected={selected}
              onSelect={setEcomEmployee}
              onOpenApprovals={() => inbox.current?.scrollIntoView({ block: "start" })}
              fallback={cards}
            />
          </div>
        ) : null}
        <p className="mt-2 text-ui-xs text-muted-foreground">{t.hint}</p>
        <p className="mt-1 text-ui-xs text-muted-foreground" data-testid="ecom-duty-thinker">
          {t.thinker(view.thinker)}{" "}
          <span data-testid="ecom-duty-classifier">{t.classifier(view.classifier)}</span>{" "}
          <button
            type="button"
            className="underline underline-offset-2 hover:text-foreground"
            data-testid="ecom-duty-open-models"
            onClick={() => setEcomSection("models")}
          >
            {t.openModels}
          </button>
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Count label={t.doneToday} value={view.counts.doneToday} />
          <Count label={t.needsHuman} value={view.counts.needsHuman} warn />
          <Count label={t.running} value={view.counts.running} />
          <Count label={t.failedToday} value={view.counts.failedToday} bad />
        </div>
        {message ? (
          <p
            role={message.ok ? "status" : "alert"}
            className={cn(
              "mt-2 text-ui-sm",
              message.ok ? "text-muted-foreground" : "text-destructive",
            )}
            data-testid="ecom-duty-message"
          >
            {message.text}
          </p>
        ) : null}
        {mode === "cards" ? <div className="mt-4">{cards}</div> : null}
      </section>

      <div ref={inbox}>
        <EcomApprovalInbox
          view={view}
          locale={locale}
          pending={pending}
          act={act}
          decide={(decision) => bridge.approvalDecide(decision)}
        />
      </div>

      {human.length > 0 ? (
        <section
          className="rounded-xl border border-amber-500/40 bg-card p-4"
          data-testid="ecom-duty-human"
        >
          <h3 className="text-ui-base font-semibold text-foreground">{t.humanTitle}</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {human.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center gap-2 text-ui-sm">
                <span className="font-medium">{task.title}</span>
                <span className="min-w-0 flex-1 text-muted-foreground">
                  {task.lastRun?.summary}
                </span>
                <Button size="sm" variant="outline" onClick={onOpenShops}>
                  {t.goShops}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {employee ? (
        <section
          className="rounded-xl border border-border bg-card p-4"
          data-testid={`ecom-employee-${employee.id}`}
        >
          <EmployeeHeader employee={employee} view={view} locale={locale} />
          {employee.id === "service" ? (
            <ReviewUrlForm
              value={view.reviewUrl}
              t={t}
              pending={pending}
              onSave={(url) => void act(() => bridge.employeesSetReviewUrl(url), t.reviewUrlSaved)}
            />
          ) : null}
          {employee.id === "service" ? (
            <DutyOptionField
              id="ecom-reply-tone"
              label={t.toneLabel}
              placeholder={t.tonePlaceholder}
              value={view.replyTone}
              multiline
              locale={locale}
              pending={pending}
              onSave={(replyTone) =>
                void act(() => bridge.employeesSetOptions({ replyTone }), t.toneSaved)
              }
            />
          ) : null}
          {employee.id === "ops" ? (
            <DutyOptionField
              id="ecom-publish-url"
              label={t.publishUrlLabel}
              hint={t.publishUrlHint}
              value={view.publishUrl}
              locale={locale}
              pending={pending}
              onSave={(publishUrl) =>
                void act(() => bridge.employeesSetOptions({ publishUrl }), t.publishUrlSaved)
              }
            />
          ) : null}
          {employee.id === "price" ? (
            <>
              <DutyOptionField
                id="ecom-item-edit-url"
                label={t.editUrlLabel}
                hint={t.editUrlHint}
                value={view.itemEditUrl}
                locale={locale}
                pending={pending}
                onSave={(itemEditUrl) =>
                  void act(() => bridge.employeesSetOptions({ itemEditUrl }), t.editUrlSaved)
                }
              />
              <PriceCard view={view} locale={locale} pending={pending} act={act} />
            </>
          ) : null}
          {employee.id === "design" ? (
            <DesignCard view={view} locale={locale} pending={pending} act={act} />
          ) : null}
          {employee.tasks.length > 0 ? (
            <>
              <h4 className="mt-4 text-ui-sm font-semibold text-foreground">{te.tasksTitle}</h4>
              <ul className="mt-1 flex flex-col divide-y divide-border">
                {employee.tasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    t={t}
                    locale={locale}
                    pending={pending}
                    onToggle={(patch) => void act(() => bridge.employeesSetTask(task.id, patch))}
                    onRun={() => void act(() => bridge.employeesRunNow(task.id), t.queued)}
                  />
                ))}
              </ul>
              <h4 className="mt-4 text-ui-sm font-semibold text-foreground">{te.detailRuns}</h4>
              {employeeRuns.length === 0 ? (
                <p className="mt-1 text-ui-sm text-muted-foreground">{te.detailRunsEmpty}</p>
              ) : (
                <ul className="mt-1 flex flex-col gap-1">
                  {employeeRuns.map((run) => (
                    <RunRow key={run.id} run={run} t={t} locale={locale} tasks={tasks} />
                  ))}
                </ul>
              )}
            </>
          ) : null}
        </section>
      ) : null}

      <section className="rounded-xl border border-border bg-card p-4" data-testid="ecom-duty-runs">
        <details>
          <summary className="cursor-pointer text-ui-base font-semibold text-foreground">
            {te.allRuns}
            <span className="ml-2 text-ui-xs font-normal text-muted-foreground">
              {view.runs.length}
            </span>
          </summary>
          {view.runs.length === 0 ? (
            <p className="mt-2 text-ui-sm text-muted-foreground">{t.runsEmpty}</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1">
              {view.runs.slice(0, 40).map((run) => (
                <RunRow key={run.id} run={run} t={t} locale={locale} tasks={tasks} />
              ))}
            </ul>
          )}
        </details>
      </section>
    </div>
  );
}

function ReviewUrlForm({
  value,
  t,
  pending,
  onSave,
}: {
  value: string;
  t: DutyText;
  pending: boolean;
  onSave(url: string): void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <div className="mt-3 flex flex-col gap-1">
      <label className="text-ui-xs font-medium" htmlFor="ecom-review-url">
        {t.reviewUrlLabel}
      </label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="ecom-review-url"
          className="min-w-0 flex-1"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          data-testid="ecom-review-url"
        />
        <Button
          size="sm"
          variant="outline"
          disabled={pending || draft.trim() === value}
          onClick={() => onSave(draft.trim())}
          data-testid="ecom-review-url-save"
        >
          {t.reviewUrlSave}
        </Button>
      </div>
      <p className="text-ui-xs text-muted-foreground">{t.reviewUrlHint}</p>
    </div>
  );
}

function ViewSwitch({
  mode,
  locale,
  onChange,
}: {
  mode: DutyView;
  locale: string;
  onChange(mode: DutyView): void;
}) {
  const t = officeText(locale);
  return (
    <div
      role="group"
      aria-label={t.viewLabel}
      className="flex rounded-lg border border-border p-0.5"
    >
      {(["office", "cards"] as const).map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={mode === id}
          data-testid={`ecom-duty-view-${id}`}
          onClick={() => onChange(id)}
          className={cn(
            "rounded-md px-2.5 py-1 text-ui-xs",
            mode === id
              ? "bg-muted font-medium text-foreground ring-1 ring-[var(--ecom-accent)]"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {id === "office" ? t.viewOffice : t.viewCards}
        </button>
      ))}
    </div>
  );
}

function Count({
  label,
  value,
  warn,
  bad,
}: {
  label: string;
  value: number;
  warn?: boolean;
  bad?: boolean;
}) {
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <div className="text-ui-xs text-muted-foreground">{label}</div>
      <div
        className={cn(
          "text-ui-lg font-semibold tabular-nums",
          value > 0 && warn ? "text-amber-600" : value > 0 && bad ? "text-destructive" : "",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function TaskRow({
  task,
  t,
  locale,
  pending,
  onToggle,
  onRun,
}: {
  task: EmployeeTaskView;
  t: DutyText;
  locale: string;
  pending: boolean;
  onToggle(patch: { enabled?: boolean; trial?: boolean }): void;
  onRun(): void;
}) {
  const last = task.lastRun;
  return (
    <li className="flex flex-wrap items-start gap-3 py-3" data-testid={`ecom-task-${task.id}`}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-ui-sm font-medium">{task.title}</span>
          <span className="text-ui-xs text-muted-foreground">{task.triggerText}</span>
          <span className="rounded-lg bg-muted px-1.5 text-ui-xs text-muted-foreground">
            {t.tier[task.tier]}
          </span>
        </div>
        <p className="mt-0.5 text-ui-xs text-muted-foreground">{task.description}</p>
        <p className="mt-1 text-ui-xs" data-testid="ecom-task-last">
          {last ? (
            <>
              <span className={STATUS_CLASS[last.status]}>{t.status[last.status]}</span>
              <span className="text-muted-foreground"> · {when(last.startedAt, locale)} · </span>
              <span>{last.summary}</span>
            </>
          ) : (
            <span className="text-muted-foreground">{t.never}</span>
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-ui-xs">
          <Switch
            size="sm"
            checked={task.setting.enabled}
            disabled={pending}
            onCheckedChange={(enabled) => onToggle({ enabled })}
            data-testid={`ecom-task-enabled-${task.id}`}
          />
          {t.onDutySwitch}
        </label>
        <label className="flex items-center gap-1.5 text-ui-xs" title={t.trialHint}>
          <Switch
            size="sm"
            checked={task.setting.trial}
            disabled={pending}
            onCheckedChange={(trial) => onToggle({ trial })}
            data-testid={`ecom-task-trial-${task.id}`}
          />
          {t.trialSwitch}
        </label>
        <Button
          size="sm"
          variant="outline"
          disabled={pending || last?.status === "running"}
          onClick={onRun}
          data-testid={`ecom-task-run-${task.id}`}
        >
          {t.runNow}
        </Button>
      </div>
    </li>
  );
}

function RunRow({
  run,
  t,
  locale,
  tasks,
}: {
  run: EmployeeRun;
  t: DutyText;
  locale: string;
  tasks: EmployeeTaskView[];
}) {
  const title = tasks.find((task) => task.id === run.taskId)?.title ?? run.taskId;
  return (
    <li className="text-ui-sm" data-testid="ecom-duty-run">
      <details>
        <summary className="cursor-pointer list-none rounded-lg px-1 py-1 hover:bg-muted/50">
          <span className="text-ui-xs text-muted-foreground tabular-nums">
            {when(run.startedAt, locale)}
          </span>{" "}
          <span className="font-medium">{title}</span>{" "}
          <span className={STATUS_CLASS[run.status]}>{t.status[run.status]}</span>
          {run.trial ? (
            <span className="text-ui-xs text-muted-foreground"> · {t.trialTag}</span>
          ) : null}
          {run.trigger === "manual" ? (
            <span className="text-ui-xs text-muted-foreground"> · {t.manualTag}</span>
          ) : null}
          <span className="text-muted-foreground"> — {run.summary}</span>
        </summary>
        <div className="ml-2 mt-1 flex flex-col gap-2 border-l border-border pl-3">
          {run.steps.length > 0 ? (
            <div>
              <div className="text-ui-xs text-muted-foreground">{t.steps}</div>
              <ul className="text-ui-xs">
                {run.steps.map((step, index) => (
                  <li key={index}>
                    <span className={step.ok ? "text-emerald-600" : "text-destructive"}>
                      {step.ok ? "✓" : "✗"}
                    </span>{" "}
                    {step.label}
                    {step.note ? (
                      <span className="text-muted-foreground">：{step.note}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {run.detail ? (
            <div>
              <div className="text-ui-xs text-muted-foreground">{t.detail}</div>
              <pre className="whitespace-pre-wrap font-sans text-ui-xs">{run.detail}</pre>
            </div>
          ) : null}
        </div>
      </details>
    </li>
  );
}
