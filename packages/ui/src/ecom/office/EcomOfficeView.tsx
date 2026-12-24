// EcomPilot：「数字员工」页的 3D 办公室。画面只看不改：批准、立即执行都在下面原来的地方。
// 画面引擎在 engine/，用到时才加载；离开页面就全部释放，看不见时停止绘制。
import type { EmployeeId, EmployeesView } from "@ecom/core";
import { PRODUCT_DISPLAY_NAME } from "@ecom/core";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { useResolvedTheme } from "@/useTheme.js";
import { EcomEmployeeAvatar } from "../EcomEmployeeAvatar.js";
import type { Office, OfficeAnchor, OfficeStatus, OfficeStyle } from "./engine/index.js";
import {
  type OfficePerson,
  officeBoard,
  officePeople,
  pendingApprovals,
  placeTags,
} from "./officeState.js";
import { officeText } from "./officeText.js";
import { readOfficeStyle, saveOfficeStyle } from "./officePrefs.js";

const STYLES: readonly OfficeStyle[] = ["loft", "tower", "neon", "cloud", "moon"];

const DOT: Record<OfficeStatus, string> = {
  running: "bg-sky-500",
  waiting: "bg-amber-500",
  human: "bg-amber-500",
  failed: "bg-destructive",
  idle: "bg-emerald-500",
  request: "bg-emerald-500",
  off: "bg-muted-foreground/50",
};

type Camera = "home" | "outside" | "tour";

