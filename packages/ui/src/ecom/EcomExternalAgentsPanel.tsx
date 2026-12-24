// EcomPilot：「Claude / Codex」标签（M4-0a）：本机官方 Claude Code、Codex 的安装、登录、接入情况，一键接入电商工具。
// 只调用用户自己安装、自己登录的官方程序；登录由用户在终端里自己做，这里不碰登录信息。
// M4-11：下面多一块「API Key 接入 Claude」，对话可以选用会员订阅还是 API Key。
import type { ClaudeApiView, ExternalAgentId, ExternalAgentStatus } from "@ecom/core";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { EcomClaudeApiCard } from "./EcomClaudeApiCard.js";
import { EcomExternalChat } from "./EcomExternalChat.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import type { Text } from "./shopsText.js";

const LOGIN_COMMAND: Record<ExternalAgentId, string> = {
  claude: "claude auth login",
  codex: "codex login",
};

export function EcomExternalAgentsPanel({ t }: { t: Text }) {
  const bridge = getEcomShopsBridge();
  const [agents, setAgents] = useState<ExternalAgentStatus[] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState<ExternalAgentId | "all" | null>(null);
  const [apiView, setApiView] = useState<ClaudeApiView | null>(null);

  const reload = useCallback(async () => {
    if (!bridge) return;
    setPending("all");
    try {
      const result = await bridge.externalAgentsStatus();
      if (result.ok) setAgents(result.value);
      else setMessage({ ok: false, text: result.message });
    } finally {
      setPending(null);
    }
  }, [bridge]);

  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    if (!bridge) return;
    void bridge.claudeApiView().then((result) => {
      if (result.ok) setApiView(result.value);
    });
  }, [bridge]);
  if (!bridge) return null;

  async function act(agent: ExternalAgentStatus, connect: boolean) {
    if (!bridge) return;
    setPending(agent.agent);
    setMessage(null);
    try {
      const result = connect
        ? await bridge.externalAgentConnect(agent.agent)
        : await bridge.externalAgentDisconnect(agent.agent);
      if (!result.ok) {
        setMessage({ ok: false, text: result.message });
        return;
      }
      setAgents(
        (list) => list?.map((item) => (item.agent === agent.agent ? result.value : item)) ?? null,
      );
      setMessage({
        ok: true,
        text: connect ? t.agentsConnectedDone(agent.label) : t.agentsDisconnectedDone(agent.label),
      });
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <section
        className="rounded-xl border border-border bg-card p-4"
        data-testid="ecom-external-agents"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-ui-base font-semibold text-foreground">{t.agentsTitle}</h3>
            <p className="mt-1 text-ui-xs text-muted-foreground">{t.agentsHint}</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="rounded-lg"
            disabled={pending !== null}
            onClick={() => void reload()}
          >
            {t.agentsRefresh}
          </Button>
        </div>

        {agents === null ? (
          <p className="mt-4 text-ui-sm text-muted-foreground">{t.agentsLoading}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2">
            {agents.map((agent) => (
              <li
                key={agent.agent}
                data-testid={`ecom-agent-${agent.agent}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-ui-sm font-medium text-foreground">
                    {agent.label}
                    {agent.version ? (
                      <span className="ml-2 text-ui-xs font-normal text-muted-foreground">
                        {agent.version}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-ui-xs text-muted-foreground">
                    {!agent.installed ? (
                      <span>
                        {t.agentsNotInstalled} · {t.agentsInstallHint}
                      </span>
                    ) : (
                      <>
                        <span className={cn(agent.loggedIn === false && "text-amber-600")}>
                          {agent.loggedIn === true
                            ? t.agentsLoggedIn
                            : agent.loggedIn === false
                              ? `${t.agentsLoggedOut}（${LOGIN_COMMAND[agent.agent]}）`
                              : t.agentsLoginUnknown}
                        </span>
                        <span className={cn(agent.connected && "text-foreground")}>
                          {agent.connected ? t.agentsConnected : t.agentsNotConnected}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                {agent.installed ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      className="rounded-lg"
                      variant={agent.connected ? "outline" : "default"}
                      disabled={pending !== null}
                      data-testid={`ecom-agent-${agent.agent}-connect`}
                      onClick={() => void act(agent, true)}
                    >
                      {agent.connected ? t.agentsReconnect : t.agentsConnect}
                    </Button>
                    {agent.connected ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-lg"
                        disabled={pending !== null}
                        data-testid={`ecom-agent-${agent.agent}-disconnect`}
                        onClick={() => void act(agent, false)}
                      >
                        {t.agentsDisconnect}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {message ? (
          <p
            className={cn(
              "mt-3 text-ui-xs",
              message.ok ? "text-muted-foreground" : "text-destructive",
            )}
          >
            {message.text}
          </p>
        ) : null}
      </section>
      <EcomClaudeApiCard view={apiView} onChange={setApiView} />
      {agents ? <EcomExternalChat t={t} agents={agents} apiView={apiView} /> : null}
    </div>
  );
}
