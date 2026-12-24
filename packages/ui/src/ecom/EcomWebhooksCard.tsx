// EcomPilot：「日报」标签里的推送设置（M2-6）：飞书 / 钉钉群机器人。地址填进去后只显示打码后的样子。
import type { WebhookKind, WebhookTarget } from "@ecom/core";
import { Send, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import type { Text } from "./shopsText.js";

const EMPTY = { kind: "feishu" as WebhookKind, name: "", url: "", secret: "" };

export function EcomWebhooksCard({ t }: { t: Text }) {
  const bridge = getEcomShopsBridge();
  const [targets, setTargets] = useState<WebhookTarget[]>([]);
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  const reload = useCallback(async () => {
    if (!bridge) return;
    const result = await bridge.webhookList();
    if (result.ok) setTargets(result.value);
  }, [bridge]);
  useEffect(() => {
    void reload();
  }, [reload]);
  if (!bridge) return null;

  const run = async (
    work: () => Promise<{ ok: true; value: unknown } | { ok: false; message: string }>,
    done?: string,
  ) => {
    setPending(true);
    setMessage(null);
    try {
      const result = await work();
      if (!result.ok) {
        setMessage({ ok: false, text: result.message });
        return false;
      }
      const value = result.value as { ok?: boolean; message?: string } | undefined;
      if (value && typeof value.ok === "boolean" && typeof value.message === "string") {
        setMessage({ ok: value.ok, text: value.message });
      } else if (done) {
        setMessage({ ok: true, text: done });
      }
      await reload();
      return true;
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4" data-testid="ecom-webhooks">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-ui-base font-semibold text-foreground">{t.webhookTitle}</h3>
        {form ? null : (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setForm(EMPTY)}
            data-testid="ecom-webhook-add"
          >
            {t.webhookAdd}
          </Button>
        )}
      </div>
      <p className="mt-1 text-ui-xs text-muted-foreground">{t.webhookHint}</p>

      {targets.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {targets.map((target) => (
            <li
              key={target.id}
              className="flex flex-wrap items-center gap-2 text-ui-sm"
              data-testid="ecom-webhook-item"
            >
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={target.enabled}
                  disabled={pending}
                  aria-label={t.webhookEnabled}
                  onChange={(event) =>
                    void run(() =>
                      bridge.webhookSave({
                        id: target.id,
                        kind: target.kind,
                        name: target.name,
                        enabled: event.target.checked,
                      }),
                    )
                  }
                />
                <span className="font-medium">{target.name}</span>
              </label>
              <span className="text-muted-foreground">
                {t.webhookKind[target.kind]} · {target.maskedUrl}
                {target.hasSecret ? ` · ${t.webhookSigned}` : ""}
              </span>
              {target.lastPush ? (
                <span
                  className={
                    target.lastPush.ok
                      ? "text-ui-xs text-muted-foreground"
                      : "text-ui-xs text-destructive"
                  }
                >
                  {t.webhookLast(target.lastPush.date, target.lastPush.message)}
                </span>
              ) : null}
              <span className="ml-auto flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => void run(() => bridge.webhookTest(target.id))}
                >
                  <Send />
                  {t.webhookTest}
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  disabled={pending}
                  aria-label={t.webhookRemove}
                  onClick={() => void run(() => bridge.webhookRemove(target.id), t.webhookRemoved)}
                >
                  <Trash2 />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {form ? (
        <div
          className="mt-3 flex flex-col gap-2 rounded-lg border border-border p-3"
          data-testid="ecom-webhook-form"
        >
          <div className="flex flex-wrap gap-2">
            {(["feishu", "dingtalk"] as const).map((kind) => (
              <Button
                key={kind}
                size="sm"
                variant={form.kind === kind ? "secondary" : "ghost"}
                onClick={() => setForm({ ...form, kind })}
              >
                {t.webhookKind[kind]}
              </Button>
            ))}
          </div>
          <Input
            placeholder={t.webhookName}
            value={form.name}
            maxLength={40}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          <Input
            type="password"
            autoComplete="off"
            placeholder={form.kind === "feishu" ? t.webhookUrlFeishu : t.webhookUrlDingtalk}
            value={form.url}
            onChange={(event) => setForm({ ...form, url: event.target.value })}
            data-testid="ecom-webhook-url"
          />
          <Input
            type="password"
            autoComplete="off"
            placeholder={t.webhookSecret}
            value={form.secret}
            onChange={(event) => setForm({ ...form, secret: event.target.value })}
          />
          <div className="flex gap-2">
            <Button
              size="lg"
              disabled={pending || form.name.trim() === "" || form.url.trim() === ""}
              onClick={() =>
                void run(
                  () =>
                    bridge.webhookSave({
                      kind: form.kind,
                      name: form.name,
                      enabled: true,
                      url: form.url,
                      ...(form.secret.trim() ? { secret: form.secret } : {}),
                    }),
                  t.webhookSaved,
                ).then((ok) => {
                  if (ok) setForm(null);
                })
              }
              data-testid="ecom-webhook-save"
            >
              {t.webhookSave}
            </Button>
            <Button size="lg" variant="ghost" onClick={() => setForm(null)}>
              {t.webhookCancel}
            </Button>
          </div>
        </div>
      ) : null}

      {message ? (
        <p
          role={message.ok ? "status" : "alert"}
          className={
            message.ok
              ? "mt-2 text-ui-sm text-muted-foreground"
              : "mt-2 text-ui-sm text-destructive"
          }
          data-testid="ecom-webhook-message"
        >
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
