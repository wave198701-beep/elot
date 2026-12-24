// EcomPilot：「主图」标签（M4-4）。出图设置（Key 加密保存，M4-14 起在 EcomVisualSettings.tsx）、上传实拍图生成多种风格主图、程序叠字、本次结果、出图账单。
// 模型只出画面；价格卖点等文字由主进程按输入画上去并逐字校验。
import {
  buildMainImagePrompt,
  MAIN_IMAGE_STYLES,
  OVERLAY_TEMPLATE_LABELS,
  OVERLAY_TEMPLATES,
  overlayLines,
  overlayTextSchema,
  type OverlayTemplate,
  type VisualDraft,
  type VisualJob,
  type VisualJobSummary,
  type VisualProvider,
  type VisualProviderView,
  VISUAL_PROMPT_LIMITS,
} from "@ecom/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import { useEcomShops } from "./useEcomShops.js";
import { EcomDetailCard } from "./EcomDetailCard.js";
import { EcomVideoCard } from "./EcomVideoCard.js";
import { DraftBanner, useVisualDraft } from "./EcomVisualDraft.js";
import { LedgerCard, statusText, styleLabel } from "./EcomVisualLedger.js";
import { SettingsCard } from "./EcomVisualSettings.js";
import {
  checkSourceFile,
  type Message,
  MessageLine,
  NO_SHOP,
  progressKind,
  readAsDataUrl,
  useVisualImage,
} from "./visualShared.js";
import { visualText, type VisualText } from "./visualText.js";

