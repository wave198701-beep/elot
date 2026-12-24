// EcomPilot M4-0b：在 EcomPilot 里和本机官方 Claude Code / Codex 对话（用假进程模拟官方程序的输入输出）。
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import type { ExternalChatEvent } from "@ecom/core";
import {
  type ChatProcess,
  claudeArgs,
  createExternalChat,
  translateClaudeLine,
  translateCodexNotification,
} from "../src/main/ecom-ai/index.js";

const MCP = {
  command: "C:\\EcomPilot\\EcomPilot.exe",
  args: ["C:\\data\\ecom\\mcp-relay.cjs"],
  env: { ELECTRON_RUN_AS_NODE: "1", ECOMPILOT_MCP_PIPE: "p", ECOMPILOT_MCP_TOKEN: "t" },
};

class FakeProcess extends EventEmitter implements ChatProcess {
  stdin = new PassThrough();
  stdout = new PassThrough();
  stderr = new PassThrough();
  written: Array<Record<string, unknown>> = [];
  killed = false;
  constructor(onMessage: (message: Record<string, unknown>, proc: FakeProcess) => void) {
    super();
    let buffer = "";
    this.stdin.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines.filter(Boolean)) {
        const message = JSON.parse(line) as Record<string, unknown>;
        this.written.push(message);
        // 真实程序是异步回答的
        setImmediate(() => onMessage(message, this));
      }
    });
  }
  reply(message: Record<string, unknown>) {
    this.stdout.write(`${JSON.stringify(message)}\n`);
  }
  kill() {
    this.killed = true;
    setImmediate(() => this.emit("exit", null));
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

function fakeCodex(): FakeProcess {
  return new FakeProcess((message, proc) => {
    const id = message.id;
    if (message.method === "initialize") proc.reply({ id, result: { userAgent: "codex" } });
    if (message.method === "thread/start") {
      proc.reply({ id, result: { thread: { id: "th-1" }, model: "gpt-test" } });
    }
    if (message.method === "turn/start") {
      proc.reply({ id, result: { turn: { id: "turn-1" } } });
      proc.reply({ method: "turn/started", params: { turn: { id: "turn-1" } } });
      proc.reply({
        method: "item/started",
        params: { item: { type: "mcpToolCall", server: "ecompilot", tool: "ecom_list_shops" } },
      });
      // 官方程序发来的审批请求：EcomPilot 要拒绝
      proc.reply({ id: 99, method: "item/commandExecution/requestApproval", params: {} });
      proc.reply({ method: "item/agentMessage/delta", params: { delta: "甲店" } });
      proc.reply({ method: "item/agentMessage/delta", params: { delta: "访客 800" } });
      proc.reply({
        method: "turn/completed",
        params: { turn: { id: "turn-1", status: "completed", error: null } },
      });
    }
  });
}

function setupChat(spawnProcess: () => FakeProcess) {
  const dataDir = mkdtempSync(join(tmpdir(), "ecom-chat-"));
  const events: ExternalChatEvent[] = [];
  const spawned: Array<{
    command: string;
    args: readonly string[];
    cwd: string;
    proc: FakeProcess;
  }> = [];
  const chat = createExternalChat({
    locate: async (agent) => (agent === "codex" ? "C:\\npm\\codex.cmd" : "C:\\npm\\claude.cmd"),
    mcpConfig: () => MCP,
    dataDir,
    spawn: (command, args, cwd) => {
      const proc = spawnProcess();
      spawned.push({ command, args, cwd, proc });
      return proc;
    },
    emit: (event) => events.push(event),
  });
  return { chat, events, spawned, dataDir };
}

describe("事件翻译", () => {
  it("Codex：文字片段、电商工具、回合结束、不再重试的错误", () => {
    expect(
      translateCodexNotification("s", {
        method: "item/agentMessage/delta",
        params: { delta: "你好" },
      }),
    ).toEqual({ sessionId: "s", kind: "delta", text: "你好" });
    expect(
      translateCodexNotification("s", {
        method: "item/started",
        params: { item: { type: "mcpToolCall", tool: "ecom_query_records" } },
      }),
    ).toEqual({ sessionId: "s", kind: "tool", tool: "ecom_query_records" });
    expect(
      translateCodexNotification("s", {
        method: "turn/completed",
        params: { turn: { status: "failed", error: { message: "额度用完" } } },
      }),
    ).toEqual({ sessionId: "s", kind: "done", status: "failed", message: "额度用完" });
    expect(
      translateCodexNotification("s", {
        method: "error",
        params: { error: { message: "x" }, willRetry: true },
      }),
    ).toBeNull();
    expect(
      translateCodexNotification("s", { method: "thread/tokenUsage/updated", params: {} }),
    ).toBeNull();
  });

  it("Claude：文字片段、工具（去掉 mcp 前缀）、结果", () => {
    expect(
      translateClaudeLine("s", {
        type: "stream_event",
        event: { type: "content_block_delta", delta: { type: "text_delta", text: "好" } },
      }),
    ).toEqual([{ sessionId: "s", kind: "delta", text: "好" }]);
    expect(
      translateClaudeLine("s", {
        type: "stream_event",
        event: {
          type: "content_block_start",
          content_block: { type: "tool_use", name: "mcp__ecompilot__ecom_list_shops" },
        },
      }),
    ).toEqual([{ sessionId: "s", kind: "tool", tool: "ecom_list_shops" }]);
    expect(
      translateClaudeLine("s", {
        type: "result",
        subtype: "success",
        is_error: false,
        result: "ok",
      }),
    ).toEqual([{ sessionId: "s", kind: "done", status: "completed" }]);
    expect(
      translateClaudeLine("s", {
        type: "result",
        subtype: "success",
        is_error: true,
        result: "Not logged in",
      }),
    ).toEqual([{ sessionId: "s", kind: "done", status: "failed", message: "Not logged in" }]);
  });

  it("Claude 参数：只开电商工具、关内置工具、不保存会话", () => {
    const args = claudeArgs("C:\\data\\claude-mcp.json");
    expect(args).toContain("--strict-mcp-config");
    expect(args[args.indexOf("--tools") + 1]).toBe("");
    expect(args[args.indexOf("--allowedTools") + 1]).toBe("mcp__ecompilot");
    expect(args).toContain("--no-session-persistence");
    expect(args.join(" ")).not.toMatch(/dangerously|bypassPermissions/);
  });
});

describe("Codex 对话（app-server）", () => {
  it("握手、开线程（临时挂电商工具、免审批、只读、不保存）、发消息、收回答；审批请求一律拒绝", async () => {
    const { chat, events, spawned, dataDir } = setupChat(fakeCodex);
    const started = await chat.start("codex");
    expect(started.model).toBe("gpt-test");
    const { command, args, cwd, proc } = spawned[0]!;
    expect([command, ...args]).toEqual(["C:\\npm\\codex.cmd", "app-server"]);
    expect(cwd).toBe(join(dataDir, "ecom", "agent-workspace"));
    const thread = proc.written.find((m) => m.method === "thread/start")?.params as Record<
      string,
      unknown
    >;
    expect(thread).toMatchObject({
      sandbox: "read-only",
      approvalPolicy: "never",
      ephemeral: true,
    });
    expect((thread.config as Record<string, unknown>)["mcp_servers.ecompilot"]).toEqual({
      ...MCP,
      default_tools_approval_mode: "approve",
    });
    expect(proc.written.some((m) => m.method === "initialized")).toBe(true);

    // M4-16：Codex 按档位调思考深度（"昨天" 是简单查数 → 快速档 low）。
    expect(chat.send(started.sessionId, "昨天哪个店访客最多？").model).toBe("思考深度 low");
    expect(proc.written.find((m) => m.method === "turn/start")?.params).toMatchObject({
      effort: "low",
    });
    expect(() => chat.send(started.sessionId, "再问一个")).toThrow("上一条还在回答");
    await tick();
    expect(events.map((e) => e.kind)).toEqual(["tool", "delta", "delta", "done"]);
    expect(
      events
        .filter((e) => e.kind === "delta")
        .map((e) => (e as { text: string }).text)
        .join(""),
    ).toBe("甲店访客 800");
    const declined = proc.written.find((m) => m.id === 99);
    expect(declined?.error).toBeDefined();
    // 答完可以再发
    chat.send(started.sessionId, "谢谢");
    await tick();

    chat.interrupt(started.sessionId);
    chat.close(started.sessionId);
    await tick();
    expect(proc.killed).toBe(true);
    // 主动结束不报"已退出"
    expect(events.some((e) => e.kind === "error")).toBe(false);
    expect(() => chat.send(started.sessionId, "x")).toThrow("对话已结束");
  });

  it("没登录：thread/start 失败如实报错并关掉进程", async () => {
    const proc = new FakeProcess((message, p) => {
      if (message.method === "initialize") p.reply({ id: message.id, result: {} });
      if (message.method === "thread/start")
        p.reply({ id: message.id, error: { message: "not logged in" } });
    });
    const { chat } = setupChat(() => proc);
    await expect(chat.start("codex")).rejects.toThrow("Codex 没有开始对话：not logged in");
    expect(proc.killed).toBe(true);
  });

  it("官方程序意外退出：推 error(ended)", async () => {
    const { chat, events, spawned } = setupChat(fakeCodex);
    const started = await chat.start("codex");
    spawned[0]!.proc.emit("exit", 1);
    await tick();
    expect(events).toContainEqual({
      sessionId: started.sessionId,
      kind: "error",
      message: "Codex 已退出，请重新开始对话",
      ended: true,
    });
  });
});

describe("Claude 对话（claude -p stream-json）", () => {
  it("MCP 配置写在数据目录；消息按 stream-json 写入；结果推 done；停止会结束对话", async () => {
    const { chat, events, spawned, dataDir } = setupChat(
      () =>
        new FakeProcess((message, proc) => {
          if (message.type !== "user") return;
          proc.reply({ type: "system", subtype: "init", model: "claude-test" });
          proc.reply({
            type: "stream_event",
            event: {
              type: "content_block_start",
              content_block: { type: "tool_use", name: "mcp__ecompilot__ecom_list_shops" },
            },
          });
          proc.reply({
            type: "stream_event",
            event: {
              type: "content_block_delta",
              delta: { type: "text_delta", text: "有 2 个店" },
            },
          });
          proc.reply({ type: "result", subtype: "success", is_error: false, result: "有 2 个店" });
        }),
    );
    const started = await chat.start("claude");
    const { command, args, proc } = spawned[0]!;
    expect(command).toBe("C:\\npm\\claude.cmd");
    const configFile = args[args.indexOf("--mcp-config") + 1]!;
    expect(configFile).toBe(join(dataDir, "ecom", "claude-mcp.json"));
    expect(JSON.parse(readFileSync(configFile, "utf8"))).toEqual({
      mcpServers: { ecompilot: { type: "stdio", ...MCP } },
    });

    // M4-16：简单查数自动用快速档，先切模型再发消息。
    expect(chat.send(started.sessionId, "有几个店？")).toEqual({
      tier: "quick",
      auto: true,
      reason: "简单查数或问候",
      model: "haiku",
    });
    await tick();
    expect(proc.written[0]).toEqual({
      type: "control_request",
      request_id: "ecom-model-1",
      request: { subtype: "set_model", model: "haiku" },
    });
    expect(proc.written[1]).toEqual({
      type: "user",
      message: { role: "user", content: "有几个店？" },
    });
    expect(events.map((e) => e.kind)).toEqual(["tool", "delta", "done"]);

    chat.interrupt(started.sessionId);
    await tick();
    expect(proc.killed).toBe(true);
    expect(events.slice(-2)).toEqual([
      { sessionId: started.sessionId, kind: "done", status: "interrupted" },
      {
        sessionId: started.sessionId,
        kind: "error",
        message: "已停止，请重新开始对话",
        ended: true,
      },
    ]);
  });

  it("没找到程序：提示先安装；空消息被拒绝", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "ecom-chat-"));
    const chat = createExternalChat({
      locate: async () => null,
      mcpConfig: () => MCP,
      dataDir,
      spawn: () => {
        throw new Error("不应启动");
      },
      emit: () => undefined,
    });
    await expect(chat.start("claude")).rejects.toThrow("没找到 Claude Code");
    const ok = setupChat(fakeCodex);
    const started = await ok.chat.start("codex");
    expect(() => ok.chat.send(started.sessionId, "   ")).toThrow("请先输入内容");
  });
});
