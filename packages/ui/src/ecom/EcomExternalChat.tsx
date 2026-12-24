// EcomPilot：「Claude / Codex」标签里的对话（M4-0b）。主进程启动本机官方 Claude Code / Codex，
// 自动带上电商工具；这里只显示文字、查了哪些工具。对话不保存，关掉页面就结束。
// 回答按 Markdown 显示（和 ZCode 主对话同一个渲染器）。图片先换成文字，不去访问回答里的图片地址；
// 只有公网 https 链接能点，点了用系统浏览器打开（M4-10），其他链接只显示文字。
// M4-11：Claude Code 可以选「用会员订阅」或「用 API Key」开对话，标题上写明这次用的是哪一种。
import {
  CHAT_MODEL_CHOICES,
  type ChatModelChoice,
  type ChatTurnModel,
  claudeApiReadiness,
  type ClaudeApiView,
  type ExternalAgentId,
  type ExternalChatMode,
  type ExternalAgentStatus,
  type ExternalChatEvent,
  isOpenableChatLink,
  safeChatMarkdown,
} from "@ecom/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { MessageResponse } from "@/components/ai-elements/message.js";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Textarea } from "@/components/ui/textarea.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import type { Text } from "./shopsText.js";

type Entry =
  | { role: "user"; text: string; model?: ChatTurnModel }
  | { role: "assistant"; text: string; tools: string[]; note: string | null };

interface Chat {
  sessionId: string;
  agent: ExternalAgentId;
  label: string;
  model: string | null;
  via: string;
}

