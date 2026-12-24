// EcomPilot M4-0a：把电商工具接到本机官方 Claude Code、Codex（只用它们自己的命令，不碰登录凭证）。
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type CliRunner,
  createEcomMcpDispatcher,
  createExternalAgents,
  pipePathFor,
  realHomeEnv,
  relayScriptPath,
  startEcomPipeServer,
  writeRelayScript,
} from "../src/main/ecom-ai/index.js";

const EXEC = "C:\\Program Files\\EcomPilot\\EcomPilot.exe";
const HOME = "C:\\Users\\boss";

type Call = { command: string; args: string[]; stdin?: string };

function fakeEnv(
  files: Record<string, string>,
  responses: (call: Call) => { code: number; stdout?: string; stderr?: string },
) {
  const calls: Call[] = [];
  const run: CliRunner = async (command, args, options) => {
    const call = { command, args: [...args], stdin: options?.stdin };
    calls.push(call);
    const r = responses(call);
    return { code: r.code, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
  };
  return { calls, run, readFile: (file: string) => files[file] ?? null };
}

function setup(
  files: Record<string, string>,
  responses: (call: Call) => { code: number; stdout?: string; stderr?: string },
) {
  const dataDir = mkdtempSync(join(tmpdir(), "ecom-agents-"));
  const fake = fakeEnv(files, responses);
  const agents = createExternalAgents({
    execPath: EXEC,
    dataDir,
    pipePath: "\\\\.\\pipe\\ecompilot-mcp-test",
    token: "a".repeat(48),
    env: { USERPROFILE: HOME, HOME },
    run: fake.run,
    platform: "win32",
    readFile: fake.readFile,
  });
  return { agents, dataDir, ...fake };
}

const installed = (call: Call) => {
  if (call.command === "where.exe") {
    return { code: 0, stdout: `C:\\npm\\${call.args[0]}\r\nC:\\npm\\${call.args[0]}.cmd\r\n` };
  }
  if (call.args[0] === "--version") return { code: 0, stdout: "1.2.3\n" };
  if (call.args.join(" ") === "auth status") return { code: 0, stdout: '{"loggedIn":true}' };
  if (call.args.join(" ") === "login status") return { code: 0, stderr: "Logged in using ChatGPT" };
  return { code: 0 };
};

describe("realHomeEnv", () => {
  it("按 ECOM_REAL_HOME_JSON 还原真实主目录，并去掉记录变量", () => {
    const env = realHomeEnv(
      {
        HOME: "D:\\EcomPilot",
        USERPROFILE: "D:\\EcomPilot",
        ECOM_REAL_HOME_JSON: JSON.stringify({ HOME: null, USERPROFILE: HOME }),
        PATH: "x",
      },
      "win32",
    );
    expect(env).toEqual({ USERPROFILE: HOME, PATH: "x" });
  });
  it("没隔离过就原样返回", () => {
    expect(realHomeEnv({ HOME: "/home/a" }, "linux")).toEqual({ HOME: "/home/a" });
  });
});

describe("外部 AI 状态", () => {
  it("没装：installed false，不调用其他命令", async () => {
    const { agents, calls } = setup({}, () => ({ code: 1 }));
    const status = await agents.status("claude");
    expect(status).toMatchObject({ installed: false, connected: false, loggedIn: null });
    expect(calls).toHaveLength(1);
  });

  it("装了、登录了；Windows 用 .cmd；接入状态只读配置里 ecompilot 这一项", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "ecom-agents-"));
    const relay = relayScriptPath(dataDir);
    const files = {
      [join(HOME, ".claude.json")]: JSON.stringify({
        oauthAccount: { secret: "should-not-matter" },
        mcpServers: { ecompilot: { type: "stdio", command: EXEC, args: [relay] } },
      }),
      [join(HOME, ".codex", "config.toml")]: [
        'model = "gpt-5"',
        "[mcp_servers.ecompilot]",
        `command = ${JSON.stringify(EXEC)}`,
        `args = [${JSON.stringify(relay)}]`,
        "[mcp_servers.ecompilot.env]",
        'ELECTRON_RUN_AS_NODE = "1"',
        "[mcp_servers.other]",
        'command = "x"',
      ].join("\n"),
    };
    const fake = fakeEnv(files, installed);
    const agents = createExternalAgents({
      execPath: EXEC,
      dataDir,
      pipePath: "p",
      token: "t",
      env: { USERPROFILE: HOME },
      run: fake.run,
      platform: "win32",
      readFile: fake.readFile,
    });
    const [claude, codex] = await agents.statusAll();
    expect(claude).toMatchObject({
      installed: true,
      version: "1.2.3",
      loggedIn: true,
      connected: true,
    });
    expect(codex).toMatchObject({ installed: true, loggedIn: true, connected: true });
    expect(
      fake.calls.filter((c) => c.command !== "where.exe").every((c) => c.command.endsWith(".cmd")),
    ).toBe(true);
  });

  it("配置指向别的程序（例如开发版）时算未接入；没登录如实显示", async () => {
    const { agents } = setup(
      {
        [join(HOME, ".claude.json")]: JSON.stringify({
          mcpServers: { ecompilot: { command: "C:\\other\\electron.exe", args: ["x"] } },
        }),
      },
      (call) =>
        call.args.join(" ") === "auth status"
          ? { code: 1, stdout: '{"loggedIn":false}' }
          : installed(call),
    );
    expect(await agents.status("claude")).toMatchObject({ loggedIn: false, connected: false });
  });
});