export function EcomVisualPanel() {
  const { locale } = useZCodeIntl();
  const t = visualText(locale);
  const bridge = getEcomShopsBridge();
  const [providers, setProviders] = useState<VisualProviderView[] | null>(null);
  const [mode, setMode] = useState<"main" | "detail" | "video">("main");
  const { draft, dismiss } = useVisualDraft();
  const [applied, setApplied] = useState<VisualDraft | null>(null);
  const [ledger, setLedger] = useState<{ jobs: VisualJob[]; summary: VisualJobSummary } | null>(
    null,
  );

  const reload = useCallback(async () => {
    if (!bridge) return;
    const [p, j] = await Promise.all([bridge.visualProviders(), bridge.visualJobs()]);
    if (p.ok) setProviders(p.value);
    if (j.ok) setLedger(j.value);
  }, [bridge]);
  useEffect(() => {
    void reload();
  }, [reload]);

  if (!bridge) return null;

  return (
    <div className="flex flex-col gap-4" data-testid="ecom-visual">
      {draft ? (
        <DraftBanner
          t={t}
          draft={draft}
          onApply={() => {
            setMode(draft.kind);
            setApplied(draft);
            dismiss(draft.id);
          }}
          onIgnore={() => dismiss(draft.id)}
        />
      ) : null}
      <SettingsCard
        t={t}
        providers={providers}
        onChange={setProviders}
        onRouteChange={() => void reload()}
      />
      <div className="flex gap-2" role="tablist" data-testid="ecom-visual-mode">
        {(["main", "detail", "video"] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            data-testid={`ecom-visual-mode-${id}`}
            onClick={() => setMode(id)}
            className={cn(
              "rounded-lg border px-3 py-1 text-ui-sm",
              mode === id
                ? "border-[var(--ecom-accent)] bg-[var(--ecom-accent)]/10 text-foreground"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {id === "main" ? t.modeMain : id === "detail" ? t.modeDetail : t.modeVideo}
          </button>
        ))}
      </div>
      {/* 两张卡片都保持挂载，切换时填好的内容不丢。 */}
      <div className={mode === "main" ? "" : "hidden"}>
        <GenerateCard
          t={t}
          providers={providers}
          draft={applied?.kind === "main" ? applied : null}
          onFinished={() => void reload()}
        />
      </div>
      <div className={mode === "detail" ? "" : "hidden"}>
        <EcomDetailCard
          t={t}
          providers={providers}
          draft={applied?.kind === "detail" ? applied : null}
          onFinished={() => void reload()}
        />
      </div>
      <div className={mode === "video" ? "" : "hidden"}>
        <EcomVideoCard
          t={t}
          providers={providers}
          draft={applied?.kind === "video" ? applied : null}
          onFinished={() => void reload()}
        />
      </div>
      <LedgerCard t={t} ledger={ledger} onRefresh={() => void reload()} />
    </div>
  );
}

function GenerateCard({
  t,
  providers,
  draft,
  onFinished,
}: {
  t: VisualText;
  providers: VisualProviderView[] | null;
  draft: Extract<VisualDraft, { kind: "main" }> | null;
  onFinished: () => void;
}) {
  const bridge = getEcomShopsBridge();
  const { items: shops } = useEcomShops();
  const [shopId, setShopId] = useState(NO_SHOP);
  const [source, setSource] = useState<{ name: string; url: string } | null>(null);
  const [product, setProduct] = useState("");
  const [styles, setStyles] = useState<string[]>(["white"]);
  const [perStyle, setPerStyle] = useState(1);
  const [extra, setExtra] = useState("");
  const [template, setTemplate] = useState<OverlayTemplate>("none");
  const [title, setTitle] = useState("");
  const [points, setPoints] = useState(["", "", ""]);
  const [price, setPrice] = useState("");
  const [priceLabel, setPriceLabel] = useState("到手价");
  const [badge, setBadge] = useState("");
  const [message, setMessage] = useState<Message>(null);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [jobs, setJobs] = useState<VisualJob[]>([]);
  const usable = (providers ?? []).filter((p) => p.available);
  const [picked, setPicked] = useState<VisualProvider | null>(null);

  // AI 草稿（M4-8）：用户点了「填进表单」才填；商品图仍由用户上传。
  useEffect(() => {
    if (!draft) return;
    if (draft.shopId) setShopId(draft.shopId);
    setProduct(draft.product);
    setStyles(draft.styles);
    setPerStyle(draft.perStyle);
    setExtra(draft.extra);
    const overlay = draft.overlay;
    setTemplate(overlay?.template ?? "none");
    if (overlay) {
      setTitle(overlay.title);
      setPoints([0, 1, 2].map((i) => overlay.sellingPoints[i] ?? ""));
      setPrice(overlay.price);
      setPriceLabel(overlay.priceLabel);
      setBadge(overlay.badge);
    }
    setMessage(null);
  }, [draft]);
  // 没手动选过：默认第一家已填 Key 的，都没填就第一家。
  const provider =
    usable.find((p) => p.provider === picked) ?? usable.find((p) => p.ready) ?? usable[0] ?? null;

  const overlay = useMemo(
    () =>
      overlayTextSchema.safeParse({
        template,
        title,
        sellingPoints: points.map((p) => p.trim()).filter(Boolean),
        price,
        priceLabel,
        badge,
      }),
    [template, title, points, price, priceLabel, badge],
  );

  useEffect(() => {
    if (!bridge) return;
    return bridge.onVisualProgress((progress) => {
      if (progressKind(progress) !== "main_image") return;
      setBatchId(progress.batchId);
      if (progress.kind === "job" && progress.job) {
        const job = progress.job;
        setJobs((list) =>
          list.some((j) => j.id === job.id)
            ? list.map((j) => (j.id === job.id ? job : j))
            : [...list, job],
        );
      }
    });
  }, [bridge]);

  if (!bridge) return null;
  const images = styles.length * perStyle;
  const unit = provider?.settings.pricePerImage ?? null;
  const cost = unit === null ? null : (Math.round(unit * images * 100) / 100).toFixed(2);
  const promptMax = provider ? VISUAL_PROMPT_LIMITS[provider.provider] : undefined;
  const promptTooLong =
    promptMax !== undefined &&
    MAIN_IMAGE_STYLES.filter((s) => styles.includes(s.id)).some(
      (style) => [...buildMainImagePrompt({ style, product, extra })].length > promptMax,
    );
  const blocker = !provider?.ready
    ? t.needKey
    : !source
      ? t.needSource
      : styles.length === 0
        ? t.needStyle
        : promptTooLong && promptMax !== undefined
          ? t.promptTooLong(promptMax)
          : !overlay.success
            ? (overlay.error.issues[0]?.message ?? "")
            : null;

  async function pick(file: File | undefined) {
    setMessage(null);
    if (!file) return;
    const problem = checkSourceFile(t, file);
    if (problem) {
      setMessage({ ok: false, text: problem });
      return;
    }
    setSource({ name: file.name, url: await readAsDataUrl(file) });
  }

  async function generate() {
    if (!bridge || !source || !overlay.success || !provider) return;
    setRunning(true);
    setMessage(null);
    setJobs([]);
    try {
      const result = await bridge.visualGenerate({
        provider: provider.provider,
        shopId: shopId === NO_SHOP ? null : shopId,
        sourceImage: source.url,
        product,
        styles,
        perStyle,
        extra,
        overlay: overlay.data,
      });
      if (result.ok) setJobs(result.value.jobs);
      else setMessage({ ok: false, text: result.message });
    } finally {
      setRunning(false);
      setBatchId(null);
      onFinished();
    }
  }

  const lines = overlay.success ? overlayLines(overlay.data) : [];

  return (
    <section
      className="rounded-xl border border-border bg-card p-4"
      data-testid="ecom-visual-generate"
    >
      <h3 className="text-ui-base font-semibold text-foreground">{t.generateTitle}</h3>
      <p className="mt-1 text-ui-xs text-muted-foreground">{t.generateHint}</p>

      <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-[200px_1fr]">
        <div className="flex w-full max-w-[200px] flex-col gap-2">
          <div className="text-ui-xs text-muted-foreground">{t.source}</div>
          <label
            className="flex aspect-square cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-border bg-muted/40 text-ui-xs text-muted-foreground hover:bg-muted"
            data-testid="ecom-visual-source"
          >
            {source ? (
              <img src={source.url} alt={source.name} className="h-full w-full object-contain" />
            ) : (
              <span>{t.sourcePick}</span>
            )}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              data-testid="ecom-visual-source-input"
              onChange={(event) => void pick(event.target.files?.[0])}
            />
          </label>
          <p className="text-ui-xs text-muted-foreground">{t.sourceHint}</p>
        </div>

        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.provider}
              <Select
                value={provider?.provider ?? ""}
                onValueChange={(v) => setPicked(v as VisualProvider)}
                disabled={running}
              >
                <SelectTrigger className="w-full" data-testid="ecom-visual-provider-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {usable.map((p) => (
                    <SelectItem key={p.provider} value={p.provider}>
                      {p.ready ? p.label : `${p.label}（${t.keyNone}）`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.shop}
              <Select value={shopId} onValueChange={setShopId}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_SHOP}>{t.shopNone}</SelectItem>
                  {(shops ?? []).map((s) => (
                    <SelectItem key={s.shop.id} value={s.shop.id}>
                      {s.shop.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.product}
              <Input
                maxLength={40}
                value={product}
                onChange={(event) => setProduct(event.target.value)}
                data-testid="ecom-visual-product"
              />
            </label>
          </div>

          <div>
            <div className="text-ui-xs text-muted-foreground">{t.styles}</div>
            <div className="mt-1 flex flex-wrap gap-2">
              {MAIN_IMAGE_STYLES.map((style) => {
                const on = styles.includes(style.id);
                return (
                  <button
                    key={style.id}
                    type="button"
                    aria-pressed={on}
                    data-testid={`ecom-visual-style-${style.id}`}
                    onClick={() =>
                      setStyles((list) =>
                        on ? list.filter((id) => id !== style.id) : [...list, style.id],
                      )
                    }
                    className={cn(
                      "rounded-lg border px-3 py-1 text-ui-sm",
                      on
                        ? "border-[var(--ecom-accent)] bg-[var(--ecom-accent)]/10 text-foreground"
                        : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {style.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 md:grid-cols-[140px_1fr]">
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.perStyle}
              <Select value={String(perStyle)} onValueChange={(v) => setPerStyle(Number(v))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.extra}
              <Input
                maxLength={200}
                placeholder={t.extraPlaceholder}
                value={extra}
                onChange={(event) => setExtra(event.target.value)}
                data-testid="ecom-visual-extra"
              />
              {promptTooLong && promptMax !== undefined ? (
                <span className="text-destructive" data-testid="ecom-visual-prompt-error">
                  {t.promptTooLong(promptMax)}
                </span>
              ) : null}
            </label>
          </div>

          <div className="rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-ui-sm font-medium text-foreground">{t.overlayTitle}</div>
              <Select value={template} onValueChange={(v) => setTemplate(v as OverlayTemplate)}>
                <SelectTrigger className="w-64" data-testid="ecom-visual-template">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OVERLAY_TEMPLATES.map((id) => (
                    <SelectItem key={id} value={id}>
                      {OVERLAY_TEMPLATE_LABELS[id]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {template !== "none" ? (
              <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
                {template === "bottom-bar" ? (
                  <>
                    <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground md:col-span-2">
                      {t.title}
                      <Input
                        maxLength={16}
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        data-testid="ecom-visual-title"
                      />
                    </label>
                    <div className="flex flex-col gap-1 text-ui-xs text-muted-foreground md:col-span-2">
                      {t.sellingPoints}
                      <div className="grid grid-cols-3 gap-2">
                        {points.map((point, index) => (
                          <Input
                            key={index}
                            maxLength={12}
                            value={point}
                            onChange={(event) =>
                              setPoints((list) =>
                                list.map((p, i) => (i === index ? event.target.value : p)),
                              )
                            }
                          />
                        ))}
                      </div>
                    </div>
                  </>
                ) : null}
                <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
                  {t.priceText}
                  <Input
                    inputMode="decimal"
                    maxLength={9}
                    value={price}
                    onChange={(event) => setPrice(event.target.value)}
                    data-testid="ecom-visual-price"
                  />
                </label>
                <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
                  {t.priceLabel}
                  <Input
                    maxLength={6}
                    value={priceLabel}
                    onChange={(event) => setPriceLabel(event.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
                  {t.badge}
                  <Input
                    maxLength={6}
                    value={badge}
                    onChange={(event) => setBadge(event.target.value)}
                  />
                </label>
                <div className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
                  {t.overlayPreview}
                  <div className="flex flex-wrap gap-1" data-testid="ecom-visual-lines">
                    {lines.map((line, index) => (
                      <span
                        key={index}
                        className="rounded-lg bg-muted px-2 py-0.5 text-ui-xs text-foreground"
                      >
                        {line}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
            {template !== "none" && !overlay.success ? (
              <p
                className="mt-2 text-ui-xs text-destructive"
                data-testid="ecom-visual-overlay-error"
              >
                {overlay.error.issues[0]?.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              className="rounded-lg"
              disabled={running || blocker !== null}
              onClick={() => void generate()}
              data-testid="ecom-visual-generate-button"
            >
              {t.generate}
            </Button>
            {running ? (
              <Button
                variant="outline"
                className="rounded-lg"
                disabled={!batchId}
                onClick={() => batchId && void bridge.visualCancel(batchId)}
              >
                {t.cancel}
              </Button>
            ) : null}
            <span className="text-ui-xs text-muted-foreground">
              {running ? t.generating : (blocker ?? t.estimate(images, cost))}
            </span>
          </div>
          <MessageLine message={message} />
        </div>
      </div>

      {jobs.length > 0 ? <Results t={t} jobs={jobs} /> : null}
    </section>
  );
}

function Results({ t, jobs }: { t: VisualText; jobs: VisualJob[] }) {
  return (
    <div className="mt-4 border-t border-border pt-3" data-testid="ecom-visual-results">
      <div className="text-ui-sm font-medium text-foreground">{t.resultsTitle}</div>
      <div className="mt-2 flex flex-col gap-3">
        {jobs.map((job) => (
          <div key={job.id}>
            <div className="flex flex-wrap items-center gap-2 text-ui-xs text-muted-foreground">
              <span className="font-medium text-foreground">{styleLabel(job.style)}</span>
              <span>{statusText(t, job.status)}</span>
              {job.errorMessage ? (
                <span className="text-destructive">{job.errorMessage}</span>
              ) : null}
            </div>
            <div className="mt-1 grid grid-cols-2 gap-2 md:grid-cols-4">
              {job.outputs.map((file) => (
                <OutputImage key={file} t={t} file={file} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function OutputImage({ t, file }: { t: VisualText; file: string }) {
  const bridge = getEcomShopsBridge();
  const url = useVisualImage(file);
  return (
    <div className="flex flex-col gap-1">
      <div className="aspect-square overflow-hidden rounded-lg border border-border bg-muted/40">
        {url ? <img src={url} alt="" className="h-full w-full object-contain" /> : null}
      </div>
      <button
        type="button"
        className="text-left text-ui-xs text-muted-foreground hover:text-foreground"
        onClick={() => void bridge?.visualShowFile(file)}
      >
        {t.showFile}
      </button>
    </div>
  );
}
