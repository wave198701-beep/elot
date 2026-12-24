// 阿里云百炼（通义万相）出图：异步任务 + 轮询。按官方文档（2026-12 核对）：
// - 创建：POST {base}/api/v1/services/aigc/image-generation/generation，头 `X-DashScope-Async: enable`；
//   body { model, input: { messages: [{ role: "user", content: [{ image }, { text }] }] }, parameters: { size, n, watermark } }；
//   图片可用 `data:{MIME};base64,...`（wan2.7 单张不超过 20 MB）。
// - 查询：GET {base}/api/v1/tasks/{task_id}；task_status：PENDING / RUNNING / SUCCEEDED / FAILED / CANCELED / UNKNOWN；
//   成功时图片地址在 output.choices[].message.content[].image（24 小时有效）。
// - 出错：{ code, message, request_id }；任务失败时 output.code / output.message。按成功张数计费，失败不收费。
// 文档：https://help.aliyun.com/zh/model-studio/wan-image-generation-and-editing-api-reference
import { classifyVisualError, type VisualErrorCode } from "@ecom/core";
import { relayErrorOf, VisualError } from "./errors.js";

export const BAILIAN_DEFAULT_BASE = "https://dashscope.aliyuncs.com";

export type VisualFetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface GenerateInput {
  key: string;
  baseUrl: string;
  model: string;
  prompt: string;
  /** data URI */
  image: string;
  n: number;
  /** 例如 "1440*1440" */
  size: string;
  signal?: AbortSignal;
}

export interface GenerateResult {
  images: Buffer[];
  requestId: string | null;
  /** 只出了一部分时，剩下那部分为什么失败。 */
  partialError?: { code: VisualErrorCode; message: string };
}

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function base(url: string): string {
  return (url.trim() || BAILIAN_DEFAULT_BASE).replace(/\/+$/, "");
}

export function createBailianClient(options: {
  fetch: VisualFetch;
  sleep?: (ms: number) => Promise<void>;
  /** 最长等多久（毫秒），默认 5 分钟。 */
  timeoutMs?: number;
  now?: () => number;
}) {
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? (() => Date.now());

  async function call(url: string, init: RequestInit, signal?: AbortSignal): Promise<Json> {
    if (signal?.aborted) throw new VisualError("cancelled");
    let response: Response;
    try {
      response = await options.fetch(url, { ...init, signal });
    } catch {
      if (signal?.aborted) throw new VisualError("cancelled");
      throw new VisualError("network");
    }
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const json = isRecord(body) ? body : {};
    if (!response.ok) {
      const relay = relayErrorOf(json);
      if (relay) throw relay;
      const code = typeof json.code === "string" ? json.code : null;
      const requestId = typeof json.request_id === "string" ? json.request_id : null;
      const kind = classifyVisualError(response.status, code);
      throw new VisualError(kind, undefined, requestId);
    }
    return json;
  }

  async function download(url: string, signal?: AbortSignal): Promise<Buffer> {
    if (!/^https:\/\//i.test(url)) throw new VisualError("server", "模型服务返回的图片地址不安全");
    let response: Response;
    try {
      response = await options.fetch(url, { signal });
    } catch {
      if (signal?.aborted) throw new VisualError("cancelled");
      throw new VisualError("network", "图片下载失败，请检查网络");
    }
    if (!response.ok) throw new VisualError("server", "图片下载失败");
    return Buffer.from(await response.arrayBuffer());
  }

  return {
    async generate(input: GenerateInput): Promise<GenerateResult> {
      const root = base(input.baseUrl);
      const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.key}`,
      };
      const created = await call(
        `${root}/api/v1/services/aigc/image-generation/generation`,
        {
          method: "POST",
          headers: { ...headers, "X-DashScope-Async": "enable" },
          body: JSON.stringify({
            model: input.model,
            input: {
              messages: [
                { role: "user", content: [{ image: input.image }, { text: input.prompt }] },
              ],
            },
            parameters: { size: input.size, n: input.n, watermark: false },
          }),
        },
        input.signal,
      );
      const requestId = typeof created.request_id === "string" ? created.request_id : null;
      const output = isRecord(created.output) ? created.output : {};
      const taskId = typeof output.task_id === "string" ? output.task_id : null;
      if (!taskId) throw new VisualError("server", "模型服务没有返回任务编号", requestId);

      const deadline = now() + (options.timeoutMs ?? 5 * 60_000);
      let wait = 3_000;
      for (;;) {
        await sleep(wait);
        wait = Math.min(wait + 2_000, 10_000);
        if (input.signal?.aborted) throw new VisualError("cancelled", undefined, requestId);
        const polled = await call(
          `${root}/api/v1/tasks/${encodeURIComponent(taskId)}`,
          { method: "GET", headers: { Authorization: `Bearer ${input.key}` } },
          input.signal,
        );
        const task = isRecord(polled.output) ? polled.output : {};
        const status = task.task_status;
        if (status === "SUCCEEDED") {
          const urls: string[] = [];
          const choices = Array.isArray(task.choices) ? task.choices : [];
          for (const choice of choices) {
            const content =
              isRecord(choice) && isRecord(choice.message) ? choice.message.content : null;
            for (const item of Array.isArray(content) ? content : []) {
              if (isRecord(item) && typeof item.image === "string") urls.push(item.image);
            }
          }
          if (urls.length === 0) throw new VisualError("server", "模型服务没有返回图片", requestId);
          const images: Buffer[] = [];
          for (const url of urls) images.push(await download(url, input.signal));
          return { images, requestId };
        }
        if (status === "FAILED" || status === "CANCELED" || status === "UNKNOWN") {
          const code = typeof task.code === "string" ? task.code : null;
          // 状态码 0：只按错误码分类，认不出的算服务出错。
          const kind = status === "CANCELED" ? "cancelled" : classifyVisualError(0, code);
          const detail = typeof task.message === "string" ? task.message.slice(0, 200) : "";
          const base = new VisualError(kind).message;
          throw new VisualError(kind, detail ? `${base}（${detail}）` : base, requestId);
        }
        if (now() > deadline) throw new VisualError("timeout", undefined, requestId);
      }
    },
  };
}
