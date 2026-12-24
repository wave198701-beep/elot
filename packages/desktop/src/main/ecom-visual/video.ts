// 图生视频（M4-7）：两家都是"提交任务 → 轮询 → 下载 mp4"。2026-12 按两家文档核对：
// - 百炼（万相）：POST {base}/api/v1/services/aigc/video-generation/video-synthesis，头 `X-DashScope-Async: enable`；
//   wan2.7 起用 input.media = [{ type: "first_frame", url }]，更早的 wan2.6/2.5/2.2/2.1 用 input.img_url；
//   parameters { resolution: "720P" | "1080P", duration, prompt_extend, watermark }。
//   查询 GET {base}/api/v1/tasks/{task_id}：PENDING / RUNNING / SUCCEEDED / FAILED / CANCELED / UNKNOWN；
//   成功时 output.video_url（24 小时有效），usage.duration 是计费秒数。
//   文档：https://help.aliyun.com/zh/model-studio/image-to-video-general-api-reference
// - 方舟（Seedance）：POST {base}/api/v3/contents/generations/tasks，
//   body { model, content: [{ type: "text", text }, { type: "image_url", image_url: { url }, role: "first_frame" }],
//   resolution: "720p" | "1080p", ratio: "adaptive", duration, watermark, generate_audio }；
//   查询 GET …/tasks/{id}：queued / running / succeeded / failed / expired / cancelled；成功时 content.video_url（24 小时有效）、
//   duration 是实际秒数（可能和请求的不同）；失败时 error { code, message }。
//   文档：https://docs.volcengine.com/docs/ark/create-video-generation-task-api （错误码表这次没读到，按状态码和码名关键词分类）
// 两家图片都可以直接传 data URI。不自动重试（避免重复扣费）。任务提交后取消只是不再等：服务商可能仍会生成并计费。
import { classifyVisualError, type VisualErrorCode } from "@ecom/core";
import type { VisualFetch } from "./bailian.js";
import { relayErrorOf, VisualError } from "./errors.js";

export interface VideoInput {
  key: string;
  baseUrl: string;
  model: string;
  prompt: string;
  /** 首帧图片 data URI。 */
  image: string;
  duration: number;
  resolution: "720p" | "1080p";
  signal?: AbortSignal;
  /** 任务提交成功后马上告诉上层任务编号（写进账单，方便到控制台对账）。 */
  onSubmitted?: (taskId: string) => void;
}

export interface VideoResult {
  video: Buffer;
  /** 计费 / 实际秒数。 */
  seconds: number;
  taskId: string;
}

export interface VideoClient {
  generateVideo(input: VideoInput): Promise<VideoResult>;
}

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

export const SUBMITTED_STOP_MESSAGE =
  "已停止等待。任务已经提交，服务商可能仍会生成并计费，可凭任务编号到控制台查看";

interface Common {
  fetch: VisualFetch;
  sleep?: (ms: number) => Promise<void>;
  /** 最长等多久（毫秒），默认 20 分钟。 */
  timeoutMs?: number;
  now?: () => number;
}

function errorParts(json: Json): { code: string | null; message: string } {
  const err = isRecord(json.error) ? json.error : json;
  return { code: str(err.code), message: (str(err.message) ?? "").slice(0, 200) };
}

function withDetail(kind: VisualErrorCode, detail: string, id: string | null): VisualError {
  const plain = new VisualError(kind).message;
  return new VisualError(kind, detail ? `${plain}（${detail}）` : plain, id);
}

