// EcomPilot：左侧栏「模型中心」（1.0-F）。客户选自己的模型服务、填一次 Key，对话和数字员工共用；会员套餐单独一栏，只能用于对话。
import type {
  EmployeeModelChoice,
  ModelCenterProviderView,
  ModelCenterTestResult,
  ModelCenterView,
  ShopsBridgeResult,
} from "@ecom/core";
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
import { useServices } from "@/hooks/useServices.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { EcomPlanCard } from "./EcomPlanCard.js";
import { removeChatProvider, syncChatProvider } from "./modelCenterChat.js";
import { modelCenterText, type ModelCenterText } from "./modelCenterText.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import { MessageLine, type Message } from "./visualShared.js";

export function EcomModelCenter() {
  const { locale } = useZCodeIntl();
  const t = modelCenterText(locale);
  const bridge = getEcomShopsBridge();
  const [view, setView] = useState<ModelCenterView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void bridge?.modelCenterView().then((result) => {
      if (result.ok) setView(result.value);
      else setError(result.message);
    });
  }, [bridge]);
  if (!bridge) return null;

  return (
    <div className="flex flex-col gap-4" data-testid="ecom-model-center">
      <header>
        <h1 className="text-ui-xl font-semibold text-foreground">{t.title}</h1>
        <p className="mt-1 text-ui-sm text-muted-foreground">{t.subtitle}</p>
      </header>
      {view === null ? (
        <p className="text-ui-sm text-muted-foreground">{error ?? t.loading}</p>
      ) : (
        <>
          {view.encryptionAvailable ? null : (
            <p role="alert" className="text-ui-sm text-destructive">
              {t.noEncryption}
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {view.providers.map((item) => (
              <ProviderCard
                key={item.provider}
                t={t}
                view={item}
                disabled={!view.encryptionAvailable}
                onChange={setView}
              />
            ))}
          </div>
          <p className="text-ui-xs text-muted-foreground">
            {t.testHint} {t.chatCopyNote}
          </p>
          <EmployeesCard t={t} view={view} onChange={setView} />
          <EcomPlanCard t={t} />
        </>
      )}
    </div>
  );
}

function ProviderCard({
  t,
  view,
  disabled,
  onChange,
}: {
  t: ModelCenterText;
  view: ModelCenterProviderView;
  disabled: boolean;
  onChange: (next: ModelCenterView) => void;
}) {
  const { locale } = useZCodeIntl();
  const { providerSettingsService } = useServices();
  const platform = useOptionalPlatform();
  const bridge = getEcomShopsBridge()!;
  const isCustom = view.provider === "custom";
  const [key, setKey] = useState("");
  const [model, setModel] = useState(view.model);
  const [quickModel, setQuickModel] = useState(view.quickModel);
  const [baseUrl, setBaseUrl] = useState(view.baseUrl);
  const [pending, setPending] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [test, setTest] = useState<ModelCenterTestResult | null>(null);

  const patch = () => ({
    model: model.trim(),
    quickModel: quickModel.trim() || model.trim(),
    ...(isCustom ? { baseUrl: baseUrl.trim() } : {}),
  });
  /** 失败时显示原因并返回 null。 */
  const take = (result: ShopsBridgeResult<ModelCenterView>) => {
    if (!result.ok) {
      setMessage({ ok: false, text: result.message });
      return null;
    }
    onChange(result.value);
    return result.value.providers.find((p) => p.provider === view.provider) ?? null;
  };
  const busy = async (work: () => Promise<void>) => {
    setPending(true);
    setMessage(null);
    setTest(null);
    try {
      await work();
    } finally {
      setPending(false);
      setTesting(false);
    }
  };
  const runTest = async () => {
    setTesting(true);
    const result = await bridge.modelCenterTest(view.provider);
    if (result.ok) setTest(result.value);
    else setMessage({ ok: false, text: result.message });
  };
  const save = () =>
    busy(async () => {
      if (!take(await bridge.modelCenterSave(view.provider, patch()))) return;
      const saved = take(await bridge.modelCenterSetKey(view.provider, key));
      if (!saved) return;
      try {
        const chat = await syncChatProvider(
          providerSettingsService,
          saved,
          key.trim(),
          locale.toLowerCase().startsWith("zh") ? "zh-CN" : "en-US",
        );
        if (chat.created) take(await bridge.modelCenterLinkChat(view.provider, chat.providerId));
        setMessage({ ok: true, text: t.chatReady });
      } catch (error) {
        logger.warn("[EcomModelCenter] 同步到主对话失败", {
          name: error instanceof Error ? error.name : "unknown",
        });
        setMessage({ ok: false, text: t.chatFailed });
      }
      setKey("");
      await runTest();
    });
  const clear = () =>
    busy(async () => {
      const chat = await removeChatProvider(providerSettingsService, view).catch(
        () => "left" as const,
      );
      if (take(await bridge.modelCenterClearKey(view.provider)))
        setMessage({ ok: true, text: chat === "left" ? t.clearedChatLeft : t.cleared });
    });
  const listId = `ecom-model-center-${view.provider}`;
  const needsModel = model.trim() === "" || (isCustom && baseUrl.trim() === "");

  return (
    <section
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4"
      data-testid={`ecom-model-${view.provider}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-ui-base font-semibold text-foreground">{view.label}</h3>
        <span
          className="text-ui-xs text-muted-foreground"
          data-testid={`ecom-model-key-status-${view.provider}`}
        >
          {view.hasKey ? t.keySaved(view.keyHint ?? "") : t.keyNone}
        </span>
      </div>
      {isCustom ? (
        <Field label={t.baseUrl}>
          <Input
            value={baseUrl}
            placeholder={t.baseUrlPlaceholder}
            onChange={(event) => setBaseUrl(event.target.value)}
            data-testid="ecom-model-base-url"
          />
        </Field>
      ) : null}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label={t.model}>
          <Input
            list={listId}
            value={model}
            placeholder={t.modelHint}
            onChange={(event) => setModel(event.target.value)}
            data-testid={`ecom-model-main-${view.provider}`}
          />
        </Field>
        <Field label={t.quickModel}>
          <Input
            list={listId}
            value={quickModel}
            placeholder={t.modelHint}
            onChange={(event) => setQuickModel(event.target.value)}
            data-testid={`ecom-model-quick-${view.provider}`}
          />
        </Field>
        <datalist id={listId}>
          {view.models.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
      </div>
      <Input
        type="password"
        autoComplete="off"
        placeholder={t.keyPlaceholder(view.label)}
        value={key}
        disabled={disabled}
        onChange={(event) => setKey(event.target.value)}
        data-testid={`ecom-model-key-${view.provider}`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          className="rounded-lg"
          disabled={pending || disabled || key.trim() === "" || needsModel}
          onClick={() => void save()}
          data-testid={`ecom-model-save-${view.provider}`}
        >
          {t.save}
        </Button>
        {view.hasKey ? (
          <>
            <Button
              size="sm"
              variant="outline"
              className="rounded-lg"
              disabled={pending || needsModel}
              onClick={() =>
                void busy(async () => {
                  if (take(await bridge.modelCenterSave(view.provider, patch()))) await runTest();
                })
              }
              data-testid={`ecom-model-test-${view.provider}`}
            >
              {t.retest}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="rounded-lg"
              disabled={pending}
              onClick={() => void clear()}
              data-testid={`ecom-model-clear-${view.provider}`}
            >
              {t.clear}
            </Button>
          </>
        ) : null}
        {view.keyUrl ? (
          <Button
            size="sm"
            variant="ghost"
            className="rounded-lg"
            onClick={() => void platform?.openExternal(view.keyUrl!)}
          >
            {t.getKey}
          </Button>
        ) : null}
      </div>
      {view.alsoVisual ? <p className="text-ui-xs text-muted-foreground">{t.alsoVisual}</p> : null}
      <div role="status" data-testid={`ecom-model-result-${view.provider}`}>
        <MessageLine message={message} />
        {testing ? <p className="text-ui-xs text-muted-foreground">{t.testing}</p> : null}
        {test?.items.map((item) => (
          <MessageLine
            key={item.model}
            message={{ ok: item.ok, text: t.testItem(item.model, item.message) }}
          />
        ))}
      </div>
    </section>
  );
}

function EmployeesCard({
  t,
  view,
  onChange,
}: {
  t: ModelCenterText;
  view: ModelCenterView;
  onChange: (next: ModelCenterView) => void;
}) {
  const bridge = getEcomShopsBridge()!;
  const [message, setMessage] = useState<Message>(null);
  const choose = async (choice: EmployeeModelChoice) => {
    const result = await bridge.modelCenterEmployees(choice);
    if (result.ok) onChange(result.value);
    setMessage(
      result.ok ? { ok: true, text: t.employeesSaved } : { ok: false, text: result.message },
    );
  };
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h3 className="text-ui-base font-semibold text-foreground">{t.employeesTitle}</h3>
      <p className="mt-1 text-ui-xs text-muted-foreground">{t.employeesHint}</p>
      <Select
        value={view.employees}
        onValueChange={(value) => void choose(value as EmployeeModelChoice)}
      >
        <SelectTrigger className="mt-3 w-64 rounded-lg" data-testid="ecom-model-employees">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="auto">{t.auto}</SelectItem>
          {view.providers.map((item) => (
            <SelectItem key={item.provider} value={item.provider} disabled={!item.hasKey}>
              {item.label}
            </SelectItem>
          ))}
          <SelectItem value="claude">{t.claude}</SelectItem>
        </SelectContent>
      </Select>
      <MessageLine message={message} />
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
      {label}
      {children}
    </label>
  );
}