describe("接入和移除（只用官方命令）", () => {
  it("Claude：先移除旧登记，再 mcp add-json 用户级，配置经标准输入传", async () => {
    const { agents, calls, dataDir } = setup({}, installed);
    await agents.connect("claude");
    const mcpCalls = calls.filter((c) => c.args[0] === "mcp");
    expect(mcpCalls.map((c) => c.args.join(" "))).toEqual([
      "mcp remove ecompilot -s user",
      "mcp add-json ecompilot - -s user",
    ]);
    const config = JSON.parse(mcpCalls[1]?.stdin ?? "") as Record<string, unknown>;
    expect(config).toEqual({
      type: "stdio",
      command: EXEC,
      args: [relayScriptPath(dataDir)],
      env: {
        ELECTRON_RUN_AS_NODE: "1",
        ECOMPILOT_MCP_PIPE: "\\\\.\\pipe\\ecompilot-mcp-test",
        ECOMPILOT_MCP_TOKEN: "a".repeat(48),
      },
    });
    // 转发脚本写在数据目录里
    expect(readFileSync(relayScriptPath(dataDir), "utf8")).toContain("ECOMPILOT_MCP_PIPE");
  });

  it("Codex：mcp add 带 --env，命令和脚本放在 -- 后面", async () => {
    const { agents, calls, dataDir } = setup({}, installed);
    await agents.connect("codex");
    const add = calls.find((c) => c.args[0] === "mcp" && c.args[1] === "add");
    expect(add?.args).toEqual([
      "mcp",
      "add",
      "ecompilot",
      "--env",
      "ELECTRON_RUN_AS_NODE=1",
      "--env",
      "ECOMPILOT_MCP_PIPE=\\\\.\\pipe\\ecompilot-mcp-test",
      "--env",
      `ECOMPILOT_MCP_TOKEN=${"a".repeat(48)}`,
      "--",
      EXEC,
      relayScriptPath(dataDir),
    ]);
  });

  it("登记失败如实报错；没装时提示先安装", async () => {
    const failing = setup({}, (call) =>
      call.args[1] === "add-json"
        ? { code: 1, stderr: "permission denied\nmore" }
        : installed(call),
    );
    await expect(failing.agents.connect("claude")).rejects.toThrow(
      "Claude Code 没有接入成功：permission denied",
    );
    const missing = setup({}, () => ({ code: 1 }));
    await expect(missing.agents.connect("codex")).rejects.toThrow("没找到 Codex");
  });

  it("移除：Claude 带 -s user，Codex 不带", async () => {
    const { agents, calls } = setup({}, installed);
    await agents.disconnect("claude");
    await agents.disconnect("codex");
    expect(calls.filter((c) => c.args[1] === "remove").map((c) => c.args.join(" "))).toEqual([
      "mcp remove ecompilot -s user",
      "mcp remove ecompilot",
    ]);
  });
});

describe("转发脚本文件", () => {
  it("外部 AI 用 程序 + 脚本文件 启动转发，经管道完成 initialize", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ecom-relay-"));
    const token = "b".repeat(48);
    const mcp = createEcomMcpDispatcher({ tools: () => [], ports: () => ({}) as never });
    const endpoint = await startEcomPipeServer({
      dispatcher: mcp,
      pipePath: pipePathFor(dir),
      token,
    });
    try {
      const file = writeRelayScript(dir);
      expect(writeRelayScript(dir)).toBe(file);
      const child = spawn(process.execPath, [file], {
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: "1",
          ECOMPILOT_MCP_PIPE: endpoint.pipePath,
          ECOMPILOT_MCP_TOKEN: token,
        },
        stdio: ["pipe", "pipe", "pipe"],
      });
      child.stdout.setEncoding("utf8");
      const line = new Promise<string>((resolve) => {
        let buffer = "";
        child.stdout.on("data", (chunk: string) => {
          buffer += chunk;
          if (buffer.includes("\n")) resolve(buffer.split("\n")[0] ?? "");
        });
      });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })}\n`,
      );
      expect(JSON.parse(await line)).toMatchObject({
        id: 1,
        result: { serverInfo: { name: "ecompilot" } },
      });
      child.stdin.end();
      await new Promise((resolve) => child.on("exit", resolve));
    } finally {
      endpoint.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
