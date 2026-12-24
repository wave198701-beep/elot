// EcomPilot：详情页长图（M4-6）。每个卖点一屏：先让模型出画面（每屏一张、一条账单，可单屏重做），
// 再由主进程在本机把画面、标题、说明排成 750 宽的屏并拼成长图（不调模型、不花钱）。
// M4-13：生成时每屏单独显示「排队中 / 生成中 / 已生成 / 失败」，哪屏好了就先显示哪屏。
import {
  DETAIL_MAX_SECTIONS,
  DETAIL_SOURCE_IMAGE,
  DETAIL_THEME_LABELS,
  DETAIL_THEMES,
  type DetailComposeResult,
  type DetailTheme,
  MAIN_IMAGE_STYLES,
  type VisualDraft,
  type VisualProvider,
  type VisualProviderView,
} from "@ecom/core";
import { useEffect, useState } from "react";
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
import { getEcomShopsBridge } from "./shopsBridge.js";
import { useEcomShops } from "./useEcomShops.js";
import {
  checkSourceFile,
  type Message,
  MessageLine,
  NO_SHOP,
  progressKind,
  readAsDataUrl,
  useVisualImage,
} from "./visualShared.js";
import type { VisualText } from "./visualText.js";

interface Section {
  key: string;
  title: string;
  text: string;
  /** 风格编号，或 DETAIL_SOURCE_IMAGE（用原图）。 */
  style: string;
  /** 已生成的画面（出图目录里的文件）。 */
  image: string | null;
  error: string | null;
}

let nextKey = 0;
const newSection = (style: string): Section => ({
  key: `s${++nextKey}`,
  title: "",
  text: "",
  style,
  image: null,
  error: null,
});

const needsImage = (s: Section) => s.style !== DETAIL_SOURCE_IMAGE && !s.image;

/** 这一轮生成里每屏的进度：只在生成期间有。 */
type ScreenState = "queued" | "running";

