// EcomPilot：出图方式（M4-14）和团队出图账户（M4-15）。
// 选「经团队服务器」后：显示团队点数余额；老板、管理员可以在服务器上填 Key、设每张/每秒扣几点；老板可以加点数；所有人能看点数流水。
// 服务器上的 Key 只经 https 交给团队服务器加密保存，本机不存，界面只显示末 4 位。
import {
  type PointEntryView,
  type TeamVisualAccount,
  type TeamVisualProvider,
  type VisualChannel,
  type VisualRouteView,
} from "@ecom/core";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import { type Message, MessageLine } from "./visualShared.js";
import type { VisualText } from "./visualText.js";

type Result<T> = { ok: true; value: T } | { ok: false; message: string };

export function EcomVisualTeamCard({ t, onChange }: { t: VisualText; onChange: () => void }) {
  const bridge = getEcomShopsBridge();
  const [view, setView] = useState<VisualRouteView | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    if (!bridge) return;
    const result = await bridge.visualRoute();
    if (result.ok) setView(result.value);
  }, [bridge]);
  useEffect(() => {
    void load();
  }, [load]);
  if (!bridge || !view) return null;

  /** 跑一个改动：成功后刷新卡片，并让出图卡片重新算能不能出图。 */
  const run = async (work: () => Promise<Result<VisualRouteView>>, done: string) => {
    setPending(true);
    setMessage(null);
    try {
      const result = await work();
      if (!result.ok) {
        setMessage({ ok: false, text: result.message });
        return false;
      }
      setView(result.value);
      setMessage({ ok: true, text: done });
      onChange();
      return true;
    } finally {
      setPending(false);
    }
  };

  const { team } = view;
  const choose = (channel: VisualChannel) =>
    void run(() => bridge.visualSetChannel(channel), t.channelSaved);

  return (
    <div className="mt-3 rounded-lg border border-border p-3" data-testid="ecom-visual-channel">
      <div className="text-ui-sm font-medium text-foreground">{t.channelTitle}</div>
      <div className="mt-2 flex flex-wrap gap-2" role="radiogroup">
        {(["direct", "team"] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={view.channel === id}
            disabled={pending || (id === "team" && !team.loggedIn && view.channel !== "team")}
            data-testid={`ecom-visual-channel-${id}`}
            onClick={() => choose(id)}
            className={cn(
              "rounded-lg border px-3 py-1 text-ui-sm disabled:opacity-50",
              view.channel === id
                ? "border-[var(--ecom-accent)] bg-[var(--ecom-accent)]/10 text-foreground"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {id === "direct" ? t.channelDirect : t.channelTeam}
          </button>
        ))}
      </div>
      <p className="mt-2 text-ui-xs text-muted-foreground">
        {view.channel === "team" ? t.channelTeamHint : t.channelDirectHint}
      </p>
      {!team.loggedIn ? (
        <p className="mt-1 text-ui-xs text-muted-foreground" data-testid="ecom-visual-need-login">
          {t.channelNeedLogin}
        </p>
      ) : null}
      {view.channel === "team" && team.loggedIn ? (
        team.account ? (
          <TeamAccount
            t={t}
            teamName={team.teamName ?? ""}
            account={team.account}
            pending={pending}
            run={run}
          />
        ) : (
          <p className="mt-2 text-ui-xs text-destructive" data-testid="ecom-team-error">
            {t.teamUnreachable(team.error ?? "")}
          </p>
        )
      ) : null}
      <MessageLine message={message} />
    </div>
  );
}

