// M4-0b：在 EcomPilot 里和本机官方 Claude Code / Codex 对话（用户自己的订阅）。
//
// - Codex：官方 `codex app-server`（OpenAI 给第三方客户端的接口，标准输入输出逐行 JSON-RPC）。
//   thread/start 用临时的电商工具配置（免审批）、只读沙箱、不保存会话。
// - Claude：官方 `claude -p --input-format stream-json --output-format stream-json`，
//   只开电商工具（`--tools ""` 关掉内置工具，`--strict-mcp-config` 只用这里给的 MCP），不保存会话。
// EcomPilot 只启动官方程序、收发对话文字，从不读取、保存、转发两家的登录凭证。
// M4-11：Claude Code 也可以不用订阅，改用用户在「API Key」里填的服务商（Key 经环境变量交给 claude，不进命令行）。
// M4-16：每条消息按任务挑档位（快速 / 均衡 / 深度）：Claude Code 切模型，Codex 调思考深度；也可以手动指定。
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import {
  apiTierModel,
  CHAT_MODEL_CHOICES,
  CLAUDE_TIER_MODELS,
  CODEX_TIER_EFFORT,
  type ChatModelChoice,
  type ChatTier,
  type ChatTurnModel,
  type ExternalAgentId,
  type ExternalChatEvent,
  type ExternalChatMode,
  pickChatTier,
  PRODUCT_DISPLAY_NAME,
} from "@ecom/core";
import type { ClaudeApiCredentials } from "./claudeApiSettings.js";
import { ExternalAgentError } from "./externalAgents.js";
import { ECOM_MCP_SERVER_NAME } from "./relay.js";

/** 给外部 AI 的身份说明：只读、用电商工具查数、说中文。 */
export const EXTERNAL_CHAT_INSTRUCTIONS = [
  `你是${PRODUCT_DISPLAY_NAME}的电商运营助手，用户是网店运营或老板。`,
  "需要店铺数据、日报、告警、竞品时，先用 ecompilot 工具查，数字以工具返回为准，并说明来自哪个店、哪一天。",
  "只做分析和建议；不要改价、上下架、发消息或做任何写操作。",
  "用户要做主图、详情页、短视频时，用 ecompilot 的出图草稿工具把设置填好；生成要用户在「主图·详情」页面上传商品图后自己点，你不能替用户生成或花钱。",
  "回答用简体中文，先给结论，再给要点。",
].join("\n");

