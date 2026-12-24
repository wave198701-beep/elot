// EcomPilot M4-8：聊天里的 AI 填的出图草稿。在「主图·详情」页面顶部显示，用户点「填进表单」才填进去；
// 填进去后仍要用户上传商品图、看过费用、自己点生成。
import {
  DETAIL_SOURCE_IMAGE,
  draftUnits,
  findMotion,
  findStyle,
  type VisualDraft,
} from "@ecom/core";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import type { VisualText } from "./visualText.js";

/** 取当前草稿并订阅新的；dismiss 后从页面上拿掉。 */
export function useVisualDraft() {
  const bridge = getEcomShopsBridge();
  const [draft, setDraft] = useState<VisualDraft | null>(null);
  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    void bridge.visualDraftTake().then((result) => {
      if (alive && result.ok && result.value) setDraft(result.value);
    });
    const off = bridge.onVisualDraft((next) => setDraft(next));
    return () => {
      alive = false;
      off();
    };
  }, [bridge]);
  const dismiss = useCallback(
    (id: string) => {
      setDraft((current) => (current?.id === id ? null : current));
      void bridge?.visualDraftDismiss(id);
    },
    [bridge],
  );
  return { draft, dismiss };
}

function summary(t: VisualText, draft: VisualDraft): string {
  if (draft.kind === "main") {
    const styles = draft.styles.map((id) => findStyle(id)?.label ?? id).join("、");
    return t.draftMain(styles, draft.perStyle, draftUnits(draft));
  }
  if (draft.kind === "detail") {
    const screens = draft.sections.map((s) => s.title).join(" / ");
    const generated = draft.sections.filter((s) => s.style !== DETAIL_SOURCE_IMAGE).length;
    return t.draftDetail(draft.sections.length, generated, screens);
  }
  return t.draftVideo(
    findMotion(draft.motion)?.label ?? draft.motion,
    draft.duration,
    draft.resolution,
  );
}

export function DraftBanner({
  t,
  draft,
  onApply,
  onIgnore,
}: {
  t: VisualText;
  draft: VisualDraft;
  onApply: () => void;
  onIgnore: () => void;
}) {
  return (
    <section
      className="rounded-xl border border-[var(--ecom-accent)] bg-[var(--ecom-accent)]/5 p-4"
      data-testid="ecom-visual-draft"
    >
      <h3 className="text-ui-base font-semibold text-foreground">{t.draftTitle}</h3>
      <p className="mt-1 text-ui-sm text-foreground" data-testid="ecom-visual-draft-summary">
        {summary(t, draft)}
        {draft.product ? `（${draft.product}）` : ""}
      </p>
      {draft.note ? (
        <p className="mt-1 text-ui-xs text-muted-foreground">{t.draftNote(draft.note)}</p>
      ) : null}
      <p className="mt-1 text-ui-xs text-muted-foreground">{t.draftHint}</p>
      <div className="mt-3 flex gap-2">
        <Button
          size="sm"
          className="rounded-lg"
          onClick={onApply}
          data-testid="ecom-visual-draft-apply"
        >
          {t.draftApply}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="rounded-lg"
          onClick={onIgnore}
          data-testid="ecom-visual-draft-ignore"
        >
          {t.draftIgnore}
        </Button>
      </div>
    </section>
  );
}