function TeamAccount({
  t,
  teamName,
  account,
  pending,
  run,
}: {
  t: VisualText;
  teamName: string;
  account: TeamVisualAccount;
  pending: boolean;
  run: (work: () => Promise<Result<VisualRouteView>>, done: string) => Promise<boolean>;
}) {
  const bridge = getEcomShopsBridge();
  const [points, setPoints] = useState("");
  const [note, setNote] = useState("");
  const [ledger, setLedger] = useState<PointEntryView[] | null>(null);
  if (!bridge) return null;

  const topup = async () => {
    const value = Number(points);
    if (!Number.isInteger(value) || value <= 0) {
      await run(async () => ({ ok: false, message: t.teamTopupBad }), "");
      return;
    }
    if (await run(() => bridge.teamVisualTopup(value, note), t.teamTopupDone(value))) {
      setPoints("");
      setNote("");
      if (ledger) await showLedger();
    }
  };
  const showLedger = async () => {
    const result = await bridge.teamVisualLedger();
    if (result.ok) setLedger(result.value);
  };

  return (
    <div className="mt-3 flex flex-col gap-3" data-testid="ecom-team-account">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-ui-sm font-medium text-foreground">{t.teamTitle(teamName)}</div>
        <div className="text-ui-sm text-foreground" data-testid="ecom-team-balance">
          {t.teamBalance(account.balance)}
        </div>
      </div>
      {account.canManage ? null : (
        <p className="text-ui-xs text-muted-foreground">{t.teamManageOnly}</p>
      )}
      {account.providers.map((provider) => (
        <TeamProviderRow
          key={provider.provider}
          t={t}
          provider={provider}
          canManage={account.canManage}
          pending={pending}
          run={run}
        />
      ))}
      {account.canTopup ? (
        <div className="rounded-lg border border-border p-3" data-testid="ecom-team-topup">
          <div className="text-ui-sm font-medium text-foreground">{t.teamTopupTitle}</div>
          <p className="mt-1 text-ui-xs text-muted-foreground">{t.teamTopupHint}</p>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="flex w-32 flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.teamTopupPoints}
              <Input
                inputMode="numeric"
                value={points}
                onChange={(event) => setPoints(event.target.value)}
                data-testid="ecom-team-topup-points"
              />
            </label>
            <label className="flex min-w-48 flex-1 flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.teamTopupNote}
              <Input
                maxLength={100}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                data-testid="ecom-team-topup-note"
              />
            </label>
            <Button
              size="sm"
              className="rounded-lg"
              disabled={pending || !points.trim()}
              data-testid="ecom-team-topup-do"
              onClick={() => void topup()}
            >
              {t.teamTopupDo}
            </Button>
          </div>
        </div>
      ) : null}
      <div>
        <Button
          variant="outline"
          size="sm"
          className="rounded-lg"
          data-testid="ecom-team-ledger-show"
          onClick={() => void showLedger()}
        >
          {t.teamLedgerShow}
        </Button>
        {ledger ? <TeamLedger t={t} entries={ledger} /> : null}
      </div>
    </div>
  );
}

