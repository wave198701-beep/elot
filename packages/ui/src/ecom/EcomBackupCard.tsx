// EcomPilot：「数据备份」卡片（1.0 试用），在「店铺」标签最下面。每天自动备份；恢复要重新打开软件才生效。
import type { BackupItem, BackupKind, BackupView, ShopsBridgeResult } from "@ecom/core";
import { useCallback, useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog.js";
import { Button } from "@/components/ui/button.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import { type Message, MessageLine } from "./visualShared.js";

const ZH = {
  title: "数据备份",
  hint: "每天自动备份一次店铺、采集数据、日报和设置，留最近 14 天，存在这台电脑上。图片、视频、审批单、团队登录和店铺登录不在备份里。",
  now: "立即备份",
  folder: "打开备份文件夹",
  empty: "还没有备份。软件打开一分钟后会自动备份第一次。",
  kinds: { auto: "自动", manual: "手动", before: "恢复前自动存的" } as Record<BackupKind, string>,
  restore: "恢复",
  more: (n: number) => `再显示 ${n} 份`,
  done: "已备份",
  pending: (when: string) =>
    `已选好 ${when} 的备份。请从右下角托盘图标右键「退出」，再打开软件，就会恢复。`,
  cancelRestore: "取消恢复",
  cancelled: "已取消恢复",
  confirmTitle: (when: string) => `恢复到 ${when}？`,
  confirmBody:
    "这个时间之后的店铺、数据和设置会换成备份里的。现在的数据会先存一份，可以再换回来。恢复后数字员工全部暂停，要你看过再开。",
  confirm: "恢复",
  cancel: "先不恢复",
};
const EN: typeof ZH = {
  title: "Data backup",
  hint: "Shops, collected data, reports and settings are backed up daily on this computer and kept for 14 days. Images, videos, approvals and sign-ins are not included.",
  now: "Back up now",
  folder: "Open backup folder",
  empty: "No backups yet. The first one runs a minute after the app starts.",
  kinds: { auto: "Automatic", manual: "Manual", before: "Saved before a restore" },
  restore: "Restore",
  more: (n) => `Show ${n} more`,
  done: "Backed up",
  pending: (when) =>
    `The backup from ${when} is selected. Quit from the tray icon and open the app again to restore it.`,
  cancelRestore: "Cancel restore",
  cancelled: "Restore cancelled",
  confirmTitle: (when) => `Restore to ${when}?`,
  confirmBody:
    "Shops, data and settings changed after this time will be replaced. Your current data is saved first. All digital employees stay paused until you resume them.",
  confirm: "Restore",
  cancel: "Not now",
};

const FEW = 3;

function size(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function EcomBackupCard() {
  const { locale } = useZCodeIntl();
  const t = locale.toLowerCase().startsWith("zh") ? ZH : EN;
  const bridge = getEcomShopsBridge();
  const [view, setView] = useState<BackupView | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [pending, setPending] = useState(false);
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState<BackupItem | null>(null);

  const reload = useCallback(async () => {
    const result = await bridge?.backupView();
    if (result?.ok) setView(result.value);
  }, [bridge]);
  useEffect(() => {
    void reload();
  }, [reload]);
  if (!bridge || !view) return null;

  const when = (iso: string) => new Date(iso).toLocaleString(locale, { hour12: false });
  const act = async (work: () => Promise<ShopsBridgeResult<BackupView>>, done?: string) => {
    setPending(true);
    setMessage(null);
    try {
      const result = await work();
      if (result.ok) setView(result.value);
      setMessage(
        result.ok ? (done ? { ok: true, text: done } : null) : { ok: false, text: result.message },
      );
    } finally {
      setPending(false);
    }
  };
  const chosen = view.items.find((item) => item.id === view.pendingRestoreId);
  const shown = all ? view.items : view.items.slice(0, FEW);
  return (
    <section className="rounded-xl border border-border bg-card p-4" data-testid="ecom-backup">
      <h3 className="text-ui-base font-semibold text-foreground">{t.title}</h3>
      <p className="mt-1 text-ui-xs text-muted-foreground">{t.hint}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          className="rounded-lg"
          disabled={pending}
          onClick={() => void act(() => bridge.backupCreate(), t.done)}
          data-testid="ecom-backup-now"
        >
          {t.now}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="rounded-lg"
          onClick={() => void bridge.backupFolder()}
        >
          {t.folder}
        </Button>
      </div>
      <MessageLine message={message} />
      {view.lastError && !message ? (
        <MessageLine message={{ ok: false, text: view.lastError }} />
      ) : null}
      {chosen ? (
        <div
          className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-[var(--ecom-accent-soft)] px-3 py-2"
          data-testid="ecom-backup-pending"
        >
          <p className="min-w-0 flex-1 text-ui-sm text-foreground">
            {t.pending(when(chosen.createdAt))}
          </p>
          <Button
            size="sm"
            variant="outline"
            className="rounded-lg"
            disabled={pending}
            onClick={() => void act(() => bridge.backupRestore(null), t.cancelled)}
          >
            {t.cancelRestore}
          </Button>
        </div>
      ) : view.lastRestore ? (
        <MessageLine
          message={{
            ok: view.lastRestore.ok,
            text: `${when(view.lastRestore.at)}：${view.lastRestore.message}`,
          }}
        />
      ) : null}
      {view.items.length === 0 ? (
        <p className="mt-3 text-ui-sm text-muted-foreground">{t.empty}</p>
      ) : (
        <ul className="mt-3 flex flex-col divide-y divide-border">
          {shown.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-1.5 text-ui-sm">
              <span className="min-w-0 flex-1">
                {when(item.createdAt)}
                <span className="ml-2 text-ui-xs text-muted-foreground">
                  {t.kinds[item.kind]} · {size(item.sizeBytes)}
                </span>
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="rounded-lg"
                disabled={pending || item.id === view.pendingRestoreId}
                onClick={() => setAsking(item)}
                data-testid="ecom-backup-restore"
              >
                {t.restore}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!all && view.items.length > FEW ? (
        <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => setAll(true)}>
          {t.more(view.items.length - FEW)}
        </Button>
      ) : null}
      <AlertDialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent data-testid="ecom-backup-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {asking ? t.confirmTitle(when(asking.createdAt)) : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>{t.confirmBody}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel type="button" size="sm">
              {t.cancel}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              size="sm"
              data-testid="ecom-backup-confirm"
              onClick={() => {
                const target = asking;
                if (target) void act(() => bridge.backupRestore(target.id));
              }}
            >
              {t.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
