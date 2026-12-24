// EcomPilot：「主图·详情」两张卡片共用的小部件（提示行、读图、出图目录里的图片预览）。
import type { VisualJob } from "@ecom/core";
import { useEffect, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import type { VisualText } from "./visualText.js";

export type Message = { ok: boolean; text: string } | null;
export const NO_SHOP = "__none__";
export const MAX_SOURCE_BYTES = 10 * 1024 * 1024;

export function MessageLine({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <p className={cn("mt-2 text-ui-xs", message.ok ? "text-emerald-600" : "text-destructive")}>
      {message.text}
    </p>
  );
}

export function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** 检查用户选的实拍图；不合格返回提示文字。 */
export function checkSourceFile(t: VisualText, file: File): string | null {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return t.sourceBadType;
  if (file.size > MAX_SOURCE_BYTES) return t.sourceTooBig;
  return null;
}

/** 读出图目录里的一张图给界面预览。 */
export function useVisualImage(file: string | null): string | null {
  const bridge = getEcomShopsBridge();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (!file || !bridge) return;
    let alive = true;
    void bridge.visualReadImage(file).then((result) => {
      if (alive && result.ok) setUrl(result.value);
    });
    return () => {
      alive = false;
    };
  }, [bridge, file]);
  return url;
}

/** 进度事件属于哪种任务（主图或详情页）。 */
export function progressKind(progress: {
  kind: "job" | "done";
  job?: VisualJob;
  jobs?: VisualJob[];
}): VisualJob["kind"] | null {
  return progress.job?.kind ?? progress.jobs?.[0]?.kind ?? null;
}