export function EcomExternalChat({
  t,
  agents,
  apiView,
}: {
  t: Text;
  agents: ExternalAgentStatus[];
  apiView: ClaudeApiView | null;
}) {
  const bridge = getEcomShopsBridge();
  const [chat, setChat] = useState<Chat | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const platform = useOptionalPlatform();
  // 渲染器对本机/内网地址和右键「在应用内打开」会走这个回调；这里同样只放行公网 https，并且一律交给系统浏览器。
  const openLink = useCallback(
    (url: string) => {
      if (isOpenableChatLink(url)) platform?.openExternal(url);
    },
    [platform],
  );
  const [draft, setDraft] = useState("");
  // M4-16：按任务自动选档位，也可以手动指定。
  const [choice, setChoice] = useState<ChatModelChoice>("auto");
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // 收主进程推来的回答片段。
  useEffect(() => {
    if (!bridge) return;
    return bridge.onExternalChatEvent((event: ExternalChatEvent) => {
      if (event.sessionId !== sessionRef.current) return;
      if (event.kind === "error") {
        setError(event.message);
        setBusy(false);
        if (event.ended) setEnded(true);
        return;
      }
      setEntries((list) => {
        const last = list[list.length - 1];
        const current =
          last?.role === "assistant"
            ? last
            : { role: "assistant" as const, text: "", tools: [], note: null };
        const rest = last?.role === "assistant" ? list.slice(0, -1) : list;
        if (event.kind === "delta")
          return [...rest, { ...current, text: current.text + event.text }];
        if (event.kind === "tool")
          return [...rest, { ...current, tools: [...current.tools, event.tool] }];
        const note =
          event.status === "interrupted"
            ? t.chatInterrupted
            : event.status === "failed"
              ? t.chatFailed(event.message ?? "")
              : null;
        return [...rest, { ...current, note }];
      });
      if (event.kind === "done") setBusy(false);
    });
  }, [bridge, t]);

  // 离开页面时结束对话，关掉官方程序。
  useEffect(
    () => () => {
      if (sessionRef.current) void bridge?.externalChatClose(sessionRef.current);
    },
    [bridge],
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [entries]);

  if (!bridge) return null;
  const ready = agents.filter((agent) => agent.installed && agent.loggedIn !== false);
  const claude = agents.find((agent) => agent.agent === "claude" && agent.installed);
  const apiReady = apiView ? claudeApiReadiness(apiView) : { ready: false, reason: null };
  const apiLabel = apiView?.providers.find((p) => p.provider === apiView.active)?.label ?? "";

  async function start(agent: ExternalAgentStatus, mode: ExternalChatMode) {
    if (!bridge) return;
    setStarting(`${agent.agent}-${mode}`);
    setError(null);
    try {
      const result = await bridge.externalChatStart(agent.agent, mode);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      sessionRef.current = result.value.sessionId;
      setChat({ ...result.value, agent: agent.agent, label: agent.label });
      setEntries([]);
      setEnded(false);
    } finally {
      setStarting(null);
    }
  }

  async function send() {
    if (!bridge || !chat || !draft.trim() || busy) return;
    const text = draft.trim();
    setError(null);
    setBusy(true);
    setEntries((list) => [...list, { role: "user", text }]);
    setDraft("");
    const result = await bridge.externalChatSend(chat.sessionId, text, choice);
    if (!result.ok) {
      setBusy(false);
      setError(result.message);
      return;
    }
    const model = result.value;
    // 这条消息用了哪一档，显示在它下面。
    setEntries((list) => {
      const next = [...list];
      for (let i = next.length - 1; i >= 0; i -= 1) {
        const entry = next[i];
        if (entry?.role === "user" && entry.text === text && !entry.model) {
          next[i] = { ...entry, model };
          break;
        }
      }
      return next;
    });
  }

  async function end() {
    if (!bridge || !chat) return;
    await bridge.externalChatClose(chat.sessionId);
    sessionRef.current = null;
    setChat(null);
    setEntries([]);
    setBusy(false);
    setEnded(false);
    setError(null);
  }

  return (
    <section
      className="rounded-xl border border-border bg-card p-4"
      data-testid="ecom-external-chat"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-ui-base font-semibold text-foreground">
            {chat ? t.chatModel(chat.label, chat.model) : t.chatTitle}
          </h3>
          {chat ? (
            <p className="mt-1 text-ui-xs text-foreground" data-testid="ecom-chat-via">
              {t.chatVia(chat.via)}
            </p>
          ) : null}
          <p className="mt-1 text-ui-xs text-muted-foreground">{t.chatHint}</p>
        </div>
        {chat ? (
          <Button variant="outline" size="sm" className="rounded-lg" onClick={() => void end()}>
            {t.chatNew}
          </Button>
        ) : null}
      </div>

      {!chat ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {ready.map((agent) => (
            <Button
              key={agent.agent}
              size="sm"
              className="rounded-lg"
              disabled={starting !== null}
              data-testid={`ecom-chat-start-${agent.agent}`}
              onClick={() => void start(agent, "subscription")}
            >
              {starting === `${agent.agent}-subscription`
                ? t.chatStarting
                : t.chatStartSubscription(agent.label)}
            </Button>
          ))}
          {claude ? (
            <Button
              size="sm"
              variant="outline"
              className="rounded-lg"
              disabled={starting !== null || !apiReady.ready}
              title={apiReady.reason ?? undefined}
              data-testid="ecom-chat-start-claude-api"
              onClick={() => void start(claude, "api")}
            >
              {starting === "claude-api" ? t.chatStarting : t.chatStartApi(apiLabel)}
            </Button>
          ) : null}
          {claude && !apiReady.ready && apiReady.reason ? (
            <span className="self-center text-ui-xs text-muted-foreground">
              {t.chatApiNotReady(apiReady.reason)}
            </span>
          ) : null}
        </div>
      ) : (
        <>
          <div className="mt-3 flex max-h-[28rem] min-h-[8rem] flex-col gap-3 overflow-y-auto rounded-lg border border-border p-3">
            {entries.map((entry, index) =>
              entry.role === "user" ? (
                <div key={index} className="self-end max-w-[85%]">
                  <div className="rounded-lg bg-muted px-3 py-2">
                    <div className="whitespace-pre-wrap text-ui-sm text-foreground">
                      {entry.text}
                    </div>
                  </div>
                  {entry.model ? (
                    <div
                      className="mt-1 text-right text-ui-xs text-muted-foreground"
                      data-testid="ecom-chat-turn-model"
                    >
                      {t.chatTurnModel(
                        t.chatTierChoices[entry.model.tier] ?? entry.model.tier,
                        entry.model.model,
                        entry.model.reason,
                        entry.model.auto,
                      )}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div key={index} className="max-w-[95%]" data-testid="ecom-chat-answer">
                  {entry.tools.length > 0 ? (
                    <div className="mb-1 flex flex-wrap gap-1">
                      {entry.tools.map((tool, i) => (
                        <span
                          key={i}
                          className="rounded-lg border border-border px-1.5 py-0.5 text-ui-xs text-muted-foreground"
                        >
                          {t.chatTool(tool)}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <MessageResponse
                    className="min-w-0 break-words text-ui-sm text-foreground"
                    streaming={busy && index === entries.length - 1}
                    onOpenExternalUrl={openLink}
                  >
                    {safeChatMarkdown(entry.text)}
                  </MessageResponse>
                  {entry.note ? (
                    <div className="mt-1 text-ui-xs text-muted-foreground">{entry.note}</div>
                  ) : null}
                </div>
              ),
            )}
            {busy ? <div className="text-ui-xs text-muted-foreground">{t.chatThinking}</div> : null}
            {ended ? <div className="text-ui-xs text-muted-foreground">{t.chatEnded}</div> : null}
            <div ref={bottomRef} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2" title={t.chatTierHint}>
            <span className="text-ui-xs text-muted-foreground">{t.chatTierLabel}</span>
            {CHAT_MODEL_CHOICES.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={choice === id}
                data-testid={`ecom-chat-tier-${id}`}
                onClick={() => setChoice(id)}
                className={cn(
                  "rounded-lg border px-2 py-0.5 text-ui-xs",
                  choice === id
                    ? "border-[var(--ecom-accent)] bg-[var(--ecom-accent)]/10 text-foreground"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {t.chatTierChoices[id]}
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-end gap-2">
            <Textarea
              value={draft}
              disabled={ended}
              placeholder={t.chatPlaceholder}
              className="min-h-[3.5rem] flex-1 rounded-lg text-ui-sm"
              data-testid="ecom-chat-input"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void send();
                }
              }}
            />
            {busy ? (
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg"
                onClick={() => void bridge.externalChatInterrupt(chat.sessionId)}
              >
                {t.chatStop}
              </Button>
            ) : (
              <Button
                size="sm"
                className="rounded-lg"
                disabled={ended || !draft.trim()}
                data-testid="ecom-chat-send"
                onClick={() => void send()}
              >
                {t.chatSend}
              </Button>
            )}
          </div>
        </>
      )}
      {error ? <p className={cn("mt-3 text-ui-xs text-destructive")}>{error}</p> : null}
    </section>
  );
}
