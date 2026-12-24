/**
 * ecom-ai 标准调用示例：启动管道服务并登记到 AI 的 MCP 配置。
 */
import type { EcomTool, EcomToolPorts } from "@ecom/core";
import {
  createEcomMcpDispatcher,
  loadOrCreateToken,
  pipePathFor,
  registerEcomMcpServer,
  startEcomPipeServer,
} from "./index.js";

export async function exampleEcomAi(
  dataDir: string,
  homeDir: string,
  tools: () => EcomTool[],
  ports: () => EcomToolPorts,
) {
  const dispatcher = createEcomMcpDispatcher({ tools, ports });
  const endpoint = await startEcomPipeServer({
    dispatcher,
    pipePath: pipePathFor(dataDir),
    token: loadOrCreateToken(`${dataDir}/ecom/mcp-token`),
  });
  registerEcomMcpServer({ homeDir, execPath: process.execPath, ...endpoint });
  return endpoint;
}
