// 把电商工具登记进 AI 程序的用户级 MCP 配置（`<主目录>/.zcode/cli/config.json` 的 mcp.servers.ecompilot）。
// 主目录已被隔离到 EcomPilot 自己的数据目录，不会写到官方 ZCode。
// 只改 ecompilot 这一项；用户在设置里关掉（enabled: false）会保留；文件不是合法 JSON 时不动它。
// M4-11：只读的电商工具（查数、看日报、填草稿）写进 permission.allowedTools（AI 程序的「免确认」清单），
// 主对话里不再每次弹「需要权限」；会写数据的（采集、关注竞品）照旧要用户确认。只增删 mcp__ecompilot__ 开头的项。
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { buildRelayServerConfig, ECOM_MCP_SERVER_NAME } from "./relay.js";

export type RegisterResult = "written" | "unchanged" | "skipped_invalid_json" | "skipped_no_home";

export function cliConfigPath(homeDir: string): string {
  return join(homeDir, ".zcode", "cli", "config.json");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function registerEcomMcpServer(input: {
  homeDir: string | undefined;
  execPath: string;
  pipePath: string;
  token: string;
  /** 免确认的工具全名（mcp__ecompilot__…）；不传就不动免确认清单。 */
  autoApproveTools?: readonly string[];
}): RegisterResult {
  if (!input.homeDir?.trim()) return "skipped_no_home";
  const file = cliConfigPath(input.homeDir);
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") return "skipped_invalid_json";
  }
  let config: Record<string, unknown> = {};
  if (text.trim()) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (!isRecord(parsed)) return "skipped_invalid_json";
      config = parsed;
    } catch {
      return "skipped_invalid_json";
    }
  }
  const mcp = isRecord(config.mcp) ? config.mcp : {};
  const servers = isRecord(mcp.servers) ? mcp.servers : {};
  const previous = isRecord(servers[ECOM_MCP_SERVER_NAME]) ? servers[ECOM_MCP_SERVER_NAME] : {};
  const next = {
    ...buildRelayServerConfig(input),
    // 用户关掉过就保持关闭。
    enabled: previous.enabled === false ? false : true,
  };
  const updated: Record<string, unknown> = {
    ...config,
    mcp: { ...mcp, servers: { ...servers, [ECOM_MCP_SERVER_NAME]: next } },
  };
  if (input.autoApproveTools) {
    const permission = isRecord(config.permission) ? config.permission : {};
    const prefix = `mcp__${ECOM_MCP_SERVER_NAME}__`;
    const others = Array.isArray(permission.allowedTools)
      ? permission.allowedTools.filter(
          (name): name is string => typeof name === "string" && !name.startsWith(prefix),
        )
      : [];
    const ours = [
      ...new Set(input.autoApproveTools.filter((name) => name.startsWith(prefix))),
    ].sort();
    updated.permission = { ...permission, allowedTools: [...others, ...ours] };
  }
  if (JSON.stringify(updated) === JSON.stringify(config)) return "unchanged";
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.ecompilot.tmp`;
  writeFileSync(temp, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
  renameSync(temp, file);
  return "written";
}
