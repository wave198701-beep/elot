// EcomPilot：「主图·详情」标签的出图设置（M4-4 起；M4-14 从 EcomVisualPanel.tsx 挪出来）。
// 上面是出图方式（本机直连 / 经团队服务器）和团队出图账户，下面是每家模型服务的本机设置（Key 加密保存在本机）。
import {
  type VisualProviderView,
  VISUAL_DEFAULT_BASES,
  VISUAL_VIDEO_DEFAULT_MODELS,
} from "@ecom/core";
import { useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { EcomVisualTeamCard } from "./EcomVisualTeamCard.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import { type Message, MessageLine } from "./visualShared.js";
import type { VisualText } from "./visualText.js";

export function SettingsCard({
  t,
  providers,
  onChange,
  onRouteChange,
}: {
  t: VisualText;
  providers: VisualProviderView[] | null;
  onChange: (next: VisualProviderView[]) => void;
  /** 出图方式或团队账户变了：重新读一遍服务列表（能不能出图跟着变）。 */
  onRouteChange: () => void;
}) {
  return (
    <section
      className="rounded-xl border border-border bg-card p-4"
      data-testid="ecom-visual-settings"
    >
      <h3 className="text-ui-base font-semibold text-foreground">{t.settingsTitle}</h3>
      <p className="mt-1 text-ui-xs text-muted-foreground">{t.settingsHint}</p>
      <EcomVisualTeamCard t={t} onChange={onRouteChange} />
      <div className="mt-3 flex flex-col gap-3">
        {(providers ?? []).map((view) => (
          <ProviderRow key={view.provider} t={t} view={view} onChange={onChange} />
        ))}
      </div>
    </section>
  );
}

function ProviderRow({
  t,
  view,
  onChange,
}: {
  t: VisualText;
  view: VisualProviderView;
  onChange: (next: VisualProviderView[]) => void;
}) {
  const bridge = getEcomShopsBridge();
  const [key, setKey] = useState("");
  const [model, setModel] = useState(view.settings.model);
  const [price, setPrice] = useState(
    view.settings.pricePerImage === null ? "" : String(view.settings.pricePerImage),
  );
  const [baseUrl, setBaseUrl] = useState(view.settings.baseUrl);
  const [videoModel, setVideoModel] = useState(view.settings.videoModel);
  const [pricePerSecond, setPricePerSecond] = useState(
    view.settings.pricePerSecond === null ? "" : String(view.settings.pricePerSecond),
  );
  const [message, setMessage] = useState<Message>(null);
  const [pending, setPending] = useState(false);

  if (!bridge) return null;
  const run = async (
    work: () => Promise<{ ok: true; value: VisualProviderView[] } | { ok: false; message: string }>,
    done: string,
  ) => {
    setPending(true);
    setMessage(null);
    try {
      const result = await work();
      if (result.ok) {
        onChange(result.value);
        setMessage({ ok: true, text: done });
      } else setMessage({ ok: false, text: result.message });
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      className={cn("rounded-lg border border-border p-3", !view.available && "opacity-60")}
      data-testid={`ecom-visual-provider-${view.provider}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-ui-sm font-medium text-foreground">{view.label}</div>
        <div className="text-ui-xs text-muted-foreground">
          {!view.available
            ? t.comingSoon
            : view.hasKey
              ? t.keySaved(view.keyHint ?? "")
              : t.keyNone}
        </div>
      </div>
      {view.available ? (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Input
              type="password"
              autoComplete="off"
              className="min-w-60 flex-1"
              placeholder={t.keyPlaceholder(view.label)}
              value={key}
              onChange={(event) => setKey(event.target.value)}
              data-testid={`ecom-visual-key-${view.provider}`}
            />
            <Button
              size="sm"
              className="rounded-lg"
              disabled={pending || key.trim() === ""}
              onClick={() =>
                void run(() => bridge.visualSetKey(view.provider, key), t.keySavedDone).then(() =>
                  setKey(""),
                )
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
                onClick={() =>
                  void run(() => bridge.visualClearKey(view.provider), t.keyClearedDone)
                }
              >
                {t.keyClear}
              </Button>
            ) : null}
          </div>
          <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-3">
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.model}
              <Input value={model} onChange={(event) => setModel(event.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.price}
              <Input
                inputMode="decimal"
                placeholder={t.pricePlaceholder}
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                data-testid={`ecom-visual-price-${view.provider}`}
              />
            </label>
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.baseUrl}
              <Input
                placeholder={t.baseUrlPlaceholder(VISUAL_DEFAULT_BASES[view.provider])}
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
              />
            </label>
            {view.videoAvailable ? (
              <>
                <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
                  {t.videoModel}
                  <Input
                    placeholder={t.videoModelPlaceholder(
                      VISUAL_VIDEO_DEFAULT_MODELS[view.provider],
                    )}
                    value={videoModel}
                    onChange={(event) => setVideoModel(event.target.value)}
                    data-testid={`ecom-visual-video-model-${view.provider}`}
                  />
                </label>
                <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
                  {t.pricePerSecond}
                  <Input
                    inputMode="decimal"
                    placeholder={t.pricePlaceholder}
                    value={pricePerSecond}
                    onChange={(event) => setPricePerSecond(event.target.value)}
                    data-testid={`ecom-visual-price-second-${view.provider}`}
                  />
                </label>
              </>
            ) : null}
          </div>
          <div className="mt-2">
            <Button
              size="sm"
              variant="outline"
              className="rounded-lg"
              disabled={pending}
              onClick={() =>
                void run(
                  () =>
                    bridge.visualSaveSettings(view.provider, {
                      model: model.trim(),
                      baseUrl: baseUrl.trim(),
                      pricePerImage: price.trim() === "" ? null : Number(price),
                      videoModel: videoModel.trim(),
                      pricePerSecond: pricePerSecond.trim() === "" ? null : Number(pricePerSecond),
                    }),
                  t.settingsSaved,
                )
              }
            >
              {t.settingsSave}
            </Button>
          </div>
        </>
      ) : null}
      <MessageLine message={message} />
    </div>
  );
}
