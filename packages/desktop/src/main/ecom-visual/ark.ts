// 火山方舟（豆包 Seedream）出图：同步接口，一次请求返回图片。按官方文档（2026-12 核对）：
// - POST {base}/api/v3/images/generations，头 `Authorization: Bearer <Key>`；
//   body { model, prompt, image, size, response_format, watermark }；image 可用 `data:image/<格式>;base64,...`。
// - Seedream 5.x 不支持组图（sequential_image_generation 只有 4.0 支持），所以要几张就请求几次，一次一张。
// - 成功：{ created, model, data: [{ b64_json | url, size }], usage }；单张失败时 data[i].error = { code, message }。
// - 出错：{ error: { code, message } }；只按成功张数计费，失败不收费。
// - 中文提示词最多 300 字。
// 文档：https://www.volcengine.com/docs/82379/1541523 、https://www.volcengine.com/docs/82379/1824121
import { classifyVisualError, VISUAL_DEFAULT_BASES, VISUAL_PROMPT_LIMITS } from "@ecom/core";
import type { GenerateInput, GenerateResult, VisualFetch } from "./bailian.js";
import { relayErrorOf, VisualError } from "./errors.js";

export const ARK_DEFAULT_BASE = VISUAL_DEFAULT_BASES.ark;
/** 方舟文档：中文提示词最多 300 字。 */
export const ARK_PROMPT_MAX = VISUAL_PROMPT_LIMITS.ark ?? 300;

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function base(url: string): string {
  return (url.trim() || ARK_DEFAULT_BASE).replace(/\/+$/, "");
}

function errorOf(json: Json): { code: string | null; message: string } {
  const err = isRecord(json.error) ? json.error : json;
  return {
    code: typeof err.code === "string" ? err.code : null,
    message: typeof err.message === "string" ? err.message.slice(0, 200) : "",
  };
}

function withDetail(
  kind: ReturnType<typeof classifyVisualError>,
  detail: string,
  requestId: string | null,
) {
  const plain = new VisualError(kind).message;
  return new VisualError(kind, detail ? `${plain}（${detail}）` : plain, requestId);
}

export function createArkClient(options: {
  fetch: VisualFetch;
  /** 单次请求最长等多久（毫秒），默认 3 分钟。 */
  timeoutMs?: number;
}) {
  async function once(input: GenerateInput): Promise<{ image: Buffer; requestId: string | null }> {
    if (input.signal?.aborted) throw new VisualError("cancelled");
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 3 * 60_000);
    const signal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout;
    let response: Response;
    let body: unknown = null;
    try {
      response = await options.fetch(`${base(input.baseUrl)}/api/v3/images/generations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${input.key}` },
        body: JSON.stringify({
          model: input.model,
          prompt: input.prompt,
          image: input.image,
          size: input.size,
          response_format: "b64_json",
          watermark: false,
        }),
        signal,
      });
      try {
        body = await response.json();
      } catch {
        body = null;
      }
    } catch {
      if (input.signal?.aborted) throw new VisualError("cancelled");
      if (timeout.aborted) throw new VisualError("timeout");
      throw new VisualError("network");
    }
    const requestId = response.headers.get("x-request-id");
    const json = isRecord(body) ? body : {};
    if (!response.ok) {
      const relay = relayErrorOf(json, requestId);
      if (relay) throw relay;
      const { code, message } = errorOf(json);
      throw withDetail(classifyVisualError(response.status, code), message, requestId);
    }
    const data = Array.isArray(json.data) ? json.data : [];
    let failure: VisualError | null = null;
    for (const item of data) {
      if (!isRecord(item)) continue;
      if (typeof item.b64_json === "string" && item.b64_json) {
        return { image: Buffer.from(item.b64_json, "base64"), requestId };
      }
      if (isRecord(item.error)) {
        const { code, message } = errorOf(item.error);
        failure ??= withDetail(classifyVisualError(0, code), message, requestId);
      }
    }
    throw failure ?? new VisualError("server", "模型服务没有返回图片", requestId);
  }

  return {
    /** 正方形 2048，在 Seedream 4.0 / 5.x 允许的像素范围内。 */
    mainImageSize: "2048x2048",
    promptMax: ARK_PROMPT_MAX,
    async generate(input: GenerateInput): Promise<GenerateResult> {
      if ([...input.prompt].length > ARK_PROMPT_MAX) {
        throw new VisualError(
          "invalid_input",
          `提示词太长：火山方舟最多 ${ARK_PROMPT_MAX} 字，请缩短补充要求`,
        );
      }
      const images: Buffer[] = [];
      let requestId: string | null = null;
      for (let i = 0; i < input.n; i += 1) {
        try {
          const got = await once(input);
          images.push(got.image);
          requestId ??= got.requestId;
        } catch (error) {
          // 已经出了几张：留下已出的（已计费），其余算失败交给上层记账。
          if (images.length > 0 && error instanceof VisualError && error.code !== "bad_key") {
            return {
              images,
              requestId,
              partialError: { code: error.code, message: error.message },
            };
          }
          throw error;
        }
      }
      return { images, requestId };
    },
  };
}