export interface ChatProcess {
  stdin: Writable | null;
  stdout: Readable | null;
  stderr: Readable | null;
  kill(): void;
  on(event: "exit", listener: (code: number | null) => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
}

/** api 为 null 时用会员订阅；否则用这份 API Key 接入（由调用方转成环境变量）。 */
export type ChatSpawn = (
  command: string,
  args: readonly string[],
  cwd: string,
  api: ClaudeApiCredentials | null,
) => ChatProcess;

export interface McpServerConfig {
  command: string;
  args: string[];
  env: Record<string, string>;
}

type Emit = (event: ExternalChatEvent) => void;
type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 工具名去掉前缀，只给界面看是哪个电商工具。 */
function toolLabel(name: string): string {
  return name.replace(/^mcp__ecompilot__/, "");
}

interface Session {
  agent: ExternalAgentId;
  busy: boolean;
  /** 发一条消息；tier 是这条消息用的档位（M4-16），返回实际用的模型或思考深度。 */
  send(text: string, tier: ChatTier): string | null;
  interrupt(): void;
  close(): void;
}

// ---------- Codex ----------

/** 把 Codex app-server 的通知翻译成界面事件（纯函数，好测）。 */
export function translateCodexNotification(
  sessionId: string,
  message: Json,
): ExternalChatEvent | null {
  const method = message.method;
  const params = isRecord(message.params) ? message.params : {};
  if (method === "item/agentMessage/delta" && typeof params.delta === "string") {
    return { sessionId, kind: "delta", text: params.delta };
  }
  if (method === "item/started" && isRecord(params.item) && params.item.type === "mcpToolCall") {
    return { sessionId, kind: "tool", tool: toolLabel(String(params.item.tool ?? "")) };
  }
  if (method === "turn/completed" && isRecord(params.turn)) {
    const status = params.turn.status;
    const error = isRecord(params.turn.error) ? String(params.turn.error.message ?? "") : "";
    return {
      sessionId,
      kind: "done",
      status:
        status === "interrupted" ? "interrupted" : status === "failed" ? "failed" : "completed",
      ...(error ? { message: error } : {}),
    };
  }
  if (method === "error" && isRecord(params.error) && params.willRetry !== true) {
    return {
      sessionId,
      kind: "error",
      message: String(params.error.message ?? "出错了"),
      ended: false,
    };
  }
  return null;
}

function startCodex(input: {
  sessionId: string;
  cli: string;
  cwd: string;
  mcp: McpServerConfig;
  spawn: ChatSpawn;
  emit: Emit;
  onExit: () => void;
}): Promise<{ session: Session; model: string | null }> {
  const { sessionId, emit } = input;
  const child = input.spawn(input.cli, ["app-server"], input.cwd, null);
  let nextId = 0;
  const pending = new Map<number, (message: Json) => void>();
  let threadId: string | null = null;
  let turnId: string | null = null;
  let ended = false;

  const write = (message: Json) =>
    child.stdin?.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  const request = (method: string, params: Json) =>
    new Promise<Json>((resolve) => {
      const id = ++nextId;
      pending.set(id, resolve);
      write({ id, method, params });
    });

  const session: Session = {
    agent: "codex",
    busy: false,
    send(text, tier) {
      if (!threadId) throw new ExternalAgentError("对话还没准备好");
      session.busy = true;
      const effort = CODEX_TIER_EFFORT[tier];
      void request("turn/start", {
        threadId,
        input: [{ type: "text", text, text_elements: [] }],
        // M4-16：Codex 模型不变，按档位调思考深度。
        effort,
      }).then((response) => {
        if (isRecord(response.error)) {
          session.busy = false;
          emit({
            sessionId,
            kind: "done",
            status: "failed",
            message: String(response.error.message ?? ""),
          });
        } else if (isRecord(response.result) && isRecord(response.result.turn)) {
          turnId = String(response.result.turn.id ?? "") || null;
        }
      });
      return `思考深度 ${effort}`;
    },
    interrupt() {
      if (threadId && turnId) void request("turn/interrupt", { threadId, turnId });
    },
    close() {
      ended = true;
      child.kill();
    },
  };

  createInterface({ input: child.stdout as Readable }).on("line", (line) => {
    let message: Json;
    try {
      const parsed: unknown = JSON.parse(line);
      if (!isRecord(parsed)) return;
      message = parsed;
    } catch {
      return;
    }
    if (typeof message.id === "number" && !message.method) {
      pending.get(message.id)?.(message);
      pending.delete(message.id);
      return;
    }
    if (message.id !== undefined && typeof message.method === "string") {
      // 审批、表单之类的请求一律拒绝：这里只用免审批的电商工具。
      write({
        id: message.id,
        error: { code: -32000, message: `${PRODUCT_DISPLAY_NAME}不处理这个请求` },
      });
      return;
    }
    if (
      message.method === "turn/started" &&
      isRecord(message.params) &&
      isRecord(message.params.turn)
    ) {
      turnId = String(message.params.turn.id ?? "") || turnId;
    }
    const event = translateCodexNotification(sessionId, message);
    if (event?.kind === "done") {
      session.busy = false;
      turnId = null;
    }
    if (event) emit(event);
  });

  return new Promise((resolve, reject) => {
    child.on("error", (error) => {
      ended = true;
      reject(new ExternalAgentError(`Codex 启动失败：${error.message}`));
    });
    child.on("exit", () => {
      if (!ended)
        emit({ sessionId, kind: "error", message: "Codex 已退出，请重新开始对话", ended: true });
      ended = true;
      for (const resolvePending of pending.values())
        resolvePending({ error: { message: "已退出" } });
      pending.clear();
      input.onExit();
    });
    void (async () => {
      const init = await request("initialize", {
        clientInfo: { name: "ecompilot", title: PRODUCT_DISPLAY_NAME, version: "1.0.0" },
        capabilities: { experimentalApi: false, requestAttestation: false },
      });
      if (isRecord(init.error))
        throw new ExternalAgentError(`Codex 没有启动成功：${String(init.error.message ?? "")}`);
      write({ method: "initialized" });
      const started = await request("thread/start", {
        cwd: input.cwd,
        sandbox: "read-only",
        approvalPolicy: "never",
        ephemeral: true,
        developerInstructions: EXTERNAL_CHAT_INSTRUCTIONS,
        config: {
          [`mcp_servers.${ECOM_MCP_SERVER_NAME}`]: {
            command: input.mcp.command,
            args: input.mcp.args,
            env: input.mcp.env,
            // 电商工具只读查数，免逐次审批。
            default_tools_approval_mode: "approve",
          },
        },
      });
      if (!isRecord(started.result) || !isRecord(started.result.thread)) {
        const detail = isRecord(started.error) ? String(started.error.message ?? "") : "";
        throw new ExternalAgentError(
          `Codex 没有开始对话${detail ? `：${detail}` : ""}（是否已登录？）`,
        );
      }
      threadId = String(started.result.thread.id);
      resolve({
        session,
        model: typeof started.result.model === "string" ? started.result.model : null,
      });
    })().catch((error: unknown) => {
      ended = true;
      child.kill();
      reject(
        error instanceof ExternalAgentError ? error : new ExternalAgentError("Codex 没有启动成功"),
      );
    });
  });
}

// ---------- Claude ----------

/** 把 claude stream-json 的一行翻译成界面事件（纯函数，好测）。 */
export function translateClaudeLine(sessionId: string, message: Json): ExternalChatEvent[] {
  if (message.type === "stream_event" && isRecord(message.event)) {
    const event = message.event;
    if (
      event.type === "content_block_delta" &&
      isRecord(event.delta) &&
      event.delta.type === "text_delta"
    ) {
      return [{ sessionId, kind: "delta", text: String(event.delta.text ?? "") }];
    }
    if (
      event.type === "content_block_start" &&
      isRecord(event.content_block) &&
      event.content_block.type === "tool_use"
    ) {
      return [{ sessionId, kind: "tool", tool: toolLabel(String(event.content_block.name ?? "")) }];
    }
    return [];
  }
  if (message.type === "result") {
    const failed = message.is_error === true || message.subtype !== "success";
    const text = typeof message.result === "string" ? message.result : "";
    return [
      {
        sessionId,
        kind: "done",
        status: failed ? "failed" : "completed",
        ...(failed && text ? { message: text.slice(0, 300) } : {}),
      },
    ];
  }
  return [];
}

export function claudeArgs(mcpConfigFile: string, model?: string): string[] {
  return [
    ...(model ? ["--model", model] : []),
    "-p",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--mcp-config",
    mcpConfigFile,
    "--strict-mcp-config",
    "--tools",
    "",
    "--allowedTools",
    `mcp__${ECOM_MCP_SERVER_NAME}`,
    "--no-session-persistence",
    "--append-system-prompt",
    EXTERNAL_CHAT_INSTRUCTIONS.replace(/\n/g, " "),
  ];
}

function startClaude(input: {
  sessionId: string;
  cli: string;
  cwd: string;
  mcpConfigFile: string;
  api: ClaudeApiCredentials | null;
  spawn: ChatSpawn;
  emit: Emit;
  onExit: () => void;
}): Promise<{ session: Session; model: string | null }> {
  const { sessionId, emit } = input;
  const child = input.spawn(
    input.cli,
    claudeArgs(input.mcpConfigFile, input.api?.model),
    input.cwd,
    input.api,
  );
  let ended = false;
  let interrupted = false;
  let currentModel: string | null = input.api?.model ?? null;
  let controlId = 0;
  const session: Session = {
    agent: "claude",
    busy: false,
    send(text, tier) {
      session.busy = true;
      interrupted = false;
      // M4-16：档位对应的模型和现在的不同，先切模型（官方程序的 set_model 控制消息），再发这条消息。
      const target = input.api
        ? apiTierModel(input.api.provider, input.api.model, tier)
        : CLAUDE_TIER_MODELS[tier];
      if (target !== currentModel) {
        controlId += 1;
        child.stdin?.write(
          `${JSON.stringify({
            type: "control_request",
            request_id: `ecom-model-${controlId}`,
            request: { subtype: "set_model", model: target },
          })}\n`,
        );
        currentModel = target;
      }
      child.stdin?.write(
        `${JSON.stringify({ type: "user", message: { role: "user", content: text } })}\n`,
      );
      return target;
    },
    interrupt() {
      // stream-json 模式没有单独的停止指令：结束进程，界面提示重新开始。
      interrupted = true;
      ended = true;
      child.kill();
      session.busy = false;
      emit({ sessionId, kind: "done", status: "interrupted" });
    },
    close() {
      ended = true;
      child.kill();
    },
  };
  let model: string | null = null;
  createInterface({ input: child.stdout as Readable }).on("line", (line) => {
    let message: Json;
    try {
      const parsed: unknown = JSON.parse(line);
      if (!isRecord(parsed)) return;
      message = parsed;
    } catch {
      return;
    }
    if (
      message.type === "system" &&
      message.subtype === "init" &&
      typeof message.model === "string"
    ) {
      model = message.model;
    }
    for (const event of translateClaudeLine(sessionId, message)) {
      if (event.kind === "done") session.busy = false;
      emit(event);
    }
  });
  return new Promise((resolve, reject) => {
    child.on("error", (error) => {
      ended = true;
      reject(new ExternalAgentError(`Claude Code 启动失败：${error.message}`));
    });
    child.on("exit", () => {
      if (!ended) {
        emit({
          sessionId,
          kind: "error",
          message: input.api
            ? "Claude Code 已退出（API Key、地址或模型名对不对？），请检查后重新开始对话"
            : "Claude Code 已退出（是否已登录？），请重新开始对话",
          ended: true,
        });
      } else if (interrupted) {
        emit({ sessionId, kind: "error", message: "已停止，请重新开始对话", ended: true });
      }
      ended = true;
      input.onExit();
    });
    // claude 收到第一条消息才输出 init；进程起来就算准备好。
    resolve({ session, model });
  });
}

// ---------- 会话管理 ----------

export function createExternalChat(options: {
  locate: (agent: ExternalAgentId) => Promise<string | null>;
  mcpConfig: () => McpServerConfig;
  dataDir: string;
  spawn: ChatSpawn;
  emit: Emit;
  /** 「用 API Key 对话」时取当前选中那家的接入信息（没设置好会抛出说明）。 */
  claudeApi?: () => ClaudeApiCredentials;
}) {
  const sessions = new Map<string, Session>();
  const workDir = join(options.dataDir, "ecom", "agent-workspace");

  function get(sessionId: unknown): Session {
    const session = typeof sessionId === "string" ? sessions.get(sessionId) : undefined;
    if (!session) throw new ExternalAgentError("对话已结束，请重新开始");
    return session;
  }

  return {
    async start(
      agent: ExternalAgentId,
      mode: ExternalChatMode = "subscription",
    ): Promise<{ sessionId: string; model: string | null; via: string }> {
      if (mode === "api" && agent !== "claude") {
        throw new ExternalAgentError("API Key 只能给 Claude Code 用");
      }
      if (mode === "api" && !options.claudeApi)
        throw new ExternalAgentError("当前版本不支持 API Key");
      // 先检查 Key 设置好了没有，再去找程序。
      const api = mode === "api" && options.claudeApi ? options.claudeApi() : null;
      const cli = await options.locate(agent);
      if (!cli)
        throw new ExternalAgentError(
          agent === "claude" ? "没找到 Claude Code，请先安装" : "没找到 Codex，请先安装",
        );
      mkdirSync(workDir, { recursive: true });
      const sessionId = randomUUID();
      const mcp = options.mcpConfig();
      const onExit = () => sessions.delete(sessionId);
      let started: { session: Session; model: string | null };
      if (agent === "codex") {
        started = await startCodex({
          sessionId,
          cli,
          cwd: workDir,
          mcp,
          spawn: options.spawn,
          emit: options.emit,
          onExit,
        });
      } else {
        // MCP 配置里有本机管道口令：写在 EcomPilot 自己的数据目录，只有本用户能读。
        const mcpConfigFile = join(options.dataDir, "ecom", "claude-mcp.json");
        writeFileSync(
          mcpConfigFile,
          JSON.stringify({ mcpServers: { [ECOM_MCP_SERVER_NAME]: { type: "stdio", ...mcp } } }),
          { encoding: "utf8", mode: 0o600 },
        );
        started = await startClaude({
          sessionId,
          cli,
          cwd: workDir,
          mcpConfigFile,
          api,
          spawn: options.spawn,
          emit: options.emit,
          onExit,
        });
      }
      sessions.set(sessionId, started.session);
      return {
        sessionId,
        model: api ? api.model : started.model,
        via: api ? `API Key · ${api.label}` : "会员订阅",
      };
    },
    send(sessionId: unknown, text: unknown, choice: unknown = "auto"): ChatTurnModel {
      const session = get(sessionId);
      if (typeof text !== "string" || !text.trim()) throw new ExternalAgentError("请先输入内容");
      if (text.length > 20_000) throw new ExternalAgentError("内容太长了");
      if (session.busy) throw new ExternalAgentError("上一条还在回答，请稍等或先停止");
      const picked = pickChatTier(
        CHAT_MODEL_CHOICES.includes(choice as ChatModelChoice)
          ? (choice as ChatModelChoice)
          : "auto",
        text,
      );
      const model = session.send(text, picked.tier);
      return { ...picked, model };
    },
    interrupt(sessionId: unknown): null {
      get(sessionId).interrupt();
      return null;
    },
    close(sessionId: unknown): null {
      const session = typeof sessionId === "string" ? sessions.get(sessionId) : undefined;
      session?.close();
      if (typeof sessionId === "string") sessions.delete(sessionId);
      return null;
    },
    closeAll(): void {
      for (const session of sessions.values()) session.close();
      sessions.clear();
    },
  };
}

export type ExternalChat = ReturnType<typeof createExternalChat>;
