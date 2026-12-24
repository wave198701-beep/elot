// EcomPilot：出图账单卡片（主图、详情页画面、短视频共用），以及状态和风格的显示文字。
import { findMotion, MAIN_IMAGE_STYLES, type VisualJob, type VisualJobSummary } from "@ecom/core";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import type { VisualText } from "./visualText.js";

export function statusText(t: VisualText, status: VisualJob["status"]): string {
  return status === "running"
    ? t.statusRunning
    : status === "succeeded"
      ? t.statusSucceeded
      : status === "partial"
        ? t.statusPartial
        : t.statusFailed;
}

export const styleLabel = (id: string) => MAIN_IMAGE_STYLES.find((s) => s.id === id)?.label ?? id;

export function LedgerCard({
  t,
  ledger,
  onRefresh,
}: {
  t: VisualText;
  ledger: { jobs: VisualJob[]; summary: VisualJobSummary } | null;
  onRefresh: () => void;
}) {
  return (
    <section
      className="rounded-xl border border-border bg-card p-4"
      data-testid="ecom-visual-ledger"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-ui-base font-semibold text-foreground">{t.ledgerTitle}</h3>
          <p className="mt-1 text-ui-xs text-muted-foreground">{t.ledgerHint}</p>
        </div>
        <Button variant="outline" size="sm" className="rounded-lg" onClick={onRefresh}>
          {t.refresh}
        </Button>
      </div>
      {!ledger || ledger.jobs.length === 0 ? (
        <p className="mt-3 text-ui-sm text-muted-foreground">{t.ledgerEmpty}</p>
      ) : (
        <>
          <p className="mt-3 text-ui-sm text-foreground" data-testid="ecom-visual-ledger-summary">
            {t.ledgerSummary(ledger.summary)}
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-ui-xs">
              <thead className="text-muted-foreground">
                <tr className="border-b border-border text-left">
                  <th className="py-1 pr-3 font-normal">{t.colTime}</th>
                  <th className="py-1 pr-3 font-normal">{t.colStyle}</th>
                  <th className="py-1 pr-3 font-normal">{t.colModel}</th>
                  <th className="py-1 pr-3 font-normal">{t.colImages}</th>
                  <th className="py-1 pr-3 font-normal">{t.colCost}</th>
                  <th className="py-1 font-normal">{t.colStatus}</th>
                </tr>
              </thead>
              <tbody>
                {ledger.jobs.map((job) => (
                  <tr key={job.id} className="border-b border-border/60">
                    <td className="py-1 pr-3 whitespace-nowrap">
                      {new Date(job.createdAt).toLocaleString()}
                    </td>
                    <td className="py-1 pr-3">
                      {job.kind === "detail_screen"
                        ? t.detailLedgerStyle(styleLabel(job.style))
                        : job.kind === "video"
                          ? t.videoLedgerStyle(findMotion(job.style)?.label ?? job.style)
                          : styleLabel(job.style)}
                    </td>
                    <td className="py-1 pr-3">{job.model}</td>
                    <td className="py-1 pr-3">
                      {job.kind === "video"
                        ? t.amountSeconds(job.produced)
                        : t.amountImages(job.produced, job.requested)}
                    </td>
                    <td className="py-1 pr-3">
                      {job.estimatedCost !== null
                        ? `¥${job.estimatedCost.toFixed(2)}`
                        : job.kind === "video" && job.status === "failed" && job.requestId
                          ? t.costUnknown
                          : t.noPrice}
                    </td>
                    <td className={cn("py-1", job.status === "failed" && "text-destructive")}>
                      {statusText(t, job.status)}
                      {job.errorMessage ? `：${job.errorMessage}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
