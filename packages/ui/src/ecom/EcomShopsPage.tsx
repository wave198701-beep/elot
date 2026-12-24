// EcomPilot：左侧栏「店铺」打开的主页面：「店铺」标签（列表、添加/编辑、删除、打开店铺窗口、导入表格、保存页面样本）和「日报」标签（M2-4）、「竞品」标签（M2-7）、「Claude / Codex」标签（M4-0a）、「主图」标签（M4-4）、「值守台」标签（M5-1）。
// M5-5：「值守台」挪到左侧栏「数字员工」入口；「店铺」入口只显示其余标签。
import {
  createShopInputSchema,
  PLATFORMS,
  type Platform,
  type Shop,
  type ShopListItem,
} from "@ecom/core";
import {
  Camera,
  ExternalLink,
  FileUp,
  Pencil,
  Plus,
  RefreshCw,
  Store,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/components/lib/utils.js";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.js";
import { Input } from "@/components/ui/input.js";
import { Label } from "@/components/ui/label.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { EcomCompetitorsPanel } from "./EcomCompetitorsPanel.js";
import { EcomReportsPanel } from "./EcomReportsPanel.js";
import { EcomTeamServerPanel } from "./EcomTeamServerPanel.js";
import { EcomExternalAgentsPanel } from "./EcomExternalAgentsPanel.js";
import { EcomVisualPanel } from "./EcomVisualPanel.js";
import { ImportTableDialog, type ImportTarget } from "./ImportTableDialog.js";
import { EcomDutyPanel } from "./EcomDutyPanel.js";
import { EcomModelCenter } from "./EcomModelCenter.js";
import { EcomProblemReport } from "./EcomProblemReport.js";
import { EcomBackupCard } from "./EcomBackupCard.js";
import { EcomStartGuide } from "./EcomStartGuide.js";
import { setEcomSection, setEcomShopsTab, useEcomSection, useEcomShopsTab } from "./ecomSection.js";
import { ecomShopsText, langOf, LOGIN_TEXT, PLATFORM_TEXT } from "./shopsText.js";
import { useEcomShops } from "./useEcomShops.js";
import { visualText } from "./visualText.js";

type FormState = { mode: "add" } | { mode: "edit"; shop: Shop } | null;

export function EcomShopsPage() {
  const { locale } = useZCodeIntl();
  const t = ecomShopsText(locale);
  const section = useEcomSection();
  const tab = useEcomShopsTab();
  if (section !== "shops")
    return (
      <div className="flex flex-col gap-4">
        <EcomStartGuide />
        {section === "employees" ? (
          <EcomDutyPanel onOpenShops={() => setEcomSection("shops")} />
        ) : (
          <EcomModelCenter />
        )}
        <EcomProblemReport />
      </div>
    );
  return (
    <div className="flex flex-col gap-4">
      <EcomStartGuide />
      <div role="tablist" className="flex gap-1 border-b border-border">
        {(["shops", "visual", "reports", "competitors", "team", "agents"] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-testid={`ecom-tab-${id}`}
            onClick={() => setEcomShopsTab(id)}
            className={cn(
              "-mb-px border-b-2 px-3 py-1.5 text-ui-sm",
              tab === id
                ? "border-[var(--ecom-accent)] font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {id === "shops"
              ? t.tabShops
              : id === "visual"
                ? visualText(locale).tab
                : id === "reports"
                  ? t.tabReports
                  : id === "competitors"
                    ? t.tabCompetitors
                    : id === "team"
                      ? t.tabTeam
                      : t.tabAgents}
          </button>
        ))}
      </div>
      {tab === "shops" ? (
        <>
          <ShopsPanel />
          <EcomBackupCard />
        </>
      ) : tab === "visual" ? (
        <EcomVisualPanel />
      ) : tab === "reports" ? (
        <EcomReportsPanel t={t} />
      ) : tab === "competitors" ? (
        <EcomCompetitorsPanel t={t} />
      ) : tab === "team" ? (
        <EcomTeamServerPanel t={t} />
      ) : (
        <EcomExternalAgentsPanel t={t} />
      )}
    </div>
  );
}

function ShopsPanel() {
  const { locale } = useZCodeIntl();
  const t = ecomShopsText(locale);
  const lang = langOf(locale);
  const { bridge, items, error } = useEcomShops();
  const [form, setForm] = useState<FormState>(null);
  const [removing, setRemoving] = useState<Shop | null>(null);
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importTarget, setImportTarget] = useState<ImportTarget | null>(null);
  const [pickFor, setPickFor] = useState<Shop | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  if (!bridge) {
    return <p className="text-ui-sm text-muted-foreground">{t.unavailable}</p>;
  }

  const run = async (work: () => Promise<{ ok: true } | { ok: false; message: string }>) => {
    setPending(true);
    setActionError(null);
    setNotice(null);
    try {
      const result = await work();
      if (!result.ok) setActionError(result.message);
      return result.ok;
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col gap-4" data-ecom-shops-page="true">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-ui-xl font-semibold text-foreground">{t.title}</h1>
          <p className="mt-1 text-ui-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        <Button size="lg" onClick={() => setForm({ mode: "add" })} data-testid="ecom-shops-add">
          <Plus />
          {t.add}
        </Button>
      </header>

      {error || actionError ? (
        <p
          role="alert"
          className="rounded-lg bg-destructive/10 px-3 py-2 text-ui-sm text-destructive"
        >
          {actionError ?? `${t.loadFailed}：${error}`}
        </p>
      ) : null}

      {notice ? (
        <p
          role="status"
          data-testid="ecom-shops-notice"
          className="rounded-lg bg-[var(--ecom-accent-soft)] px-3 py-2 text-ui-sm break-all text-foreground"
        >
          {notice}
        </p>
      ) : null}

      {items && items.length === 0 ? (
        <section className="flex flex-col items-center gap-3 rounded-xl border border-border bg-card px-6 py-10 text-center">
          <span className="flex size-10 items-center justify-center rounded-lg bg-[var(--ecom-accent-soft)] text-[var(--ecom-accent)]">
            <Store className="size-5" />
          </span>
          <div>
            <p className="text-ui-base font-medium text-foreground">{t.emptyTitle}</p>
            <p className="mt-1 max-w-md text-ui-sm text-muted-foreground">{t.emptyBody}</p>
          </div>
          <Button size="lg" onClick={() => setForm({ mode: "add" })}>
            <Plus />
            {t.add}
          </Button>
        </section>
      ) : null}

      {items && items.some((item) => item.login.status === "expired") ? (
        <p
          role="status"
          data-testid="ecom-shops-expired-banner"
          className="flex items-start gap-2 rounded-lg bg-[var(--ecom-accent-soft)] px-3 py-2 text-ui-sm text-foreground"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-[var(--ecom-accent)]" />
          {t.expiredBanner(
            items
              .filter((item) => item.login.status === "expired")
              .map((item) => `「${item.shop.name}」`)
              .join("、"),
          )}
        </p>
      ) : null}

      {items && items.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {items.map((item) => (
            <ShopRow
              key={item.shop.id}
              item={item}
              lang={lang}
              t={t}
              pending={pending}
              onOpen={() => void run(() => bridge.open(item.shop.id))}
              onCheck={() => void run(() => bridge.check(item.shop.id))}
              onSaveSample={() =>
                void run(async () => {
                  const result = await bridge.saveSample(item.shop.id);
                  if (result.ok) setNotice(t.sampleSaved(result.value.path, result.value.scrubbed));
                  return result;
                })
              }
              onEdit={() => setForm({ mode: "edit", shop: item.shop })}
              onRemove={() => setRemoving(item.shop)}
              onImport={() => {
                setPickFor(item.shop);
                fileInput.current?.click();
              }}
              onDropFile={(file) => setImportTarget({ shop: item.shop, file })}
            />
          ))}
        </ul>
      ) : null}

      {items && items.length > 0 ? (
        <p className="text-ui-xs text-muted-foreground">{t.importHint}</p>
      ) : null}

      <input
        ref={fileInput}
        type="file"
        accept=".csv,.tsv,.txt,.xlsx"
        className="hidden"
        data-testid="ecom-import-file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file && pickFor) setImportTarget({ shop: pickFor, file });
        }}
      />
      <ImportTableDialog
        bridge={bridge}
        target={importTarget}
        t={t}
        onClose={() => setImportTarget(null)}
      />

      {form ? (
        <ShopFormDialog
          key={form.mode === "edit" ? form.shop.id : "add"}
          state={form}
          lang={lang}
          t={t}
          pending={pending}
          onCancel={() => setForm(null)}
          onSubmit={async (values) => {
            const ok = await run(() =>
              form.mode === "edit"
                ? bridge.update({ id: form.shop.id, ...values })
                : bridge.create(values),
            );
            if (ok) setForm(null);
          }}
        />
      ) : null}

      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent data-testid="ecom-shops-remove-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{removing ? t.removeTitle(removing.name) : ""}</AlertDialogTitle>
            <AlertDialogDescription>{t.removeBody}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel type="button" size="sm" disabled={pending}>
              {t.cancel}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant="destructive"
              size="sm"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                const target = removing;
                if (!target) return;
                void run(() => bridge.remove(target.id)).then((ok) => ok && setRemoving(null));
              }}
            >
              {t.removeConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

type Text = ReturnType<typeof ecomShopsText>;

function ShopRow({
  item,
  lang,
  t,
  pending,
  onOpen,
  onCheck,
  onSaveSample,
  onEdit,
  onRemove,
  onImport,
  onDropFile,
}: {
  item: ShopListItem;
  lang: "zh" | "en";
  t: Text;
  pending: boolean;
  onOpen: () => void;
  onCheck: () => void;
  onSaveSample: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onImport: () => void;
  onDropFile: (file: File) => void;
}) {
  const { shop, login, windowOpen } = item;
  const loggedIn = login.status === "logged_in";
  const expired = login.status === "expired";
  const [dragging, setDragging] = useState(false);
  return (
    <li
      className={cn(
        "flex items-center gap-3 px-4 py-3",
        dragging &&
          "bg-[var(--ecom-accent-soft)] outline-dashed outline-2 -outline-offset-2 outline-[var(--ecom-accent)]",
      )}
      data-ecom-shop-id={shop.id}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) onDropFile(file);
      }}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--ecom-accent-soft)] text-[var(--ecom-accent)]">
        <Store className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-ui-base font-medium text-foreground">{shop.name}</span>
          <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-ui-xs text-muted-foreground">
            {PLATFORM_TEXT[lang][shop.platform]}
          </span>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-ui-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 rounded-full",
                loggedIn
                  ? "bg-[var(--ecom-accent)]"
                  : expired
                    ? "bg-destructive"
                    : "bg-muted-foreground/40",
              )}
            />
            <span className={expired ? "text-destructive" : undefined}>
              {LOGIN_TEXT[lang][login.status]}
            </span>
          </span>
          {login.lastLoginAt ? (
            <span>
              {t.lastLogin}：
              {new Date(login.lastLoginAt).toLocaleString(lang === "zh" ? "zh-CN" : "en-US")}
            </span>
          ) : null}
          {windowOpen ? <span>{t.windowOpen}</span> : null}
          <span className="truncate">
            {t.proxy}：{shop.proxy ?? t.noProxy}
          </span>
          {shop.note ? <span className="truncate">{shop.note}</span> : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          size="lg"
          variant="outline"
          disabled={pending}
          onClick={onOpen}
          data-testid="ecom-shop-open"
        >
          <ExternalLink />
          {windowOpen ? t.focus : t.open}
        </Button>
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label={t.check}
          title={t.check}
          disabled={pending || login.status === "never_opened"}
          onClick={onCheck}
          data-testid="ecom-shop-check"
        >
          <RefreshCw />
        </Button>
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label={t.import}
          title={t.import}
          onClick={onImport}
          data-testid="ecom-shop-import"
        >
          <FileUp />
        </Button>
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label={t.saveSample}
          title={t.saveSample}
          disabled={pending || !windowOpen}
          onClick={onSaveSample}
          data-testid="ecom-shop-save-sample"
        >
          <Camera />
        </Button>
        <Button size="icon-lg" variant="ghost" aria-label={t.edit} title={t.edit} onClick={onEdit}>
          <Pencil />
        </Button>
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label={t.remove}
          title={t.remove}
          className="text-muted-foreground hover:text-destructive"
          onClick={onRemove}
        >
          <Trash2 />
        </Button>
      </div>
    </li>
  );
}