export function EcomDetailCard({
  t,
  providers,
  draft,
  onFinished,
}: {
  t: VisualText;
  providers: VisualProviderView[] | null;
  draft: Extract<VisualDraft, { kind: "detail" }> | null;
  onFinished: () => void;
}) {
  const bridge = getEcomShopsBridge();
  const { items: shops } = useEcomShops();
  const [shopId, setShopId] = useState(NO_SHOP);
  const [source, setSource] = useState<{ name: string; url: string } | null>(null);
  const [product, setProduct] = useState("");
  const [sections, setSections] = useState<Section[]>(() => [
    newSection("studio"),
    newSection("home"),
    newSection("outdoor"),
  ]);
  const [theme, setTheme] = useState<DetailTheme>("light");
  const [picked, setPicked] = useState<VisualProvider | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [running, setRunning] = useState<{ total: number; done: number } | null>(null);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [composed, setComposed] = useState<DetailComposeResult | null>(null);
  const [screenStates, setScreenStates] = useState<Record<string, ScreenState>>({});

  // AI 草稿（M4-8）：换成草稿里的屏，已生成的画面不保留。
  useEffect(() => {
    if (!draft) return;
    if (draft.shopId) setShopId(draft.shopId);
    setProduct(draft.product);
    setTheme(draft.theme);
    setSections(
      draft.sections.map((s) => ({ ...newSection(s.style), title: s.title, text: s.text })),
    );
    setComposed(null);
    setMessage(null);
  }, [draft]);

  useEffect(() => {
    if (!bridge) return;
    return bridge.onVisualProgress((progress) => {
      if (progressKind(progress) !== "detail_screen") return;
      setBatchId(progress.batchId);
      const job = progress.kind === "job" ? progress.job : undefined;
      if (!job) return;
      const key = progress.screenKey;
      if (job.status === "running") {
        if (key) setScreenStates((states) => ({ ...states, [key]: "running" }));
        return;
      }
      setRunning((r) => (r ? { ...r, done: r.done + 1 } : r));
      if (!key) return;
      // 这一屏结束了：马上显示画面或失败原因，不等整批完。
      setScreenStates((states) => {
        const { [key]: _done, ...rest } = states;
        return rest;
      });
      const image = job.status === "succeeded" ? (job.outputs[0] ?? null) : null;
      setSections((list) =>
        list.map((s) =>
          s.key !== key
            ? s
            : image
              ? { ...s, image, error: null }
              : { ...s, error: job.errorMessage ?? t.detailScreenFailed },
        ),
      );
    });
  }, [bridge, t]);

  if (!bridge) return null;
  const usable = (providers ?? []).filter((p) => p.available);
  const provider =
    usable.find((p) => p.provider === picked) ?? usable.find((p) => p.ready) ?? usable[0] ?? null;

  const update = (key: string, patch: Partial<Section>) => {
    setComposed(null);
    setSections((list) => list.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  };
  const move = (index: number, delta: number) => {
    setComposed(null);
    setSections((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + delta, 0, item!);
      return next;
    });
  };

  const missing = sections.filter(needsImage);
  const unit = provider?.settings.pricePerImage ?? null;
  const cost = unit === null ? null : (Math.round(unit * missing.length * 100) / 100).toFixed(2);
  const untitled = sections.findIndex((s) => !s.title.trim());
  const busy = running !== null || composing;
  const generateBlocker = (targets: Section[]): string | null => {
    if (!provider?.ready) return t.needKey;
    if (!source) return t.detailNotUploaded;
    const bad = targets.find((s) => !s.title.trim());
    if (bad) return t.detailNeedTitle(sections.indexOf(bad) + 1);
    return null;
  };
  const composeBlocker =
    untitled >= 0
      ? t.detailNeedTitle(untitled + 1)
      : missing.length > 0
        ? t.detailNeedImages
        : sections.some((s) => s.style === DETAIL_SOURCE_IMAGE) && !source
          ? t.detailNotUploaded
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
    setComposed(null);
  }

  async function generate(targets: Section[]) {
    if (!bridge || !source || !provider || targets.length === 0) return;
    setMessage(null);
    setComposed(null);
    setRunning({ total: targets.length, done: 0 });
    const keys = new Set(targets.map((s) => s.key));
    setSections((list) => list.map((s) => (keys.has(s.key) ? { ...s, error: null } : s)));
    setScreenStates(Object.fromEntries(targets.map((s) => [s.key, "queued" as const])));
    try {
      const result = await bridge.visualDetailGenerate({
        provider: provider.provider,
        shopId: shopId === NO_SHOP ? null : shopId,
        sourceImage: source.url,
        product,
        sections: targets.map((s) => ({
          key: s.key,
          title: s.title,
          text: s.text,
          style: s.style,
        })),
      });
      if (!result.ok) {
        setMessage({ ok: false, text: result.message });
        return;
      }
      const byKey = new Map(result.value.screens.map((s) => [s.key, s]));
      setSections((list) =>
        list.map((s) => {
          const screen = byKey.get(s.key);
          if (!screen) return s;
          return screen.image
            ? { ...s, image: screen.image, error: null }
            : { ...s, error: screen.errorMessage };
        }),
      );
    } finally {
      setRunning(null);
      setBatchId(null);
      setScreenStates({});
      onFinished();
    }
  }

  async function compose() {
    if (!bridge) return;
    setMessage(null);
    setComposing(true);
    try {
      const result = await bridge.visualDetailCompose({
        shopId: shopId === NO_SHOP ? null : shopId,
        theme,
        sourceImage: source?.url ?? null,
        sections: sections.map((s) => ({
          title: s.title,
          text: s.text,
          image: s.style === DETAIL_SOURCE_IMAGE ? DETAIL_SOURCE_IMAGE : (s.image ?? ""),
        })),
      });
      if (result.ok) setComposed(result.value);
      else setMessage({ ok: false, text: result.message });
    } finally {
      setComposing(false);
    }
  }

  const allBlocker = missing.length > 0 ? generateBlocker(missing) : null;

  return (
    <section className="rounded-xl border border-border bg-card p-4" data-testid="ecom-detail">
      <h3 className="text-ui-base font-semibold text-foreground">{t.detailTitle}</h3>
      <p className="mt-1 text-ui-xs text-muted-foreground">{t.detailHint}</p>

      <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-[200px_1fr]">
        <div className="flex w-full max-w-[200px] flex-col gap-2">
          <div className="text-ui-xs text-muted-foreground">{t.source}</div>
          <label
            className="flex aspect-square cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-border bg-muted/40 text-ui-xs text-muted-foreground hover:bg-muted"
            data-testid="ecom-detail-source"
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
              data-testid="ecom-detail-source-input"
              onChange={(event) => void pick(event.target.files?.[0])}
            />
          </label>
          <p className="text-ui-xs text-muted-foreground">{t.sourceHint}</p>
        </div>

        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.provider}
              <Select
                value={provider?.provider ?? ""}
                onValueChange={(v) => setPicked(v as VisualProvider)}
                disabled={busy}
              >
                <SelectTrigger className="w-full" data-testid="ecom-detail-provider-select">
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
                data-testid="ecom-detail-product"
              />
            </label>
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.detailTheme}
              <Select
                value={theme}
                onValueChange={(v) => {
                  setTheme(v as DetailTheme);
                  setComposed(null);
                }}
              >
                <SelectTrigger className="w-full" data-testid="ecom-detail-theme">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DETAIL_THEMES.map((id) => (
                    <SelectItem key={id} value={id}>
                      {DETAIL_THEME_LABELS[id]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {sections.map((section, index) => (
          <SectionRow
            key={section.key}
            t={t}
            index={index}
            count={sections.length}
            section={section}
            state={screenStates[section.key] ?? null}
            sourceUrl={source?.url ?? null}
            busy={busy}
            oneBlocker={generateBlocker([section])}
            onChange={(patch) => update(section.key, patch)}
            onMove={(delta) => move(index, delta)}
            onRemove={() => {
              setComposed(null);
              setSections((list) => list.filter((s) => s.key !== section.key));
            }}
            onGenerate={() => void generate([section])}
          />
        ))}
        {sections.length < DETAIL_MAX_SECTIONS ? (
          <div>
            <Button
              variant="outline"
              size="sm"
              className="rounded-lg"
              disabled={busy}
              data-testid="ecom-detail-add"
              onClick={() => setSections((list) => [...list, newSection("white")])}
            >
              {t.detailAdd}
            </Button>
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-3">
        <Button
          className="rounded-lg"
          disabled={busy || missing.length === 0 || allBlocker !== null}
          data-testid="ecom-detail-generate"
          onClick={() => void generate(missing)}
        >
          {t.detailGenerateMissing}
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
        <Button
          variant="outline"
          className="rounded-lg"
          disabled={busy || composeBlocker !== null}
          data-testid="ecom-detail-compose"
          onClick={() => void compose()}
        >
          {t.detailCompose}
        </Button>
        <span className="text-ui-xs text-muted-foreground" data-testid="ecom-detail-status">
          {running
            ? t.detailRunning(running.done, running.total)
            : composing
              ? t.detailComposing
              : (allBlocker ?? composeBlocker ?? t.detailEstimate(missing.length, cost))}
        </span>
      </div>
      <MessageLine message={message} />
      {composed ? <Composed t={t} result={composed} /> : null}
    </section>
  );
}

function SectionRow({
  t,
  index,
  count,
  section,
  state,
  sourceUrl,
  busy,
  oneBlocker,
  onChange,
  onMove,
  onRemove,
  onGenerate,
}: {
  t: VisualText;
  index: number;
  count: number;
  section: Section;
  state: ScreenState | null;
  sourceUrl: string | null;
  busy: boolean;
  oneBlocker: string | null;
  onChange: (patch: Partial<Section>) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
  onGenerate: () => void;
}) {
  const generated = useVisualImage(section.image);
  const useSource = section.style === DETAIL_SOURCE_IMAGE;
  const preview = useSource ? sourceUrl : generated;
  const badge: { text: string; tone: string } | null =
    state === "running"
      ? { text: t.detailScreenRunning, tone: "bg-primary/10 text-primary" }
      : state === "queued"
        ? { text: t.detailScreenQueued, tone: "bg-muted text-muted-foreground" }
        : useSource
          ? null
          : section.error
            ? { text: t.detailScreenFailed, tone: "bg-destructive/10 text-destructive" }
            : section.image
              ? { text: t.detailScreenDone, tone: "bg-muted text-foreground" }
              : null;
  return (
    <div
      className="rounded-lg border border-border p-3"
      data-testid={`ecom-detail-section-${index + 1}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="text-ui-sm font-medium text-foreground">{t.detailScreen(index + 1)}</div>
          {badge ? (
            <span
              className={cn("rounded-lg px-2 py-0.5 text-ui-xs", badge.tone)}
              data-testid={`ecom-detail-state-${index + 1}`}
            >
              {badge.text}
            </span>
          ) : null}
        </div>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="rounded-lg"
            disabled={busy || index === 0}
            onClick={() => onMove(-1)}
          >
            {t.detailUp}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="rounded-lg"
            disabled={busy || index === count - 1}
            onClick={() => onMove(1)}
          >
            {t.detailDown}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="rounded-lg"
            disabled={busy || count === 1}
            onClick={onRemove}
          >
            {t.detailRemove}
          </Button>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-[120px_1fr]">
        <div className="flex aspect-square w-full max-w-[120px] items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40 text-ui-xs text-muted-foreground">
          {preview ? (
            <img src={preview} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="px-2 text-center">{t.detailNoImage}</span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_2fr]">
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.detailTitleLabel}
              <Input
                maxLength={12}
                value={section.title}
                onChange={(event) => onChange({ title: event.target.value })}
                data-testid={`ecom-detail-title-${index + 1}`}
              />
            </label>
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.detailTextLabel}
              <Input
                maxLength={40}
                value={section.text}
                onChange={(event) => onChange({ text: event.target.value })}
                data-testid={`ecom-detail-text-${index + 1}`}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-48 flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.detailStyleLabel}
              <Select
                value={section.style}
                disabled={busy}
                onValueChange={(v) => onChange({ style: v, image: null, error: null })}
              >
                <SelectTrigger className="w-full" data-testid={`ecom-detail-style-${index + 1}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={DETAIL_SOURCE_IMAGE}>{t.detailUseSource}</SelectItem>
                  {MAIN_IMAGE_STYLES.map((style) => (
                    <SelectItem key={style.id} value={style.id}>
                      {style.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            {useSource ? null : (
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg"
                disabled={busy || oneBlocker !== null}
                title={oneBlocker ?? undefined}
                data-testid={`ecom-detail-generate-${index + 1}`}
                onClick={onGenerate}
              >
                {section.image ? t.detailRegenerate : t.detailGenerateOne}
              </Button>
            )}
          </div>
          {section.error ? (
            <p className={cn("text-ui-xs text-destructive")}>{section.error}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Composed({ t, result }: { t: VisualText; result: DetailComposeResult }) {
  const bridge = getEcomShopsBridge();
  const url = useVisualImage(result.long);
  return (
    <div className="mt-4 border-t border-border pt-3" data-testid="ecom-detail-result">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-ui-xs text-foreground">
          {t.detailComposed(result.screens.length, result.height)}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="rounded-lg"
          onClick={() => void bridge?.visualShowFile(result.long)}
        >
          {t.detailShowLong}
        </Button>
      </div>
      <div className="mt-2 max-h-[520px] w-full max-w-[375px] overflow-y-auto rounded-lg border border-border">
        {url ? <img src={url} alt="" className="w-full" data-testid="ecom-detail-long" /> : null}
      </div>
    </div>
  );
}
