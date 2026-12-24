// MCP（JSON-RPC 2.0）请求分发：initialize、tools/list、tools/call、ping。只做电商工具，不做资源和提示词。
// 纯逻辑，不碰网络；管道服务器把每一行 JSON 交给它。
import {
  type EcomTool,
  type EcomToolPorts,
  isEcomReadOnlyTool,
  PRODUCT_DISPLAY_NAME,
  runEcomTool,
} from "@ecom/core";
import { z } from "zod";

export const ECOM_MCP_SERVER_INFO = { name: "ecompilot", version: "1.0.0" } as const;
const DEFAULT_PROTOCOL_VERSION = "2025-06-18";

type JsonRpcId = string | number;
interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: JsonRpcId | null; result: unknown }
  | { jsonrpc: "2.0"; id: JsonRpcId | null; error: { code: number; message: string } };

const SERVER_INSTRUCTIONS =
  `${PRODUCT_DISPLAY_NAME}电商工具：查看用户的店铺和本地保存的店铺数据（导入的表格、采集的页面）。` +
  "回答里引用数字时必须说明来源（店铺、文件或页面、时间）；没有的数据就说没有，不要编造。" +
  "登录、验证码、扫码只能由用户本人在店铺窗口里完成。" +
  "要做主图、详情页、短视频时，用 ecom_visual_draft_* 把设置填成草稿；生成要用户上传商品图后自己点，你不能替用户生成或花钱。";

function isRequest(value: unknown): value is JsonRpcRequest {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { jsonrpc?: unknown }).jsonrpc === "2.0" &&
    typeof (value as { method?: unknown }).method === "string"
  );
}

export function createEcomMcpDispatcher(options: {
  tools: () => readonly EcomTool[];
  ports: () => EcomToolPorts;
  logger?: { warn: (...args: unknown[]) => void };
}) {
  const ok = (id: JsonRpcId, result: unknown): JsonRpcResponse => ({ jsonrpc: "2.0", id, result });
  const err = (id: JsonRpcId | null, code: number, message: string): JsonRpcResponse => ({
    jsonrpc: "2.0",
    id,
    error: { code, message },
  });

  /** 处理一条消息；通知（没有 id）返回 null。 */
  async function handle(message: unknown): Promise<JsonRpcResponse | null> {
    if (!isRequest(message)) return err(null, -32600, "Invalid Request");
    const { id, method, params } = message;
    if (id === undefined) return null;
    switch (method) {
      case "initialize": {
        const requested =
          typeof params?.protocolVersion === "string" ? params.protocolVersion : undefined;
        return ok(id, {
          protocolVersion: requested ?? DEFAULT_PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: ECOM_MCP_SERVER_INFO,
          instructions: SERVER_INSTRUCTIONS,
        });
      }
      case "ping":
        return ok(id, {});
      case "tools/list":
        return ok(id, {
          tools: options.tools().map((tool) => ({
            name: tool.name,
            title: tool.title,
            description: tool.description,
            inputSchema: z.toJSONSchema(tool.input, { io: "input" }),
            annotations: { readOnlyHint: isEcomReadOnlyTool(tool.name), openWorldHint: false },
          })),
        });
      case "tools/call": {
        const name = typeof params?.name === "string" ? params.name : "";
        const tool = options.tools().find((t) => t.name === name);
        if (!tool) return err(id, -32602, `Unknown tool: ${name}`);
        try {
          const outcome = await runEcomTool(tool, options.ports(), params?.arguments);
          const text = outcome.ok ? JSON.stringify(outcome.result) : outcome.message;
          return ok(id, { content: [{ type: "text", text }], isError: !outcome.ok });
        } catch (error) {
          options.logger?.warn("[ecom-ai] tool failed", name, error);
          return ok(id, {
            content: [{ type: "text", text: "工具执行失败，请稍后重试" }],
            isError: true,
          });
        }
      }
      default:
        return err(id, -32601, `Method not found: ${method}`);
    }
  }

  return { handle };
}

export type EcomMcpDispatcher = ReturnType<typeof createEcomMcpDispatcher>;
