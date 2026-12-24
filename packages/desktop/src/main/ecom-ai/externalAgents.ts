// M4-0a：把电商工具接到本机的官方 Claude Code、Codex（用户自己的订阅）。
//
// 规则：Anthropic 不允许第三方软件拿 Claude 订阅的登录凭证调模型或转发请求，所以这里**只调用用户自己
// 安装、自己登录的官方程序**，用它们自己的命令（`claude mcp add-json`、`codex mcp add`）登记 MCP；
// 从不读取、保存、转发两家的登录凭证。看状态时只读它们的配置文件里 ecompilot 这一项，不启动 MCP。
//
// 官方程序在用户真实的主目录下找配置；EcomPilot 主进程的 HOME/USERPROFILE 已隔离，
// 所以调用前按 ECOM_REAL_HOME_JSON 还原（见 @zcode/shared 的 ecom/homeIsolation.ts）。
import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ExternalAgentId, ExternalAgentStatus } from "@ecom/core";
import { ECOM_MCP_SERVER_NAME, RELAY_SOURCE } from "./relay.js";

export type CliResult = { code: number; stdout: string; stderr: string };
export type CliRunner = (
  command: string,
  args: readonly string[],
  options?: { stdin?: string; timeoutMs?: number },
) => Promise<CliResult>;

export class ExternalAgentError extends Error {}

const LABELS: Record<ExternalAgentId, string> = { claude: "Claude Code", codex: "Codex" };

type Env = Record<string, string | undefined>;

/** 主进程环境里记下的真实主目录；没有隔离过就原样返回。 */
export function realHomeEnv(env: Env, platform: NodeJS.Platform = process.platform): Env {
  const out: Env = { ...env };
  const key = Object.keys(out).find((k) =>
    platform === "win32" ? k.toUpperCase() === "ECOM_REAL_HOME_JSON" : k === "ECOM_REAL_HOME_JSON",
  );
  if (!key) return out;
  const raw = out[key];
  delete out[key];
  try {
    const real = JSON.parse(raw ?? "") as Record<string, unknown>;
    for (const name of ["HOME", "USERPROFILE"]) {
      const value = real[name];
      for (const existing of Object.keys(out)) {
        if (platform === "win32" ? existing.toUpperCase() === name : existing === name) {
          delete out[existing];
        }
      }
      if (typeof value === "string") out[name] = value;
    }
  } catch {
    // 记录坏了就按当前环境。
  }
  return out;
}

function homeOf(env: Env, platform: NodeJS.Platform): string | null {
  const value =
    platform === "win32" ? (env.USERPROFILE ?? env.HOME) : (env.HOME ?? env.USERPROFILE);
  return value?.trim() ? value : null;
}

/** Windows 的 .cmd 只能经 cmd.exe 运行：参数自己加引号（这里的参数都是路径、名字和口令，没有引号）。 */
function quoteForCmd(arg: string): string {
  if (/["%^&|<>\r\n]/.test(arg)) throw new ExternalAgentError("参数里有不支持的字符");
  return `"${arg}"`;
}

/** 启动官方程序（Windows 的 .cmd 经 cmd.exe，参数逐个加引号）。 */
export function spawnCli(
  command: string,
  args: readonly string[],
  options: { env: Env; cwd?: string; platform?: NodeJS.Platform },
): ChildProcess {
  const platform = options.platform ?? process.platform;
  const isCmd = platform === "win32" && /\.(cmd|bat)$/i.test(command);
  return isCmd
    ? spawn([command, ...args].map(quoteForCmd).join(" "), {
        env: options.env,
        cwd: options.cwd,
        shell: true,
        windowsHide: true,
      })
    : spawn(command, [...args], { env: options.env, cwd: options.cwd, windowsHide: true });
}

export function createCliRunner(env: Env, platform: NodeJS.Platform = process.platform): CliRunner {
  return (command, args, options = {}) =>
    new Promise((resolve) => {
      let child: ChildProcess;
      try {
        child = spawnCli(command, args, { env, platform });
      } catch (error) {
        resolve({ code: -1, stdout: "", stderr: (error as Error).message });
        return;
      }
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => child.kill(), options.timeoutMs ?? 30_000);
      child.stdout?.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
      child.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
      child.on("error", (error) => {
        clearTimeout(timer);
        resolve({ code: -1, stdout, stderr: stderr || error.message });
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ code: code ?? -1, stdout, stderr });
      });
      child.stdin?.end(options.stdin ?? "");
    });
}

