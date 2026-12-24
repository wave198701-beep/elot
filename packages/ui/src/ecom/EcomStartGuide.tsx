// EcomPilot：首次使用引导卡片（1.0 试用），放在首页和电商三个页面顶部。三步都做完或点「不再显示」后消失。
import { Check } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { openEcomPage, setEcomEmployee } from "./ecomSection.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import { type GuideStep, type GuideStepId, startGuideSteps, startGuideText } from "./startGuide.js";

const HIDDEN_KEY = "ecom-start-guide-hidden";

function readHidden(): boolean {
  try {
    return window.localStorage.getItem(HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}
function rememberHidden(): void {
  try {
    window.localStorage.setItem(HIDDEN_KEY, "1");
  } catch {
    // 存不下就只在这次隐藏。
  }
}

const OPEN: Record<GuideStepId, () => void> = {
  models: () => openEcomPage("models"),
  shops: () => openEcomPage("shops", "shops"),
  // 先采集再出日报，两件事排队做；转到数据分析员那里看进度。
  report: () => {
    const bridge = getEcomShopsBridge();
    void bridge
      ?.employeesRunNow("analyst.collect")
      .then(() => bridge.employeesRunNow("analyst.report"));
    setEcomEmployee("analyst");
    openEcomPage("employees");
  },
};

export function EcomStartGuide({
  className,
  compact = false,
}: {
  className?: string;
  /** 首页用：只占一行，小屏幕上不把输入框挤出去。 */
  compact?: boolean;
}) {
  const { locale } = useZCodeIntl();
  const t = startGuideText(locale);
  const bridge = getEcomShopsBridge();
  const [hidden, setHidden] = useState(readHidden);
  const [steps, setSteps] = useState<GuideStep[] | null>(null);

  const reload = useCallback(async () => {
    if (!bridge) return;
    const [models, shops, reports, duty] = await Promise.all([
      bridge.modelCenterView(),
      bridge.list(),
      bridge.reportList(),
      bridge.employeesView(),
    ]);
    // 有一项读不出来就先不改，免得把做完的显示成没做。
    if (!models.ok || !shops.ok || !reports.ok || !duty.ok) return;
    const next = startGuideSteps({
      models: models.value,
      shops: shops.value,
      reports: reports.value,
      collected:
        duty.value.employees.flatMap((e) => e.tasks).find((task) => task.id === "analyst.collect")
          ?.lastRun?.status ?? null,
    });
    setSteps(next);
    if (next.every((s) => s.state === "done")) {
      rememberHidden();
      setHidden(true);
    }
  }, [bridge]);

  useEffect(() => {
    if (hidden) return undefined;
    void reload();
    const timer = setInterval(() => void reload(), 5000);
    return () => clearInterval(timer);
  }, [hidden, reload]);

  if (hidden || !bridge || !steps) return null;
  const current = steps.find((s) => s.state !== "done")?.id;
  const hide = () => {
    rememberHidden();
    setHidden(true);
  };
  if (compact)
    return (
      <section
        className={cn(
          "flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2",
          className,
        )}
        data-testid="ecom-start-guide"
      >
        <h3 className="text-ui-sm font-semibold text-foreground">{t.title}</h3>
        <ol className="flex flex-1 flex-wrap items-center gap-2">
          {steps.map((step, index) => {
            const waiting = step.id === "report" && steps[1]?.state !== "done";
            const done = step.state === "done";
            return (
              <li key={step.id} data-testid={`ecom-start-step-${step.id}`} data-state={step.state}>
                <Button
                  size="sm"
                  variant={step.id === current ? "default" : "outline"}
                  className="rounded-lg"
                  disabled={done || waiting}
                  title={waiting ? t.reportWait : undefined}
                  onClick={OPEN[step.id]}
                  data-testid={`ecom-start-go-${step.id}`}
                >
                  {done ? <Check className="size-3" /> : <span>{index + 1}</span>}
                  {t.steps[step.id].title}
                </Button>
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          className="rounded-lg px-2 py-1 text-ui-xs text-muted-foreground hover:bg-hover hover:text-foreground"
          data-testid="ecom-start-guide-hide"
          onClick={hide}
        >
          {t.hide}
        </button>
      </section>
    );
  return (
    <section
      className={cn("rounded-xl border border-border bg-card p-3", className)}
      data-testid="ecom-start-guide"
    >
      <div className="flex items-center gap-2">
        <h3 className="text-ui-base font-semibold text-foreground">{t.title}</h3>
        <span className="flex-1 text-ui-xs text-muted-foreground">
          {t.progress(steps.filter((s) => s.state === "done").length)}
        </span>
        <button
          type="button"
          className="rounded-lg px-2 py-1 text-ui-xs text-muted-foreground hover:bg-hover hover:text-foreground"
          data-testid="ecom-start-guide-hide"
          onClick={hide}
        >
          {t.hide}
        </button>
      </div>
      <ol className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {steps.map((step, index) => {
          const text = t.steps[step.id];
          const done = step.state === "done";
          const half = step.state === "half";
          const waiting = step.id === "report" && steps[1]?.state !== "done";
          return (
            <li
              key={step.id}
              className="flex items-start gap-2 rounded-lg bg-[var(--ecom-accent-soft)] p-2.5"
              data-testid={`ecom-start-step-${step.id}`}
              data-state={step.state}
            >
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full border text-ui-xs",
                  done
                    ? "border-transparent bg-[var(--ecom-accent)] text-white"
                    : "border-[var(--ecom-accent)] text-[var(--ecom-accent-strong)]",
                )}
              >
                {done ? <Check className="size-3" /> : index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-ui-sm font-medium text-foreground">{text.title}</p>
                <p className="text-ui-xs text-muted-foreground">
                  {done ? t.done : half ? t.shopHalf : waiting ? t.reportWait : text.hint}
                </p>
                {done ? null : (
                  <Button
                    size="sm"
                    variant={step.id === current ? "default" : "outline"}
                    className="mt-1.5 rounded-lg"
                    disabled={waiting}
                    onClick={OPEN[step.id]}
                    data-testid={`ecom-start-go-${step.id}`}
                  >
                    {half ? t.shopHalfGo : text.go}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
