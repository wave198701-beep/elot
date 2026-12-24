// ecom-ai 入口：把电商工具以 MCP 的形式提供给软件里的 AI（主进程）。工具本身定义在 ecom-core（aiTools.ts）。
export { cliConfigPath, registerEcomMcpServer } from "./cliConfig.js";
export type { RegisterResult } from "./cliConfig.js";
export { createEcomMcpDispatcher, ECOM_MCP_SERVER_INFO } from "./mcpDispatcher.js";
export type { EcomMcpDispatcher, JsonRpcResponse } from "./mcpDispatcher.js";
export { loadOrCreateToken, pipePathFor, startEcomPipeServer } from "./pipeServer.js";
export type { EcomPipeEndpoint } from "./pipeServer.js";
export { buildRelayServerConfig, ECOM_MCP_SERVER_NAME, RELAY_SOURCE } from "./relay.js";
export {
  createCliRunner,
  createExternalAgents,
  ExternalAgentError,
  realHomeEnv,
  relayScriptPath,
  writeRelayScript,
} from "./externalAgents.js";
export type { CliResult, CliRunner, ExternalAgents } from "./externalAgents.js";
export { spawnCli } from "./externalAgents.js";
export {
  claudeArgs,
  createExternalChat,
  EXTERNAL_CHAT_INSTRUCTIONS,
  translateClaudeLine,
  translateCodexNotification,
} from "./externalChat.js";
export type { ChatProcess, ChatSpawn, ExternalChat, McpServerConfig } from "./externalChat.js";
export {
  claudeApiSettingsPath,
  claudeChatEnv,
  createClaudeApiSettings,
} from "./claudeApiSettings.js";
export type {
  ClaudeApiCredentials,
  ClaudeApiSecretBox,
  ClaudeApiSettingsStore,
} from "./claudeApiSettings.js";
