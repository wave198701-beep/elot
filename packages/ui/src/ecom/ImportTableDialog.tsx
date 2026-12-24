// EcomPilot：把表格导入某个店铺的对话框。先预览（认成什么表、哪些列、哪些行跳过及原因），人确认后才写库。
import type { EcomShopsBridge, ImportCommitResult, ImportPreview, Shop } from "@ecom/core";
import { FileSpreadsheet } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.js";
import type { ecomShopsText } from "./shopsText.js";

export interface ImportTarget {
  shop: Shop;
  file: File;
}

type Phase =
  | { kind: "reading" }
  | { kind: "preview"; preview: ImportPreview }
  | { kind: "committing"; preview: ImportPreview }
  | { kind: "done"; result: ImportCommitResult }
  | { kind: "error"; message: string };

export function ImportTableDialog({
  bridge,
  target,
  t,
  onClose,
}: {
  bridge: EcomShopsBridge;
  target: ImportTarget | null;
  t: ReturnType<typeof ecomShopsText>;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "reading" });

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    setPhase({ kind: "reading" });
    void (async () => {
      try {
        const bytes = new Uint8Array(await target.file.arrayBuffer());
        const result = await bridge.importPreview(target.shop.id, target.file.name, bytes);
        if (cancelled) return;
        setPhase(
          result.ok
            ? { kind: "preview", preview: result.value }
            : { kind: "error", message: result.message },
        );
      } catch {
        if (!cancelled) setPhase({ kind: "error", message: t.importFailed });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bridge, target, t]);

  const commit = async (preview: ImportPreview) => {
    setPhase({ kind: "committing", preview });
    const result = await bridge.importCommit(preview.token);
    setPhase(
      result.ok
        ? { kind: "done", result: result.value }
        : { kind: "error", message: result.message },
    );
  };

  const preview = phase.kind === "preview" || phase.kind === "committing" ? phase.preview : null;

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => !open && phase.kind !== "committing" && onClose()}
    >
      <DialogContent className="sm:max-w-xl" data-testid="ecom-import-dialog">
        <DialogHeader>
          <DialogTitle>{target ? t.importTitle(target.shop.name) : ""}</DialogTitle>
          <DialogDescription className="flex items-center gap-1.5">
            <FileSpreadsheet className="size-4 shrink-0" />
            <span className="truncate">{target?.file.name}</span>
          </DialogDescription>
        </DialogHeader>

        {phase.kind === "reading" ? (
          <p className="text-ui-sm text-muted-foreground">{t.importReading}</p>
        ) : null}

        {phase.kind === "error" ? (
          <p
            role="alert"
            className="rounded-lg bg-destructive/10 px-3 py-2 text-ui-sm text-destructive"
          >
            {phase.message}
          </p>
        ) : null}

        {phase.kind === "done" ? (
          <p
            role="status"
            className="rounded-lg bg-[var(--ecom-accent-soft)] px-3 py-2 text-ui-sm text-foreground"
          >
            {t.importDone(
              phase.result.datasetLabel,
              phase.result.inserted,
              phase.result.updated,
              phase.result.unchanged,
            )}
          </p>
        ) : null}

        {preview ? (
          <div className="flex flex-col gap-3 text-ui-sm" data-testid="ecom-import-preview">
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
              <dt className="text-muted-foreground">{t.importRecognized}</dt>
              <dd className="font-medium text-foreground">{preview.datasetLabel}</dd>
              {preview.sheetName ? (
                <>
                  <dt className="text-muted-foreground">{t.importSheet}</dt>
                  <dd className="text-foreground">{preview.sheetName}</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">{t.importColumns}</dt>
              <dd className="text-foreground">
                {preview.columns
                  .map((c) => (c.header === c.field ? c.field : `${c.header} → ${c.field}`))
                  .join("、")}
              </dd>
              {preview.ignored.length > 0 ? (
                <>
                  <dt className="text-muted-foreground">{t.importIgnored}</dt>
                  <dd className="text-muted-foreground">{preview.ignored.join("、")}</dd>
                </>
              ) : null}
            </dl>
            <p className="font-medium text-foreground">
              {t.importSummary(preview.goodRows, preview.badRowCount)}
            </p>
            {preview.badRows.length > 0 ? (
              <div className="flex flex-col gap-1">
                <p className="text-ui-xs text-muted-foreground">{t.importBadRows}</p>
                <ul
                  className="max-h-48 overflow-y-auto rounded-lg border border-border px-3 py-2 text-ui-xs"
                  data-testid="ecom-import-bad-rows"
                >
                  {preview.badRows.map((row) => (
                    <li key={row.line} className="flex gap-2 py-0.5">
                      <span className="shrink-0 text-muted-foreground">
                        {t.importLine(row.line)}
                      </span>
                      <span className="text-foreground">{row.message}</span>
                    </li>
                  ))}
                  {preview.badRowCount > preview.badRows.length ? (
                    <li className="py-0.5 text-muted-foreground">
                      {t.importMoreBad(preview.badRowCount - preview.badRows.length)}
                    </li>
                  ) : null}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={phase.kind === "committing"}
            onClick={onClose}
          >
            {phase.kind === "done" || phase.kind === "error" ? t.importClose : t.cancel}
          </Button>
          {preview ? (
            <Button
              type="button"
              size="sm"
              disabled={phase.kind === "committing" || preview.goodRows === 0}
              onClick={() => void commit(preview)}
              data-testid="ecom-import-confirm"
            >
              {phase.kind === "committing" ? t.importCommitting : t.importConfirm(preview.goodRows)}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