interface FormValues {
  name: string;
  platform: Platform;
  note: string;
  proxy: string | null;
}

function ShopFormDialog({
  state,
  lang,
  t,
  pending,
  onCancel,
  onSubmit,
}: {
  state: Exclude<FormState, null>;
  lang: "zh" | "en";
  t: Text;
  pending: boolean;
  onCancel: () => void;
  onSubmit: (values: FormValues) => Promise<void>;
}) {
  const initial = state.mode === "edit" ? state.shop : null;
  const [name, setName] = useState(initial?.name ?? "");
  const [platform, setPlatform] = useState<Platform>(initial?.platform ?? "taobao");
  const [note, setNote] = useState(initial?.note ?? "");
  const [proxy, setProxy] = useState(initial?.proxy ?? "");
  const [fieldError, setFieldError] = useState<string | null>(null);

  const submit = () => {
    const values = {
      name,
      platform,
      note: note.trim(),
      proxy: proxy.trim() === "" ? null : proxy.trim(),
    };
    const checked = createShopInputSchema.safeParse(values);
    if (!checked.success) {
      setFieldError(checked.error.issues[0]?.message ?? "");
      return;
    }
    setFieldError(null);
    void onSubmit({ ...values, name: checked.data.name });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent data-testid="ecom-shop-form" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{state.mode === "edit" ? t.formEditTitle : t.formAddTitle}</DialogTitle>
          <DialogDescription>{t.proxyHint}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ecom-shop-name">{t.name}</Label>
            <Input
              id="ecom-shop-name"
              autoFocus
              maxLength={40}
              value={name}
              placeholder={t.namePlaceholder}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{t.platform}</Label>
            <Select value={platform} onValueChange={(value) => setPlatform(value as Platform)}>
              <SelectTrigger
                className="h-9 w-full rounded-lg px-3 text-ui-base"
                aria-label={t.platform}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PLATFORMS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {PLATFORM_TEXT[lang][value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ecom-shop-note">{t.note}</Label>
            <Input
              id="ecom-shop-note"
              maxLength={200}
              value={note}
              placeholder={t.notePlaceholder}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ecom-shop-proxy">{t.proxyLabel}</Label>
            <Input
              id="ecom-shop-proxy"
              value={proxy}
              placeholder={t.proxyPlaceholder}
              spellCheck={false}
              onChange={(event) => setProxy(event.target.value)}
            />
          </div>
          {fieldError ? (
            <p role="alert" className="text-ui-sm text-destructive">
              {fieldError}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" size="lg" onClick={onCancel} disabled={pending}>
              {t.cancel}
            </Button>
            <Button type="submit" size="lg" disabled={pending} data-testid="ecom-shop-save">
              {t.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
