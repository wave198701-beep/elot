// EcomPilot：「团队服务器」标签（M3-9）：连接、登录、授权状态、本机店铺对应服务器店铺、回传。
// 密码只在登录时传给主进程换令牌，界面不保存；授权状态由主进程用服务器公钥离线校验后给出。
import type { ServerShopOption, TeamServerStatus } from "@ecom/core";
import { useCallback, useEffect, useState } from "react";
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
import type { Text } from "./shopsText.js";

type BridgeResult<T> = { ok: true; value: T } | { ok: false; message: string };

export function EcomTeamServerPanel({ t }: { t: Text }) {
  const bridge = getEcomShopsBridge();
  const [status, setStatus] = useState<TeamServerStatus | null>(null);
  const [serverShops, setServerShops] = useState<ServerShopOption[]>([]);
  const [url, setUrl] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pairCode, setPairCode] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  const loadServerShops = useCallback(async () => {
    if (!bridge) return;
    const result = await bridge.teamServerShops();
    if (result.ok) setServerShops(result.value);
  }, [bridge]);

  const reload = useCallback(async () => {
    if (!bridge) return;
    const result = await bridge.teamStatus();
    if (!result.ok) {
      setMessage({ ok: false, text: result.message });
      return;
    }
    setStatus(result.value);
    if (result.value.serverUrl) setUrl((current) => current || result.value.serverUrl || "");
    if (result.value.loggedIn) await loadServerShops();
  }, [bridge, loadServerShops]);

  useEffect(() => {
    void reload();
  }, [reload]);
  if (!bridge) return null;

  async function run<T>(work: () => Promise<BridgeResult<T>>, onOk?: (value: T) => string | null) {
    setPending(true);
    setMessage(null);
    try {
      const result = await work();
      if (!result.ok) {
        setMessage({ ok: false, text: result.message });
        return;
      }
      const text = onOk?.(result.value) ?? null;
      if (text) setMessage({ ok: true, text });
      await reload();
    } finally {
      setPending(false);
    }
  }

  const license = status?.license;
  const readOnly = license ? !license.capabilities.upload : false;

  return (
    <div className="flex flex-col gap-4" data-testid="ecom-team-server">
      <section className="rounded-xl border border-border bg-card p-4">
        <h3 className="text-ui-base font-semibold text-foreground">{t.teamTitle}</h3>
        <p className="mt-1 text-ui-xs text-muted-foreground">{t.teamHint}</p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Input
            className="min-w-72 flex-1"
            aria-label={t.teamUrl}
            placeholder={t.teamUrlPlaceholder}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            data-testid="ecom-team-url"
          />
          <Button
            size="sm"
            disabled={pending || url.trim() === ""}
            onClick={() => void run(() => bridge.teamConnect(url.trim()))}
            data-testid="ecom-team-connect"
          >
            {t.teamConnect}
          </Button>
        </div>

        {status?.serverUrl && !status.loggedIn ? (
          <form
            className="mt-3 flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const secret = password;
              setPassword("");
              void run(() => bridge.teamLogin(username.trim(), secret));
            }}
          >
            <Input
              className="w-44"
              aria-label={t.teamUsername}
              placeholder={t.teamUsername}
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              data-testid="ecom-team-username"
            />
            <Input
              className="w-44"
              type="password"
              aria-label={t.teamPassword}
              placeholder={t.teamPassword}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              data-testid="ecom-team-password"
            />
            <Button
              size="sm"
              type="submit"
              disabled={pending || !username.trim() || !password || !status.encryptionAvailable}
              data-testid="ecom-team-login"
            >
              {t.teamLogin}
            </Button>
            {status.encryptionAvailable ? null : (
              <span className="text-ui-xs text-destructive">{t.teamNoEncryption}</span>
            )}
          </form>
        ) : null}

        {status?.loggedIn ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-ui-sm">
            <span>
              {t.teamLoggedInAs} {status.user?.displayName}（{status.user?.username}）·{" "}
              {status.teamName}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => void run(() => bridge.teamLogout())}
              data-testid="ecom-team-logout"
            >
              {t.teamLogout}
            </Button>
          </div>
        ) : null}

        {license && status?.serverUrl ? (
          <div className="mt-3 text-ui-sm" data-testid="ecom-team-license">
            <span className="text-muted-foreground">{t.teamLicense}：</span>
            <span
              className={cn(
                license.state === "valid" && "text-foreground",
                license.state === "grace" && "text-amber-600",
                (license.state === "expired" || license.state === "invalid") && "text-destructive",
              )}
            >
              {license.stateLabel}
              {license.planLabel ? ` · ${license.planLabel}` : ""}
              {license.state === "valid" || license.state === "grace"
                ? ` · ${t.teamDaysLeft.replace("{days}", String(license.daysLeft))}`
                : ""}
            </span>
            {readOnly && status.loggedIn ? (
              <p className="mt-1 text-ui-xs text-destructive">{t.teamReadOnly}</p>
            ) : null}
          </div>
        ) : null}

        {message ? (
          <p
            className={cn(
              "mt-2 text-ui-xs",
              message.ok ? "text-muted-foreground" : "text-destructive",
            )}
            data-testid="ecom-team-message"
          >
            {message.text}
          </p>
        ) : null}
      </section>

      {status?.serverUrl ? (
        <section
          className="rounded-xl border border-border bg-card p-4"
          data-testid="ecom-team-node"
        >
          <h3 className="text-ui-base font-semibold text-foreground">{t.nodeTitle}</h3>
          <p className="mt-1 text-ui-xs text-muted-foreground">{t.nodeHint}</p>
          {status.node.paired ? (
            <div className="mt-3 flex flex-col gap-2 text-ui-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  {t.nodeName}：{status.node.name} ·{" "}
                  {status.node.enabled ? t.nodeRunning : t.nodePaused}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => void run(() => bridge.teamNodeSetEnabled(!status.node.enabled))}
                >
                  {status.node.enabled ? t.nodePause : t.nodeResume}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => void run(() => bridge.teamNodeUnpair())}
                >
                  {t.nodeUnpair}
                </Button>
              </div>
              <div>
                <span className="text-muted-foreground">{t.nodeHeld}：</span>
                {status.node.heldShops.length > 0
                  ? status.node.heldShops.map((shop) => shop.serverShopName).join("、")
                  : t.nodeHeldNone}
              </div>
            </div>
          ) : (
            <form
              className="mt-3 flex flex-wrap items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const code = pairCode.trim();
                setPairCode("");
                void run(() => bridge.teamNodePair(code));
              }}
            >
              <Input
                className="w-44"
                aria-label={t.nodeCode}
                placeholder={t.nodeCode}
                value={pairCode}
                onChange={(event) => setPairCode(event.target.value)}
                data-testid="ecom-node-code"
              />
              <Button
                size="sm"
                type="submit"
                disabled={pending || !pairCode.trim() || !status.encryptionAvailable}
              >
                {t.nodePair}
              </Button>
            </form>
          )}
        </section>
      ) : null}

      {status?.loggedIn ? (
        <section className="rounded-xl border border-border bg-card p-4">
          <h3 className="text-ui-base font-semibold text-foreground">{t.teamShops}</h3>
          <p className="mt-1 text-ui-xs text-muted-foreground">{t.teamShopsHint}</p>
          <ul className="mt-3 flex flex-col gap-2">
            {status.shops.map((shop) => (
              <li
                key={shop.localShopId}
                className="flex flex-wrap items-center gap-2 text-ui-sm"
                data-testid="ecom-team-shop"
              >
                <span className="w-40 truncate">{shop.localName}</span>
                <span className="text-muted-foreground">→</span>
                <Select
                  value={shop.serverShopId ?? ""}
                  onValueChange={(value) =>
                    void run(() => bridge.teamSetMapping(shop.localShopId, value || null))
                  }
                >
                  <SelectTrigger className="w-48">
                    <SelectValue placeholder={t.teamPickShop}>
                      {shop.serverShopName ?? t.teamNotMapped}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {serverShops.map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {shop.serverShopId ? (
                  <>
                    <Button
                      size="sm"
                      disabled={pending || readOnly}
                      onClick={() =>
                        void run(
                          () => bridge.teamUpload(shop.localShopId),
                          (value) => t.teamUploaded.replace("{count}", String(value.sent)),
                        )
                      }
                      data-testid="ecom-team-upload"
                    >
                      {t.teamUpload}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => void run(() => bridge.teamSetMapping(shop.localShopId, null))}
                    >
                      {t.teamUnmap}
                    </Button>
                  </>
                ) : null}
                {shop.lastUpload ? (
                  <span
                    className={cn(
                      "text-ui-xs",
                      shop.lastUpload.ok ? "text-muted-foreground" : "text-destructive",
                    )}
                  >
                    {t.teamLastUpload}
                    {new Date(shop.lastUpload.at).toLocaleString()} · {shop.lastUpload.message}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
