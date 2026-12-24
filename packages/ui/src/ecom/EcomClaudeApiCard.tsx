// EcomPilot：「Claude / Codex」标签里的「API Key 接入 Claude」（M4-11）。
// 选服务商（Anthropic 官方或兼容 Claude 接口的）、模型、接口地址，Key 交给主进程用系统加密保存，界面只看到末 4 位。
import type { ClaudeApiProvider, ClaudeApiProviderView, ClaudeApiView } from "@ecom/core";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { claudeApiText } from "./claudeApiText.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import { MessageLine, type Message } from "./visualShared.js";

type Result = { ok: true; value: ClaudeApiView } | { ok: false; message: string };

export function EcomClaudeApiCard({
  view,
  onChange,
}: {
  view: ClaudeApiView | null;
  onChange: (next: ClaudeApiView) => void;
}) {
  const { locale } = useZCodeIntl();
  const t = claudeApiText(locale);
  const [selected, setSelected] = useState<ClaudeApiProvider | null>(null);
  const provider = selected ?? view?.active ?? "anthropic";
  const current = view?.providers.find((item) => item.provider === provider) ?? null;

  return (
    <section className="rounded-xl border border-border bg-card p-4" data-testid="ecom-claude-api">
      <h3 className="text-ui-base font-semibold text-foreground">{t.title}</h3>
      <p className="mt-1 text-ui-xs text-muted-foreground">{t.hint}</p>
      {view === null || current === null ? (
        <p className="mt-3 text-ui-sm text-muted-foreground">{t.loading}</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-ui-xs text-muted-foreground">{t.provider}</span>
            <Select
              value={provider}
              onValueChange={(value) => setSelected(value as ClaudeApiProvider)}
            >
              <SelectTrigger className="w-64 rounded-lg" data-testid="ecom-claude-api-provider">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {view.providers.map((item) => (
                  <SelectItem key={item.provider} value={item.provider}>
                    {item.label}
                    {item.hasKey ? ` · ${t.keySaved(item.keyHint ?? "")}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {view.active === provider && current.hasKey ? (
              <span className="text-ui-xs text-foreground" data-testid="ecom-claude-api-in-use">
                {t.inUse}
              </span>
            ) : null}
          </div>
          {/* 切换服务商时整块重建，表单回到这一家保存过的值。 */}
          <ProviderForm
            key={provider}
            view={current}
            encryptionAvailable={view.encryptionAvailable}
            onChange={onChange}
          />
          <p className="mt-2 text-ui-xs text-muted-foreground">{t.needClaude}</p>
        </>
      )}
    </section>
  );
}

function ProviderForm({
  view,
  encryptionAvailable,
  onChange,
}: {
  view: ClaudeApiProviderView;
  encryptionAvailable: boolean;
  onChange: (next: ClaudeApiView) => void;
}) {
  const { locale } = useZCodeIntl();
  const t = claudeApiText(locale);
  const bridge = getEcomShopsBridge();
  const platform = useOptionalPlatform();
  const isCustom = view.provider === "custom";
  const [model, setModel] = useState(view.model);
  const [baseUrl, setBaseUrl] = useState(isCustom ? view.baseUrl : "");
  const [key, setKey] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  useEffect(() => setModel(view.model), [view.model]);

  if (!bridge) return null;
  const run = async (work: () => Promise<Result>, done: string) => {
    setPending(true);
    setMessage(null);
    try {
      const result = await work();
      if (result.ok) {
        onChange(result.value);
        setMessage({ ok: true, text: done });
      } else setMessage({ ok: false, text: result.message });
      return result.ok;
    } finally {
      setPending(false);
    }
  };
  const listId = `ecom-claude-api-models-${view.provider}`;

  return (
    <div className="mt-3 flex flex-col gap-3" data-testid={`ecom-claude-api-form-${view.provider}`}>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
          {t.model}
          <Input
            list={listId}
            value={model}
            placeholder={t.modelHint}
            onChange={(event) => setModel(event.target.value)}
            data-testid="ecom-claude-api-model"
          />
          <datalist id={listId}>
            {view.models.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </label>
        {isCustom ? (
          <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
            {t.baseUrl}
            <Input
              value={baseUrl}
              placeholder={t.baseUrlPlaceholder}
              onChange={(event) => setBaseUrl(event.target.value)}
              data-testid="ecom-claude-api-base-url"
            />
          </label>
        ) : (
          <div className="flex flex-col justify-end gap-1 text-ui-xs text-muted-foreground">
            <span className="break-all">{t.baseUrlFixed(view.baseUrl)}</span>
          </div>
        )}
      </div>
      <div>
        <Button
          size="sm"
          variant="outline"
          className="rounded-lg"
          disabled={pending || model.trim() === ""}
          data-testid="ecom-claude-api-save"
          onClick={() =>
            void run(
              () => bridge.claudeApiSave(view.provider, isCustom ? { model, baseUrl } : { model }),
              t.savedDone,
            )
          }
        >
          {t.save}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="password"
          autoComplete="off"
          className="min-w-60 flex-1"
          placeholder={t.keyPlaceholder(view.label)}
          value={key}
          disabled={!encryptionAvailable}
          onChange={(event) => setKey(event.target.value)}
          data-testid="ecom-claude-api-key"
        />
        <Button
          size="sm"
          className="rounded-lg"
          disabled={pending || key.trim() === "" || !encryptionAvailable}
          data-testid="ecom-claude-api-key-save"
          onClick={() =>
            void run(async () => {
              // 先存模型和地址，再存 Key，两步都成功这一家才可以直接对话。
              const saved = await bridge.claudeApiSave(
                view.provider,
                isCustom ? { model, baseUrl } : { model },
              );
              if (!saved.ok) return saved;
              return bridge.claudeApiSetKey(view.provider, key);
            }, t.keySavedDone).then((ok) => {
              if (ok) setKey("");
            })
          }
        >
          {t.keySave}
        </Button>
        {view.hasKey ? (
          <Button
            size="sm"
            variant="outline"
            className="rounded-lg"
            disabled={pending}
            data-testid="ecom-claude-api-key-clear"
            onClick={() =>
              void run(() => bridge.claudeApiClearKey(view.provider), t.keyClearedDone)
            }
          >
            {t.keyClear}
          </Button>
        ) : null}
        {view.keyUrl ? (
          <Button
            size="sm"
            variant="ghost"
            className="rounded-lg"
            onClick={() => {
              if (view.keyUrl) platform?.openExternal(view.keyUrl);
            }}
          >
            {t.getKey}
          </Button>
        ) : null}
      </div>
      <div className="text-ui-xs text-muted-foreground" data-testid="ecom-claude-api-key-status">
        {!encryptionAvailable
          ? t.noEncryption
          : view.hasKey
            ? t.keySaved(view.keyHint ?? "")
            : t.keyNone}
      </div>
      <MessageLine message={message} />
    </div>
  );
}