function TeamProviderRow({
  t,
  provider,
  canManage,
  pending,
  run,
}: {
  t: VisualText;
  provider: TeamVisualProvider;
  canManage: boolean;
  pending: boolean;
  run: (work: () => Promise<Result<VisualRouteView>>, done: string) => Promise<boolean>;
}) {
  const bridge = getEcomShopsBridge();
  const [key, setKey] = useState("");
  const [perImage, setPerImage] = useState(String(provider.pointsPerImage));
  const [perSecond, setPerSecond] = useState(String(provider.pointsPerSecond));
  if (!bridge) return null;
  const id = provider.provider;
  const whole = (value: string) => /^\d+$/.test(value.trim());

  const savePrice = () => {
    if (!whole(perImage) || !whole(perSecond)) {
      void run(async () => ({ ok: false, message: t.teamPriceBad }), "");
      return;
    }
    void run(
      () =>
        bridge.teamVisualSetPrice(id, {
          pointsPerImage: Number(perImage),
          pointsPerSecond: Number(perSecond),
        }),
      t.teamPriceSaved,
    );
  };
  const saveKey = async () => {
    if (await run(() => bridge.teamVisualSetKey(id, key), t.keySavedDone)) setKey("");
  };

  return (
    <div className="rounded-lg border border-border p-3" data-testid={`ecom-team-provider-${id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-ui-sm font-medium text-foreground">{provider.label}</div>
        <div
          className="text-ui-xs text-muted-foreground"
          data-testid={`ecom-team-key-status-${id}`}
        >
          {t.teamKeyLabel}：
          {provider.hasKey ? t.teamKeySaved(provider.keyHint ?? "") : t.teamKeyNone}
        </div>
      </div>
      {canManage ? (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Input
              type="password"
              autoComplete="off"
              className="min-w-64 flex-1"
              placeholder={t.teamKeyPlaceholder(provider.label)}
              value={key}
              onChange={(event) => setKey(event.target.value)}
              data-testid={`ecom-team-key-${id}`}
            />
            <Button
              size="sm"
              className="rounded-lg"
              disabled={pending || key.trim().length < 8}
              data-testid={`ecom-team-key-save-${id}`}
              onClick={() => void saveKey()}
            >
              {t.keySave}
            </Button>
            {provider.hasKey ? (
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg"
                disabled={pending}
                data-testid={`ecom-team-key-clear-${id}`}
                onClick={() => void run(() => bridge.teamVisualClearKey(id), t.keyClearedDone)}
              >
                {t.keyClear}
              </Button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex w-36 flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.teamPricePerImage}
              <Input
                inputMode="numeric"
                value={perImage}
                onChange={(event) => setPerImage(event.target.value)}
                data-testid={`ecom-team-price-image-${id}`}
              />
            </label>
            <label className="flex w-36 flex-col gap-1 text-ui-xs text-muted-foreground">
              {t.teamPricePerSecond}
              <Input
                inputMode="numeric"
                value={perSecond}
                onChange={(event) => setPerSecond(event.target.value)}
                data-testid={`ecom-team-price-second-${id}`}
              />
            </label>
            <Button
              variant="outline"
              size="sm"
              className="rounded-lg"
              disabled={pending}
              data-testid={`ecom-team-price-save-${id}`}
              onClick={savePrice}
            >
              {t.teamPriceSave}
            </Button>
            <span className="text-ui-xs text-muted-foreground">{t.teamPriceHint}</span>
          </div>
        </div>
      ) : (
        <p className="mt-1 text-ui-xs text-muted-foreground">
          {t.teamPricePerImage} {provider.pointsPerImage} · {t.teamPricePerSecond}{" "}
          {provider.pointsPerSecond}
        </p>
      )}
    </div>
  );
}

function TeamLedger({ t, entries }: { t: VisualText; entries: PointEntryView[] }) {
  if (entries.length === 0) {
    return <p className="mt-2 text-ui-xs text-muted-foreground">{t.teamLedgerEmpty}</p>;
  }
  return (
    <div className="mt-2 max-h-64 overflow-y-auto rounded-lg border border-border">
      <table className="w-full text-ui-xs" data-testid="ecom-team-ledger">
        <thead className="text-muted-foreground">
          <tr>
            <th className="px-2 py-1 text-left font-normal">{t.teamLedgerTitle}</th>
            <th className="px-2 py-1 text-right font-normal" />
            <th className="px-2 py-1 text-right font-normal" />
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id} className="border-t border-border">
              <td className="px-2 py-1 text-foreground">
                {new Date(entry.at).toLocaleString()} · {entry.username} ·{" "}
                {t.teamLedgerKind[entry.kind] ?? entry.kind}
                {entry.note ? ` · ${entry.note}` : ""}
              </td>
              <td
                className={cn(
                  "px-2 py-1 text-right",
                  entry.points < 0 ? "text-destructive" : "text-foreground",
                )}
              >
                {entry.points > 0 ? `+${entry.points}` : entry.points}
              </td>
              <td className="px-2 py-1 text-right text-muted-foreground">{entry.balanceAfter}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
