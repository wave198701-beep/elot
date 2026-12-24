// EcomPilot：「店铺」页里的「日报」标签（M2-4）。选日期生成日报，看汇总、告警、各店明细和数据来源。
import type { DailyReport, ReportListItem } from "@ecom/core";
import { FileText, RefreshCw, Send } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import type { Text } from "./shopsText.js";
import { EcomAutomationCard } from "./EcomAutomationCard.js";
import { EcomWebhooksCard } from "./EcomWebhooksCard.js";
import { getEcomShopsBridge } from "./shopsBridge.js";

function yesterdayBeijing(): string {
  return new Date(Date.now() + 8 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);
}

const showValue = (v: number | null, unit: string) =>
  v == null
    ? "—"
    : unit === "%"
      ? `${v}%`
      : `${v.toLocaleString("zh-CN")}${unit === "元" ? " 元" : ""}`;
const showChange = (v: number | null) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v}%`);

export function EcomReportsPanel({ t }: { t: Text }) {
  const bridge = getEcomShopsBridge();
  const [date, setDate] = useState(yesterdayBeijing);
  const [list, setList] = useState<ReportListItem[]>([]);
  const [current, setCurrent] = useState<{ report: DailyReport; path: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pushNote, setPushNote] = useState<{ ok: boolean; text: string } | null>(null);

  const reloadList = useCallback(async () => {
    if (!bridge) return;
    const result = await bridge.reportList();
    if (result.ok) setList(result.value);
  }, [bridge]);

  const open = useCallback(
    async (day: string) => {
      if (!bridge) return;
      setError(null);
      const result = await bridge.reportRead(day);
      if (result.ok) {
        setCurrent({ report: result.value.report, path: result.value.path });
        setDate(day);
      } else {
        setCurrent(null);
        setError(result.message);
      }
    },
    [bridge],
  );

  useEffect(() => {
    void reloadList();
  }, [reloadList]);

  if (!bridge) return <p className="text-ui-sm text-muted-foreground">{t.unavailable}</p>;

  const generate = async () => {
    setPending(true);
    setError(null);
    try {
      const result = await bridge.reportGenerate(date);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      await reloadList();
      await open(date);
    } finally {
      setPending(false);
    }
  };

  const report = current?.report;
  return (
    <div className="flex flex-col gap-4" data-testid="ecom-reports">
      <EcomAutomationCard t={t} />
      <EcomWebhooksCard t={t} />
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-ui-sm text-muted-foreground">
          {t.reportDate}
          <Input
            type="date"
            value={date}
            max={yesterdayBeijing()}
            onChange={(event) => setDate(event.target.value)}
            className="w-44"
            data-testid="ecom-report-date"
          />
        </label>
        <Button
          size="lg"
          disabled={pending || !date}
          onClick={() => void generate()}
          data-testid="ecom-report-generate"
        >
          <RefreshCw className={cn(pending && "animate-spin")} />
          {t.reportGenerate}
        </Button>
        <p className="text-ui-xs text-muted-foreground">{t.reportHint}</p>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-lg bg-destructive/10 px-3 py-2 text-ui-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      {list.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {list.map((item) => (
            <Button
              key={item.date}
              size="sm"
              variant={report?.date === item.date ? "secondary" : "ghost"}
              onClick={() => void open(item.date)}
              data-testid="ecom-report-item"
            >
              <FileText />
              {item.date}
              {item.alertCount.alert > 0 ? (
                <span className="text-destructive">·{item.alertCount.alert}</span>
              ) : null}
            </Button>
          ))}
        </div>
      ) : (
        <p className="text-ui-sm text-muted-foreground">{t.reportEmpty}</p>
      )}

      {report ? (
        <article className="flex flex-col gap-4" data-testid="ecom-report-view">
          <section className="rounded-xl border border-border bg-card p-4">
            <h2 className="text-ui-lg font-semibold text-foreground">
              {t.reportTitle(report.date)}
            </h2>
            <p className="mt-1 text-ui-xs text-muted-foreground">
              {t.reportMeta(report.shopCount, report.alertCount.alert, report.alertCount.warn)}
              {current ? ` · ${current.path}` : ""}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                data-testid="ecom-report-push"
                onClick={() => {
                  setPushNote(null);
                  void bridge.reportPush(report.date).then((result) => {
                    if (!result.ok) setPushNote({ ok: false, text: result.message });
                    else if (result.value.length === 0)
                      setPushNote({ ok: false, text: t.reportPushNone });
                    else
                      setPushNote({
                        ok: result.value.every((r) => r.ok),
                        text: result.value.map((r) => `${r.name}：${r.message}`).join("；"),
                      });
                  });
                }}
              >
                <Send />
                {t.reportPush}
              </Button>
              {pushNote ? (
                <span
                  className={cn(
                    "text-ui-xs",
                    pushNote.ok ? "text-muted-foreground" : "text-destructive",
                  )}
                  data-testid="ecom-report-push-note"
                >
                  {pushNote.text}
                </span>
              ) : null}
            </div>
            <table className="mt-3 w-full text-ui-sm">
              <thead className="text-ui-xs text-muted-foreground">
                <tr className="text-left">
                  <th className="py-1 font-normal">{t.reportMetric}</th>
                  <th className="py-1 font-normal">{t.reportValue}</th>
                  <th className="py-1 font-normal">{t.reportPrevDay}</th>
                  <th className="py-1 font-normal">{t.reportChange}</th>
                  <th className="py-1 font-normal">{t.reportShopsWithData}</th>
                </tr>
              </thead>
              <tbody>
                {report.summary.map((row) => (
                  <tr key={row.metricId} className="border-t border-border">
                    <td className="py-1.5">{row.label}</td>
                    <td className="py-1.5 font-medium">{showValue(row.value, row.unit)}</td>
                    <td className="py-1.5 text-muted-foreground">
                      {showValue(row.previousDay, row.unit)}
                    </td>
                    <td className="py-1.5">{showChange(row.changePct)}</td>
                    <td className="py-1.5 text-muted-foreground">
                      {row.shopsWithData}/{report.shopCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="rounded-xl border border-border bg-card p-4">
            <h3 className="text-ui-base font-semibold text-foreground">{t.reportAlerts}</h3>
            {report.shops.every((s) => s.alerts.length === 0) ? (
              <p className="mt-2 text-ui-sm text-muted-foreground">{t.reportNoAlerts}</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1.5">
                {report.shops.flatMap((s) =>
                  s.alerts.map((a) => (
                    <li
                      key={a.key}
                      className="flex items-start gap-2 text-ui-sm"
                      data-testid="ecom-report-alert"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "mt-1.5 size-2 shrink-0 rounded-full",
                          a.level === "alert" ? "bg-destructive" : "bg-amber-500",
                        )}
                      />
                      <span>
                        <span className="font-medium">{a.title}</span>：{a.detail}
                      </span>
                    </li>
                  )),
                )}
              </ul>
            )}
          </section>

          {report.shops.map((shop) => (
            <section key={shop.shopId} className="rounded-xl border border-border bg-card p-4">
              <h3 className="text-ui-base font-semibold text-foreground">{shop.shopName}</h3>
              {!shop.hasData ? (
                <p className="mt-2 text-ui-sm text-muted-foreground">{t.reportShopNoData}</p>
              ) : (
                <ul className="mt-2 flex flex-col gap-1 text-ui-sm">
                  {shop.findings
                    .filter(
                      (f) =>
                        !(
                          f.level === "missing" &&
                          f.previousDay.value == null &&
                          f.lastWeek.value == null
                        ),
                    )
                    .map((f) => (
                      <li
                        key={f.metricId}
                        className={cn(
                          f.level === "alert" && f.good === false && "text-destructive",
                          f.level === "missing" && "text-muted-foreground",
                        )}
                      >
                        {f.summary}
                      </li>
                    ))}
                </ul>
              )}
              {shop.sources.length > 0 ? (
                <p className="mt-2 text-ui-xs text-muted-foreground">
                  {t.reportSources}：{shop.sources.join("；")}
                </p>
              ) : null}
            </section>
          ))}
        </article>
      ) : null}
    </div>
  );
}
