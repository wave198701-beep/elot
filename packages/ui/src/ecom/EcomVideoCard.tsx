// EcomPilot：商品短视频（M4-7）。一张商品图做首帧，选镜头、时长、清晰度，提交图生视频任务，
// 等待期间显示任务编号和已等时间；完成后可直接播放、在文件夹中显示。取消只是不再等（服务商可能仍会计费）。
import {
  estimateVideoCost,
  type VideoResolution,
  VIDEO_DURATIONS,
  VIDEO_MOTIONS,
  VIDEO_RESOLUTIONS,
  type VisualDraft,
  type VisualJob,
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

const elapsedText = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)} 分 ${String(s % 60).padStart(2, "0")} 秒`;
};

export function EcomVideoCard({
  t,
  providers,
  draft,
  onFinished,
}: {
  t: VisualText;
  providers: VisualProviderView[] | null;
  draft: Extract<VisualDraft, { kind: "video" }> | null;
  onFinished: () => void;
}) {
  const bridge = getEcomShopsBridge();
  const { items: shops } = useEcomShops();
  const [shopId, setShopId] = useState(NO_SHOP);
  const [source, setSource] = useState<{ name: string; url: string } | null>(null);
  const [product, setProduct] = useState("");
  const [motion, setMotion] = useState("turntable");
  const [duration, setDuration] = useState<number>(10);
  const [resolution, setResolution] = useState<VideoResolution>("1080p");
  const [extra, setExtra] = useState("");
  const [picked, setPicked] = useState<VisualProvider | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [batchId, setBatchId] = useState<string | null>(null);
  const [job, setJob] = useState<VisualJob | null>(null);

  useEffect(() => {
    if (!bridge) return;
    return bridge.onVisualProgress((progress) => {
      if (progressKind(progress) !== "video") return;
      setBatchId(progress.batchId);
      if (progress.kind === "job" && progress.job) setJob(progress.job);
    });
  }, [bridge]);

  // AI 草稿（M4-8）：只填表单；正在生成的那一条照常跑完（它用的是提交时的设置）。
  useEffect(() => {
    if (!draft) return;
    if (draft.shopId) setShopId(draft.shopId);
    setProduct(draft.product);
    setMotion(draft.motion);
    setDuration(draft.duration);
    setResolution(draft.resolution);
    setExtra(draft.extra);
    setMessage(null);
  }, [draft]);

  useEffect(() => {
    if (startedAt === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);

  if (!bridge) return null;
  const usable = (providers ?? []).filter((p) => p.available && p.videoAvailable);
  const provider =
    usable.find((p) => p.provider === picked) ?? usable.find((p) => p.ready) ?? usable[0] ?? null;
  const running = startedAt !== null;
  const unit = provider?.settings.pricePerSecond ?? null;
  const cost = estimateVideoCost(unit, duration);
  const blocker = !provider
    ? t.videoNoProvider
    : !provider.ready
      ? t.needKey
      : !source
        ? t.needSource
        : motion === "free" && !extra.trim()
          ? t.videoNeedExtra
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
    if (!bridge || !source || !provider) return;
    setMessage(null);
    setJob(null);
    setStartedAt(Date.now());
    setNow(Date.now());
    try {
      const result = await bridge.visualVideoGenerate({
        provider: provider.provider,
        shopId: shopId === NO_SHOP ? null : shopId,
        sourceImage: source.url,
        product,
        motion,
        extra,
        duration,
        resolution,
      });
      if (result.ok) setJob(result.value.jobs[0] ?? null);
      else setMessage({ ok: false, text: result.message });
    } finally {
      setStartedAt(null);
      setBatchId(null);
      onFinished();
    }
  }

  const video = job?.status === "succeeded" ? (job.outputs[0] ?? null) : null;

  return (
    <section className="rounded-xl border border-border bg-card p-4" data-testid="ecom-video">
      <h3 className="text-ui-base font-semibold text-foreground">{t.videoTitle}</h3>
      <p className="mt-1 text-ui-xs text-muted-foreground">{t.videoHint}</p>

      <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-[200px_1fr]">
        <div className="flex w-full max-w-[200px] flex-col gap-2">
          <div className="text-ui-xs text-muted-foreground">{t.source}</div>
          <label
            className="flex aspect-square cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-border bg-muted/40 text-ui-xs text-muted-foreground hover:bg-muted"
            data-testid="ecom-video-source"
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
              data-testid="ecom-video-source-input"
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
                <SelectTrigger className="w-full" data-testid="ecom-video-provider-select">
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
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground md:col-span-2">
              {t.product}
              <Input
                maxLength={40}
                value={product}
                onChange={(event) => setProduct(event.target.value)}
                data-testid="ecom-video-product"
              />
            </label>
          </div>

          <div>
            <div className="text-ui-xs text-muted-foreground">{t.videoMotion}</div>
            <div className="mt-1 flex flex-wrap gap-2">
              {VIDEO_MOTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={motion === item.id}
                  data-testid={`ecom-video-motion-${item.id}`}
                  disabled={running}
                  onClick={() => setMotion(item.id)}
                  className={cn(
                    "rounded-lg border px-3 py-1 text-ui-sm",
                    motion === item.id
                      ? "border-[var(--ecom-accent)] bg-[var(--ecom-accent)]/10 text-foreground"
                      : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 md:max-w-[296px]">
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.videoDuration}
              <Select
                value={String(duration)}
                onValueChange={(v) => setDuration(Number(v))}
                disabled={running}
              >
                <SelectTrigger data-testid="ecom-video-duration">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VIDEO_DURATIONS.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {t.videoSeconds(n)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.videoResolution}
              <Select
                value={resolution}
                onValueChange={(v) => setResolution(v as VideoResolution)}
                disabled={running}
              >
                <SelectTrigger data-testid="ecom-video-resolution">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VIDEO_RESOLUTIONS.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r.toUpperCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          </div>

          <label className="flex flex-col gap-1 text-ui-xs text-muted-foreground">
            {t.videoExtra}
            <Input
              maxLength={200}
              placeholder={t.videoExtraPlaceholder}
              value={extra}
              onChange={(event) => setExtra(event.target.value)}
              data-testid="ecom-video-extra"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              className="rounded-lg"
              disabled={running || blocker !== null}
              data-testid="ecom-video-generate"
              onClick={() => void generate()}
            >
              {t.videoGenerate}
            </Button>
            {running ? (
              <Button
                variant="outline"
                className="rounded-lg"
                disabled={!batchId}
                title={t.videoCancelHint}
                onClick={() => batchId && void bridge.visualCancel(batchId)}
              >
                {t.cancel}
              </Button>
            ) : null}
            <span className="text-ui-xs text-muted-foreground" data-testid="ecom-video-status">
              {running
                ? t.videoWaiting(job?.requestId ?? null, elapsedText(now - (startedAt ?? now)))
                : (blocker ?? t.videoEstimate(duration, cost === null ? null : cost.toFixed(2)))}
            </span>
          </div>
          {running ? <p className="text-ui-xs text-muted-foreground">{t.videoCancelHint}</p> : null}
          <MessageLine message={message} />
          {job && !running && job.status === "failed" ? (
            <p className="text-ui-xs text-destructive" data-testid="ecom-video-error">
              {job.errorMessage}
            </p>
          ) : null}
        </div>
      </div>

      {video && job ? <VideoResult t={t} file={video} seconds={job.produced} /> : null}
    </section>
  );
}

function VideoResult({ t, file, seconds }: { t: VisualText; file: string; seconds: number }) {
  const bridge = getEcomShopsBridge();
  const url = useVisualImage(file);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return;
    let made: string | null = null;
    let alive = true;
    void fetch(url)
      .then((response) => response.blob())
      .then((blob) => {
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setBlobUrl(made);
      });
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [url]);
  return (
    <div className="mt-4 border-t border-border pt-3" data-testid="ecom-video-result">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-ui-xs text-foreground">{t.videoDone(seconds)}</span>
        <Button
          variant="outline"
          size="sm"
          className="rounded-lg"
          onClick={() => void bridge?.visualShowFile(file)}
        >
          {t.showFile}
        </Button>
      </div>
      {blobUrl ? (
        <video
          src={blobUrl}
          controls
          className="mt-2 max-h-[420px] w-full max-w-[420px] rounded-lg border border-border bg-black"
          data-testid="ecom-video-player"
        />
      ) : null}
    </div>
  );
}
