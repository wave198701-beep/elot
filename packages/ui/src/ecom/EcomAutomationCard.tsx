// EcomPilot：「日报」标签里的自动化设置（M2-5）：每天定时生成日报、低库存和降价告警阈值。
import type { AutomationSettings } from "@ecom/core";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import type { Text } from "./shopsText.js";

export function EcomAutomationCard({ t }: { t: Text }) {
  const bridge = getEcomShopsBridge();
  const [saved, setSaved] = useState<AutomationSettings | null>(null);
  const [draft, setDraft] = useState<AutomationSettings | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!bridge) return;
    void bridge.automationGet().then((result) => {
      if (result.ok) {
        setSaved(result.value);
        setDraft(result.value);
      }
    });
  }, [bridge]);

  if (!bridge || !draft || !saved) return null;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const save = async () => {
    setPending(true);
    setMessage(null);
    try {
      const result = await bridge.automationSet({
        schedule: draft.schedule,
        alerts: { lowStock: draft.alerts.lowStock, priceDropPct: draft.alerts.priceDropPct },
      });
      if (result.ok) {
        setSaved(result.value);
        setDraft(result.value);
        setMessage({ ok: true, text: t.automationSaved });
      } else {
        setMessage({ ok: false, text: result.message });
      }
    } finally {
      setPending(false);
    }
  };

  const num = (value: string) => (value.trim() === "" ? Number.NaN : Number(value));
  return (
    <section className="rounded-xl border border-border bg-card p-4" data-testid="ecom-automation">
      <h3 className="text-ui-base font-semibold text-foreground">{t.automationTitle}</h3>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-ui-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={draft.schedule.enabled}
            onChange={(event) =>
              setDraft({ ...draft, schedule: { ...draft.schedule, enabled: event.target.checked } })
            }
            data-testid="ecom-automation-enabled"
          />
          {t.automationEnabled}
        </label>
        <label className="flex items-center gap-2 text-muted-foreground">
          {t.automationTime}
          <Input
            type="time"
            value={draft.schedule.time}
            onChange={(event) =>
              setDraft({ ...draft, schedule: { ...draft.schedule, time: event.target.value } })
            }
            className="w-28"
            data-testid="ecom-automation-time"
          />
        </label>
        <label className="flex items-center gap-2 text-muted-foreground">
          {t.automationLowStock}
          <Input
            type="number"
            min={0}
            value={Number.isNaN(draft.alerts.lowStock) ? "" : draft.alerts.lowStock}
            onChange={(event) =>
              setDraft({ ...draft, alerts: { ...draft.alerts, lowStock: num(event.target.value) } })
            }
            className="w-20"
          />
        </label>
        <label className="flex items-center gap-2 text-muted-foreground">
          {t.automationPriceDrop}
          <Input
            type="number"
            min={1}
            max={100}
            value={Number.isNaN(draft.alerts.priceDropPct) ? "" : draft.alerts.priceDropPct}
            onChange={(event) =>
              setDraft({
                ...draft,
                alerts: { ...draft.alerts, priceDropPct: num(event.target.value) },
              })
            }
            className="w-20"
          />
          %
        </label>
        <Button
          size="lg"
          variant="secondary"
          disabled={!dirty || pending}
          onClick={() => void save()}
          data-testid="ecom-automation-save"
        >
          {t.automationSave}
        </Button>
      </div>
      <p className="mt-2 text-ui-xs text-muted-foreground">{t.automationHint}</p>
      {message ? (
        <p
          role={message.ok ? "status" : "alert"}
          className={
            message.ok
              ? "mt-2 text-ui-sm text-muted-foreground"
              : "mt-2 text-ui-sm text-destructive"
          }
        >
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