/** 外部 AI 启动的 MCP 进程：EcomPilot 自带程序以 Node 方式跑这个转发脚本。 */
export function relayScriptPath(dataDir: string): string {
  return join(dataDir, "ecom", "mcp-relay.cjs");
}

export function writeRelayScript(dataDir: string): string {
  const file = relayScriptPath(dataDir);
  const content = `// EcomPilot 电商工具转发（由 EcomPilot 生成，勿改）\n${RELAY_SOURCE}\n`;
  let current = "";
  try {
    current = readFileSync(file, "utf8");
  } catch {
    // 没有就写。
  }
  if (current !== content) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content, "utf8");
  }
  return file;
}

export interface ExternalAgentsOptions {
  execPath: string;
  dataDir: string;
  pipePath: string;
  token: string;
  /** 已还原真实主目录的环境。 */
  env: Env;
  run: CliRunner;
  platform?: NodeJS.Platform;
  readFile?: (file: string) => string | null;
}

export function createExternalAgents(options: ExternalAgentsOptions) {
  const platform = options.platform ?? process.platform;
  const readFile =
    options.readFile ??
    ((file: string) => {
      try {
        return readFileSync(file, "utf8");
      } catch {
        return null;
      }
    });
  const relayFile = () => writeRelayScript(options.dataDir);

  async function locate(agent: ExternalAgentId): Promise<string | null> {
    const finder = platform === "win32" ? "where.exe" : "which";
    const found = await options.run(finder, [agent], { timeoutMs: 10_000 });
    if (found.code !== 0) return null;
    const lines = found.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (platform !== "win32") return lines[0] ?? null;
    return (
      lines.find((line) => /\.exe$/i.test(line)) ??
      lines.find((line) => /\.(cmd|bat)$/i.test(line)) ??
      null
    );
  }

  function serverConfig(file: string) {
    return {
      type: "stdio" as const,
      command: options.execPath,
      args: [file],
      env: {
        ELECTRON_RUN_AS_NODE: "1",
        ECOMPILOT_MCP_PIPE: options.pipePath,
        ECOMPILOT_MCP_TOKEN: options.token,
      },
    };
  }

  /** 只读它们的配置文件里 ecompilot 这一项，看是否指向本机这份 EcomPilot。 */
  function isConnected(agent: ExternalAgentId): boolean {
    const home = homeOf(options.env, platform);
    if (!home) return false;
    const file = relayScriptPath(options.dataDir);
    if (agent === "claude") {
      const dir = options.env.CLAUDE_CONFIG_DIR?.trim();
      const text = readFile(dir ? join(dir, ".claude.json") : join(home, ".claude.json"));
      if (!text) return false;
      try {
        const parsed = JSON.parse(text) as { mcpServers?: Record<string, unknown> };
        const entry = parsed.mcpServers?.[ECOM_MCP_SERVER_NAME] as
          | { command?: unknown; args?: unknown }
          | undefined;
        return (
          entry?.command === options.execPath &&
          Array.isArray(entry.args) &&
          entry.args.includes(file)
        );
      } catch {
        return false;
      }
    }
    const codexHome = options.env.CODEX_HOME?.trim() || join(home, ".codex");
    const text = readFile(join(codexHome, "config.toml"));
    if (!text) return false;
    const start = text.search(new RegExp(`^\\[mcp_servers\\.${ECOM_MCP_SERVER_NAME}\\]`, "m"));
    if (start < 0) return false;
    const rest = text.slice(start + 1);
    const next = rest.search(/^\[(?!mcp_servers\.ecompilot[.\]])/m);
    const section = next < 0 ? rest : rest.slice(0, next);
    // TOML 字符串里的反斜杠是转义过的。
    const plain = section.replace(/\\\\/g, "\\");
    return plain.includes(options.execPath) && plain.includes(file);
  }

  async function loggedIn(agent: ExternalAgentId, cli: string): Promise<boolean | null> {
    if (agent === "claude") {
      const result = await options.run(cli, ["auth", "status"], { timeoutMs: 20_000 });
      try {
        const parsed = JSON.parse(result.stdout) as { loggedIn?: unknown };
        return typeof parsed.loggedIn === "boolean" ? parsed.loggedIn : null;
      } catch {
        return null;
      }
    }
    const result = await options.run(cli, ["login", "status"], { timeoutMs: 20_000 });
    const text = `${result.stdout}\n${result.stderr}`;
    if (/not logged in/i.test(text)) return false;
    if (result.code === 0 && /logged in/i.test(text)) return true;
    return null;
  }

  async function status(agent: ExternalAgentId): Promise<ExternalAgentStatus> {
    const cli = await locate(agent);
    if (!cli) {
      return {
        agent,
        label: LABELS[agent],
        installed: false,
        version: null,
        loggedIn: null,
        connected: false,
      };
    }
    const [versionResult, login] = await Promise.all([
      options.run(cli, ["--version"], { timeoutMs: 20_000 }),
      loggedIn(agent, cli),
    ]);
    const version = versionResult.code === 0 ? versionResult.stdout.trim().split(/\r?\n/)[0] : "";
    return {
      agent,
      label: LABELS[agent],
      installed: true,
      version: version || null,
      loggedIn: login,
      connected: isConnected(agent),
    };
  }

  async function requireCli(agent: ExternalAgentId): Promise<string> {
    const cli = await locate(agent);
    if (!cli) throw new ExternalAgentError(`没找到 ${LABELS[agent]}，请先安装`);
    return cli;
  }

  function failed(agent: ExternalAgentId, result: CliResult): never {
    const detail = (result.stderr || result.stdout).trim().split(/\r?\n/)[0]?.slice(0, 200);
    throw new ExternalAgentError(`${LABELS[agent]} 没有接入成功${detail ? `：${detail}` : ""}`);
  }

  async function connect(agent: ExternalAgentId): Promise<ExternalAgentStatus> {
    const cli = await requireCli(agent);
    const file = relayFile();
    const config = serverConfig(file);
    if (agent === "claude") {
      await options.run(cli, ["mcp", "remove", ECOM_MCP_SERVER_NAME, "-s", "user"]);
      const added = await options.run(
        cli,
        ["mcp", "add-json", ECOM_MCP_SERVER_NAME, "-", "-s", "user"],
        { stdin: JSON.stringify(config) },
      );
      if (added.code !== 0) failed(agent, added);
    } else {
      await options.run(cli, ["mcp", "remove", ECOM_MCP_SERVER_NAME]);
      const envArgs = Object.entries(config.env).flatMap(([key, value]) => [
        "--env",
        `${key}=${value}`,
      ]);
      const added = await options.run(cli, [
        "mcp",
        "add",
        ECOM_MCP_SERVER_NAME,
        ...envArgs,
        "--",
        config.command,
        ...config.args,
      ]);
      if (added.code !== 0) failed(agent, added);
    }
    return status(agent);
  }

  async function disconnect(agent: ExternalAgentId): Promise<ExternalAgentStatus> {
    const cli = await requireCli(agent);
    const args =
      agent === "claude"
        ? ["mcp", "remove", ECOM_MCP_SERVER_NAME, "-s", "user"]
        : ["mcp", "remove", ECOM_MCP_SERVER_NAME];
    const removed = await options.run(cli, args);
    const after = await status(agent);
    if (removed.code !== 0 && after.connected) failed(agent, removed);
    return after;
  }

  return {
    locate,
    /** 外部 AI 用来启动电商工具的 MCP 配置（stdio）。 */
    serverConfig: () => serverConfig(relayFile()),
    status,
    statusAll: () => Promise.all((["claude", "codex"] as const).map(status)),
    connect,
    disconnect,
  };
}

export type ExternalAgents = ReturnType<typeof createExternalAgents>;
