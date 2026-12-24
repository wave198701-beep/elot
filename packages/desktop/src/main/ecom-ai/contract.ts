/**
 * ecom-ai 对外契约：把电商工具提供给软件里的 AI（主进程）。
 *
 * - createEcomMcpDispatcher({ tools, ports })：处理 MCP 的 initialize / tools/list / tools/call / ping。
 *   工具入参先按 ecom-core 的 zod schema 校验；失败以 isError 文本返回，不抛异常。
 * - startEcomPipeServer({ dispatcher, pipePath, token })：本机管道服务。第一行必须是口令，之后逐行 JSON-RPC。
 * - pipePathFor(dataDir) / loadOrCreateToken(file)：管道名和口令每次启动保持一致。
 * - registerEcomMcpServer({ homeDir, execPath, pipePath, token })：登记到 `<主目录>/.zcode/cli/config.json`
 *   的 mcp.servers.ecompilot；只改这一项，保留用户的开关；文件不是合法 JSON 时不动。
 * - createExternalAgents({ execPath, dataDir, pipePath, token, env, run })（M4-0a）：本机官方 Claude Code、
 *   Codex 的安装/登录/接入状态；connect/disconnect 只用它们自己的 `mcp add-json` / `mcp add` / `mcp remove`
 *   命令登记到用户级配置。从不读取、保存、转发它们的登录凭证；看接入状态只读配置里 ecompilot 这一项。
 *   env 要先用 realHomeEnv 还原真实主目录。
 * - createExternalChat({ locate, mcpConfig, dataDir, spawn, emit })（M4-0b）：在 EcomPilot 里和官方程序对话。
 *   Codex 走 `codex app-server`（thread/start 临时挂电商工具、免审批、只读沙箱、不保存会话）；Claude 走
 *   `claude -p` stream-json（只开电商工具、关内置工具、不保存会话）。回答经 emit 推 ExternalChatEvent。
 *   一个会话同一时间只答一条；官方程序退出时推 error(ended)。
 */
export type { RegisterResult } from "./cliConfig.js";
export type { EcomMcpDispatcher, JsonRpcResponse } from "./mcpDispatcher.js";
export type { EcomPipeEndpoint } from "./pipeServer.js";
export type { CliResult, CliRunner, ExternalAgents } from "./externalAgents.js";
export type { ChatProcess, ChatSpawn, ExternalChat, McpServerConfig } from "./externalChat.js";