function createRunner(options: Common) {
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? (() => Date.now());

  async function call(
    url: string,
    init: RequestInit,
    signal: AbortSignal | undefined,
    taskId: string | null,
  ): Promise<Json> {
    if (signal?.aborted) throw stopped(taskId);
    let response: Response;
    try {
      response = await options.fetch(url, { ...init, signal });
    } catch {
      if (signal?.aborted) throw stopped(taskId);
      throw new VisualError("network", undefined, taskId);
    }
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const json = isRecord(body) ? body : {};
    if (!response.ok) {
      const relay = relayErrorOf(json, taskId);
      if (relay) throw relay;
      const { code, message } = errorParts(json);
      throw withDetail(classifyVisualError(response.status, code), message, taskId);
    }
    return json;
  }

  function stopped(taskId: string | null): VisualError {
    return taskId
      ? new VisualError("cancelled", SUBMITTED_STOP_MESSAGE, taskId)
      : new VisualError("cancelled");
  }

  async function download(url: string, signal: AbortSignal | undefined, taskId: string) {
    if (!/^https:\/\//i.test(url))
      throw new VisualError("server", "模型服务返回的视频地址不安全", taskId);
    let response: Response;
    try {
      response = await options.fetch(url, { signal });
    } catch {
      if (signal?.aborted) throw stopped(taskId);
      throw new VisualError("network", "视频下载失败，请检查网络（链接 24 小时内有效）", taskId);
    }
    if (!response.ok) throw new VisualError("server", "视频下载失败", taskId);
    return Buffer.from(await response.arrayBuffer());
  }

  /** 轮询到出结果：poll 返回 null 表示还在跑。间隔 10 秒起，每次加 5 秒，最长 15 秒。 */
  async function waitFor<T>(
    taskId: string,
    signal: AbortSignal | undefined,
    poll: () => Promise<T | null>,
  ): Promise<T> {
    const deadline = now() + (options.timeoutMs ?? 20 * 60_000);
    let wait = 10_000;
    for (;;) {
      await sleep(wait);
      wait = Math.min(wait + 5_000, 15_000);
      if (signal?.aborted) throw stopped(taskId);
      const result = await poll();
      if (result !== null) return result;
      if (now() > deadline) {
        throw new VisualError(
          "timeout",
          "等了 20 分钟还没生成好，已停止等待。服务商可能仍会生成并计费，可凭任务编号到控制台查看",
          taskId,
        );
      }
    }
  }

  return { call, download, waitFor, stopped };
}

const root = (url: string, fallback: string) => (url.trim() || fallback).replace(/\/+$/, "");

export const BAILIAN_VIDEO_DEFAULT_BASE = "https://dashscope.aliyuncs.com";

/** wan2.6 及更早的万相图生视频用旧格式（input.img_url）。 */
export function bailianLegacyVideoModel(model: string): boolean {
  return /^wanx?2\.[0-6](\D|$)/i.test(model.trim());
}

export function createBailianVideoClient(options: Common): VideoClient {
  const run = createRunner(options);
  return {
    async generateVideo(input) {
      const base = root(input.baseUrl, BAILIAN_VIDEO_DEFAULT_BASE);
      const auth = { Authorization: `Bearer ${input.key}` };
      const legacy = bailianLegacyVideoModel(input.model);
      const created = await run.call(
        `${base}/api/v1/services/aigc/video-generation/video-synthesis`,
        {
          method: "POST",
          headers: { ...auth, "Content-Type": "application/json", "X-DashScope-Async": "enable" },
          body: JSON.stringify({
            model: input.model,
            input: legacy
              ? { prompt: input.prompt, img_url: input.image }
              : { prompt: input.prompt, media: [{ type: "first_frame", url: input.image }] },
            parameters: {
              resolution: input.resolution.toUpperCase(),
              duration: input.duration,
              // 不让服务端改写提示词，免得丢掉"不要出现文字"等要求。
              prompt_extend: false,
              watermark: false,
            },
          }),
        },
        input.signal,
        null,
      );
      const output = isRecord(created.output) ? created.output : {};
      const taskId = str(output.task_id);
      if (!taskId)
        throw new VisualError("server", "模型服务没有返回任务编号", str(created.request_id));
      input.onSubmitted?.(taskId);
      const done = await run.waitFor(taskId, input.signal, async () => {
        const polled = await run.call(
          `${base}/api/v1/tasks/${encodeURIComponent(taskId)}`,
          { method: "GET", headers: auth },
          input.signal,
          taskId,
        );
        const task = isRecord(polled.output) ? polled.output : {};
        const status = task.task_status;
        if (status === "SUCCEEDED") {
          const url = str(task.video_url);
          if (!url) throw new VisualError("server", "模型服务没有返回视频", taskId);
          const usage = isRecord(polled.usage) ? polled.usage : {};
          const seconds = typeof usage.duration === "number" ? usage.duration : input.duration;
          return { url, seconds };
        }
        if (status === "FAILED") {
          const { code, message } = errorParts(task);
          throw withDetail(classifyVisualError(0, code), message, taskId);
        }
        if (status === "CANCELED") throw new VisualError("cancelled", "任务被取消了", taskId);
        if (status === "UNKNOWN")
          throw new VisualError("server", "任务已过期或查不到（任务编号 24 小时内有效）", taskId);
        return null;
      });
      return {
        video: await run.download(done.url, input.signal, taskId),
        seconds: done.seconds,
        taskId,
      };
    },
  };
}

export const ARK_VIDEO_DEFAULT_BASE = "https://ark.cn-beijing.volces.com";

export function createArkVideoClient(options: Common): VideoClient {
  const run = createRunner(options);
  return {
    async generateVideo(input) {
      const base = root(input.baseUrl, ARK_VIDEO_DEFAULT_BASE);
      const auth = { Authorization: `Bearer ${input.key}` };
      const created = await run.call(
        `${base}/api/v3/contents/generations/tasks`,
        {
          method: "POST",
          headers: { ...auth, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: input.model,
            content: [
              { type: "text", text: input.prompt },
              { type: "image_url", image_url: { url: input.image }, role: "first_frame" },
            ],
            resolution: input.resolution,
            ratio: "adaptive",
            duration: input.duration,
            watermark: false,
            generate_audio: false,
          }),
        },
        input.signal,
        null,
      );
      const taskId = str(created.id);
      if (!taskId) throw new VisualError("server", "模型服务没有返回任务编号");
      input.onSubmitted?.(taskId);
      const done = await run.waitFor(taskId, input.signal, async () => {
        const task = await run.call(
          `${base}/api/v3/contents/generations/tasks/${encodeURIComponent(taskId)}`,
          { method: "GET", headers: auth },
          input.signal,
          taskId,
        );
        const status = task.status;
        if (status === "succeeded") {
          const content = isRecord(task.content) ? task.content : {};
          const url = str(content.video_url);
          if (!url) throw new VisualError("server", "模型服务没有返回视频", taskId);
          const seconds = typeof task.duration === "number" ? task.duration : input.duration;
          return { url, seconds };
        }
        if (status === "failed") {
          const { code, message } = errorParts(isRecord(task.error) ? task.error : {});
          throw withDetail(classifyVisualError(0, code), message, taskId);
        }
        if (status === "expired")
          throw new VisualError("timeout", "任务在服务商那边排队超时了，没有生成", taskId);
        if (status === "cancelled") throw new VisualError("cancelled", "任务被取消了", taskId);
        return null;
      });
      return {
        video: await run.download(done.url, input.signal, taskId),
        seconds: done.seconds,
        taskId,
      };
    },
  };
}