export function EcomOfficeView({
  view,
  locale,
  selected,
  onSelect,
  onOpenApprovals,
  fallback,
}: {
  view: EmployeesView;
  locale: string;
  selected: EmployeeId;
  onSelect(id: EmployeeId): void;
  onOpenApprovals(): void;
  /** 打不开 3D 时显示的内容（员工卡片）。 */
  fallback: ReactNode;
}) {
  const t = officeText(locale);
  const dark = useResolvedTheme("system") === "dark";
  const [style, setStyle] = useState<OfficeStyle>(readOfficeStyle);
  const [phase, setPhase] = useState<"loading" | "ready" | "noWebgl" | "lost">("loading");
  const [attempt, setAttempt] = useState(0);
  const [camera, setCamera] = useState<Camera>("home");
  const stage = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const office = useRef<Office | null>(null);
  const people = useMemo(() => officePeople(view, t), [view, t]);
  const waiting = pendingApprovals(view);

  // 引擎的回调只建一次，用 ref 拿最新的属性。
  const latest = useRef({ onSelect, onOpenApprovals, style, dark });
  latest.current = { onSelect, onOpenApprovals, style, dark };

  useEffect(() => {
    const host = stage.current;
    if (!host) return;
    let gone = false;
    let cleanup = () => {};
    setPhase("loading");
    setCamera("home");
    void import("./engine/index.js")
      .then(({ createOffice, hasWebgl2 }) => {
        if (gone) return;
        if (!hasWebgl2()) {
          setPhase("noWebgl");
          return;
        }
        const text = officeText(locale);
        // 每次都用新的画布：释放过的 WebGL 画布不能再用。
        const canvas = document.createElement("canvas");
        canvas.setAttribute("aria-hidden", "true");
        canvas.className = "absolute inset-0 size-full touch-none";
        host.prepend(canvas);
        const boxes = new Map<string, HTMLElement>();
        const engine = createOffice(canvas, {
          look: {
            style: latest.current.style,
            name: PRODUCT_DISPLAY_NAME,
            slogan: text.slogan,
          },
          dark: latest.current.dark,
          frozen: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          labels: {
            desk: text.desk,
            booth: text.booth,
            poster: { a: text.posterA, b: text.posterB },
          },
          onFrame: (anchors) => moveTags(tags.current, boxes, anchors, host.clientWidth),
          onLost: () => setPhase("lost"),
        });
        engine.resize(host.clientWidth, host.clientHeight);
        office.current = engine;

        let onScreen = true;
        const sync = () => (onScreen && !document.hidden ? engine.start() : engine.stop());
        const sizes = new ResizeObserver(() => {
          if (host.clientWidth && host.clientHeight)
            engine.resize(host.clientWidth, host.clientHeight);
        });
        sizes.observe(host);
        const seen = new IntersectionObserver((entries) => {
          onScreen = entries.at(-1)?.isIntersecting ?? true;
          sync();
        });
        seen.observe(host);
        document.addEventListener("visibilitychange", sync);

        let down: [number, number] | null = null;
        const at = (e: PointerEvent): [number, number] => {
          const r = canvas.getBoundingClientRect();
          return [e.clientX - r.left, e.clientY - r.top];
        };
        const onDown = (e: PointerEvent) => {
          down = e.button === 0 ? at(e) : null;
        };
        const onUp = (e: PointerEvent) => {
          const [x, y] = at(e);
          const click = down && Math.hypot(down[0] - x, down[1] - y) < 5;
          down = null;
          const hit = click ? engine.pick(x, y) : null;
          if (hit?.kind === "employee") latest.current.onSelect(hit.id as EmployeeId);
          else if (hit?.kind === "approvals") latest.current.onOpenApprovals();
        };
        // 滚轮默认滚动页面，按住 Ctrl（或触控板双指缩放）才缩放画面。
        const onWheel = (e: WheelEvent) => engine.setZoom(e.ctrlKey);
        canvas.addEventListener("pointerdown", onDown);
        canvas.addEventListener("pointerup", onUp);
        host.addEventListener("wheel", onWheel, { capture: true, passive: true });

        cleanup = () => {
          office.current = null;
          document.removeEventListener("visibilitychange", sync);
          host.removeEventListener("wheel", onWheel, { capture: true });
          sizes.disconnect();
          seen.disconnect();
          engine.dispose();
          canvas.remove();
        };
        setPhase("ready");
      })
      .catch((error: unknown) => {
        console.error("[ecom] 3D 办公室打不开", error);
        if (!gone) setPhase("noWebgl");
      });
    return () => {
      gone = true;
      cleanup();
    };
  }, [attempt, locale]);

  useEffect(() => {
    if (phase !== "ready") return;
    office.current?.setState({ people, paused: view.paused, board: officeBoard(view, people, t) });
  }, [phase, people, view, t]);
  useEffect(() => {
    office.current?.setLook({ style, name: PRODUCT_DISPLAY_NAME, slogan: t.slogan });
  }, [phase, style, t]);
  useEffect(() => office.current?.setDark(dark), [phase, dark]);
  useEffect(() => office.current?.select(selected), [phase, selected]);

  const go = (next: Camera) => {
    setCamera(next);
    if (next === "home") office.current?.home();
    else if (next === "outside") office.current?.outside();
    else office.current?.tour(() => setCamera("home"));
  };
  const pickPerson = (id: EmployeeId) => {
    onSelect(id);
    setCamera("home");
    office.current?.lookAt(id);
  };

  if (phase === "noWebgl" || phase === "lost")
    return (
      <div className="flex flex-col gap-3">
        <p
          role="status"
          className="flex flex-wrap items-center gap-2 text-ui-sm text-muted-foreground"
          data-testid="ecom-office-fallback"
        >
          {phase === "lost" ? t.lost : t.noWebgl}
          <Button size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>
            {t.retry}
          </Button>
        </p>
        {/* 重试时要有地方放画布 */}
        <div ref={stage} hidden />
        {fallback}
      </div>
    );

  return (
    <div className="flex flex-col gap-2" data-testid="ecom-office">
      <div
        ref={stage}
        data-testid="ecom-office-stage"
        className="relative h-[clamp(300px,50vh,620px)] overflow-hidden rounded-lg border border-border bg-muted"
      >
        {phase === "loading" ? (
          <p className="absolute inset-0 grid place-items-center text-ui-sm text-muted-foreground">
            {t.loading}
          </p>
        ) : null}
        <div
          ref={tags}
          aria-hidden
          className={cn("pointer-events-none absolute inset-0", camera !== "home" && "hidden")}
        >
          {people.map((p) => (
            <Tag key={p.id} person={p} active={p.id === selected} trial={t.trial} />
          ))}
        </div>
        <div className="absolute top-2 left-2 flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className={cn(
              "bg-card",
              waiting > 0 && "border-amber-500 text-amber-700 dark:text-amber-400",
            )}
            onClick={onOpenApprovals}
            data-testid="ecom-office-approvals"
          >
            {t.approvals(waiting)}
          </Button>
          {view.paused ? (
            <span
              className="rounded-md bg-card px-2 py-1 text-ui-xs text-foreground"
              data-testid="ecom-office-paused"
            >
              {t.paused}
            </span>
          ) : null}
        </div>
        <div className="absolute top-2 right-2 flex items-center gap-1.5">
          <Button size="sm" variant="outline" className="bg-card" onClick={() => go("home")}>
            {t.home}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="bg-card"
            aria-pressed={camera === "outside"}
            onClick={() => go("outside")}
          >
            {t.outside}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="bg-card"
            data-testid="ecom-office-tour"
            onClick={() => (camera === "tour" ? office.current?.stopTour() : go("tour"))}
          >
            {camera === "tour" ? t.stopTour : t.tour}
          </Button>
          <select
            aria-label={t.style}
            data-testid="ecom-office-style"
            value={style}
            onChange={(e) => {
              const next = e.target.value as OfficeStyle;
              setStyle(next);
              saveOfficeStyle(next);
            }}
            className="h-7 rounded-md border border-border bg-card px-2 text-ui-xs text-foreground"
          >
            {STYLES.map((id) => (
              <option key={id} value={id}>
                {t.styles[id]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <ul
        aria-label={t.people}
        className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
        data-testid="ecom-office-people"
      >
        {people.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              aria-pressed={p.id === selected}
              onClick={() => pickPerson(p.id)}
              title={p.detail || undefined}
              data-testid={`ecom-office-person-${p.id}`}
              data-status={p.status}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg border px-2 py-1 text-left transition-colors",
                p.id === selected
                  ? "border-[var(--ecom-accent)] bg-card-selected"
                  : "border-border bg-card hover:bg-hover",
              )}
            >
              <EcomEmployeeAvatar id={p.id} size={28} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-ui-xs font-medium text-foreground">
                  {p.name}
                </span>
                <span className="flex items-center gap-1 text-ui-xs text-muted-foreground">
                  <span className={cn("size-1.5 shrink-0 rounded-full", DOT[p.status])} />
                  <span className="truncate">{p.text}</span>
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-ui-xs text-muted-foreground">{t.zoomHint}</p>
    </div>
  );
}

function Tag({ person, active, trial }: { person: OfficePerson; active: boolean; trial: string }) {
  const quiet = person.status === "idle" || person.status === "off" || person.status === "request";
  return (
    <div
      data-tag={person.id}
      className={cn(
        "invisible absolute top-0 left-0 max-w-44 rounded-md border bg-card px-1.5 py-0.5 text-ui-xs shadow-sm",
        active ? "border-[var(--ecom-accent)]" : "border-border",
        person.status === "off" && "opacity-70",
      )}
    >
      <span className="flex items-center gap-1 whitespace-nowrap text-foreground">
        <span className={cn("size-1.5 shrink-0 rounded-full", DOT[person.status])} />
        <span className="font-medium">{person.name}</span>
        {person.trial ? <span className="text-muted-foreground">{trial}</span> : null}
      </span>
      {quiet ? null : (
        <span className="block truncate text-muted-foreground">
          {person.detail ? `${person.text} · ${person.detail}` : person.text}
          {person.status === "running" && person.waiting > 0 ? ` · +${person.waiting}` : ""}
        </span>
      )}
    </div>
  );
}

/** 每帧把名牌挪到人物头顶。直接改样式，不触发 React 重新渲染。 */
function moveTags(
  layer: HTMLElement | null,
  cache: Map<string, HTMLElement>,
  anchors: OfficeAnchor[],
  width: number,
) {
  if (!layer || layer.offsetParent === null) return;
  const boxes = [];
  for (const a of anchors) {
    let el = cache.get(a.id);
    if (!el?.isConnected) {
      el = layer.querySelector<HTMLElement>(`[data-tag="${a.id}"]`) ?? undefined;
      if (!el) continue;
      cache.set(a.id, el);
    }
    if (a.inView) boxes.push({ id: a.id, x: a.x, y: a.y, w: el.offsetWidth, h: el.offsetHeight });
    else el.style.visibility = "hidden";
  }
  for (const [id, [x, y]] of placeTags(boxes, width)) {
    const el = cache.get(id);
    if (!el) continue;
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    el.style.visibility = "visible";
  }
}
