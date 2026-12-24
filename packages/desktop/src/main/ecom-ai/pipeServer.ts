// 主进程里的本机管道服务：Windows 用命名管道，其他系统用只有本用户可读写的 Unix 套接字。
// 管道名由数据目录推出、口令首次生成后存在数据目录里，所以每次启动都一样，AI 配置不用每次改。
// 连接第一行必须是口令，之后每行一条 JSON-RPC 消息。
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { EcomMcpDispatcher } from "./mcpDispatcher.js";

/** 单行上限 1 MB，防止异常输入占满内存。 */
const MAX_LINE_BYTES = 1024 * 1024;

export interface EcomPipeEndpoint {
  pipePath: string;
  token: string;
}

/** 同一个数据目录总是同一个管道名（单实例锁保证同时只有一个 EcomPilot 在用）。 */
export function pipePathFor(dataDir: string, platform: NodeJS.Platform = process.platform): string {
  const id = createHash("sha256").update(dataDir.toLowerCase()).digest("hex").slice(0, 16);
  return platform === "win32"
    ? `\\\\.\\pipe\\ecompilot-mcp-${id}`
    : join(tmpdir(), `ecompilot-mcp-${id}.sock`);
}

/** 读取或生成口令（只有本用户能读的文件）。 */
export function loadOrCreateToken(file: string): string {
  try {
    const existing = readFileSync(file, "utf8").trim();
    if (/^[a-f0-9]{48}$/.test(existing)) return existing;
  } catch {
    // 没有就生成。
  }
  const token = randomBytes(24).toString("hex");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, token, { encoding: "utf8", mode: 0o600 });
  return token;
}

function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function startEcomPipeServer(options: {
  dispatcher: EcomMcpDispatcher;
  pipePath: string;
  token: string;
  logger?: { warn: (...args: unknown[]) => void };
}): Promise<EcomPipeEndpoint & { close(): void }> {
  const { pipePath, token } = options;
  // 上次异常退出可能留下套接字文件（Windows 命名管道随进程消失）。
  if (process.platform !== "win32") rmSync(pipePath, { force: true });
  const sockets = new Set<Socket>();

  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    let authed = false;
    let buffer = "";
    let chain = Promise.resolve();
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      if (buffer.length > MAX_LINE_BYTES && !buffer.includes("\n")) {
        socket.destroy();
        return;
      }
      let index = buffer.indexOf("\n");
      while (index >= 0) {
        const line = buffer.slice(0, index).replace(/\r$/, "");
        buffer = buffer.slice(index + 1);
        index = buffer.indexOf("\n");
        if (!authed) {
          if (!sameToken(line, token)) {
            socket.destroy();
            return;
          }
          authed = true;
          continue;
        }
        if (!line.trim()) continue;
        // 按顺序处理，回复顺序与请求一致。
        chain = chain
          .then(async () => {
            let message: unknown;
            try {
              message = JSON.parse(line);
            } catch {
              socket.write(
                `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`,
              );
              return;
            }
            const response = await options.dispatcher.handle(message);
            if (response && !socket.destroyed) socket.write(`${JSON.stringify(response)}\n`);
          })
          .catch((error: unknown) => options.logger?.warn("[ecom-ai] pipe message failed", error));
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(pipePath, () => {
      server.off("error", reject);
      if (process.platform !== "win32") {
        try {
          chmodSync(pipePath, 0o600);
        } catch {
          // 权限设置失败不影响使用（口令仍然必需）。
        }
      }
      resolve({
        pipePath,
        token,
        close() {
          for (const socket of sockets) socket.destroy();
          server.close();
          if (process.platform !== "win32") rmSync(pipePath, { force: true });
        },
      });
    });
  });
}
