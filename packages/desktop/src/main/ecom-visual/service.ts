// 主图生成：一种风格一个任务（一条账单），按顺序请求模型服务 → 下载 → 程序叠字并逐字校验 → 存文件 → 记账。
// 不自动重试（避免重复扣费）；可取消。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import {
  buildDetailScreenPrompt,
  buildMainImagePrompt,
  buildVideoPrompt,
  DETAIL_SOURCE_IMAGE,
  type DetailComposeResult,
  type DetailScreenResult,
  type DetailTheme,
  detailComposeRequestSchema,
  detailGenerateRequestSchema,
  estimateVideoCost,
  estimateVisualCost,
  findMotion,
  findStyle,
  mainImageRequestSchema,
  type OverlayText,
  type VisualJob,
  type VisualProvider,
  type VisualProviderSettings,
  verifyDetailScreen,
  verifyOverlay,
  VISUAL_VIDEO_DEFAULT_MODELS,
  videoRequestSchema,
} from "@ecom/core";
import type { GenerateInput, GenerateResult } from "./bailian.js";
import { VisualError } from "./errors.js";
import type { VisualJobs } from "./jobs.js";
import type { VisualRoute } from "./route.js";
import type { VisualSettings } from "./settings.js";
import type { VideoClient } from "./video.js";

/** 主图尺寸：正方形 1440，满足淘宝/天猫 800 以上的要求，也在通义万相允许范围内。 */
export const MAIN_IMAGE_SIZE = "1440*1440";

export interface OverlayRenderer {
  /** 把文字画到图上，返回成品 PNG 和实际画了哪些文字（用来逐字校验）。 */
  render(image: Buffer, text: OverlayText): Promise<{ png: Buffer; drawn: string[] }>;
}

/** 详情页排版：一屏 = 画面 + 文字区，拼成长图。都在本机画，不联网。 */
export interface DetailRenderer {
  screen(
    image: Buffer,
    text: { title: string; text: string },
    theme: DetailTheme,
  ): Promise<{ jpeg: Buffer; drawn: string[]; height: number }>;
  stitch(screens: Buffer[]): Promise<{ jpeg: Buffer; height: number }>;
}

/** 文件是否在出图目录里（防止读到电脑上别的文件）；在就返回绝对路径。 */
export function insideVisualDir(dataDir: string, file: unknown): string | null {
  const root = join(resolve(dataDir), "ecom", "visual");
  const full = typeof file === "string" && file ? resolve(file) : "";
  const rel = full ? relative(root, full) : "";
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return null;
  return full;
}

/** 本机时间的日期和时刻（文件夹按用户看到的日期分，不用 UTC，免得早上 8 点前的图跑到前一天）。 */
export function localTime(date: Date): { day: string; stamp: string } {
  const p = (n: number) => String(n).padStart(2, "0");
  const day = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
  const stamp = `${day.replace(/-/g, "")}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  return { day, stamp };
}

function dataUriBytes(uri: string): Buffer {
  return Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");
}

export interface VisualProviderClient {
  generate(input: GenerateInput): Promise<GenerateResult>;
  /** 这家要的主图尺寸写法，默认 MAIN_IMAGE_SIZE。 */
  mainImageSize?: string;
  /** 提示词最多几个字（不限就不填）。 */
  promptMax?: number;
}

export type VisualProgress =
  /** screenKey：详情页这条进度属于哪一屏（M4-13）。 */
  | { batchId: string; kind: "job"; job: VisualJob; screenKey?: string }
  | { batchId: string; kind: "done"; jobs: VisualJob[] };

function extensionOf(image: Buffer): "png" | "jpg" | "webp" {
  if (image[0] === 0xff && image[1] === 0xd8) return "jpg";
  if (image.subarray(0, 4).toString("ascii") === "RIFF") return "webp";
  return "png";
}

export function createVisualService(options: {
  dataDir: () => string;
  settings: VisualSettings;
  jobs: () => VisualJobs;
  providers: Partial<Record<"bailian" | "ark", VisualProviderClient>>;
  overlay: OverlayRenderer;
  /** 详情页排版（M4-6）。 */
  detail?: DetailRenderer;
  /** 图生视频（M4-7）。 */
  videoProviders?: Partial<Record<"bailian" | "ark", VideoClient>>;
  now: () => Date;
  randomId: () => string;
  emit: (progress: VisualProgress) => void;
  /** 走本机直连还是团队服务器（M4-14）；不传就一直本机直连。 */
  route?: VisualRoute;
  /** 服务器连不上、改用本机直连时记一笔日志。 */
  onFallback?: (provider: VisualProvider) => void;
}) {
  const running = new Map<string, AbortController>();

  /** 这次请求用的 Key 和设置：经团队服务器时 Key 是登录令牌、地址是服务器的转发地址。 */
  async function credentials(
    provider: VisualProvider,
  ): Promise<{ key: string; settings: VisualProviderSettings }> {
    const route = options.route
      ? await options.route.resolve(provider)
      : { kind: "direct" as const };
    if (route.kind === "team") {
      return {
        key: route.key,
        settings: { ...options.settings.settingsOf(provider), baseUrl: route.baseUrl },
      };
    }
    if (route.kind === "fallback") {
      options.onFallback?.(provider);
      try {
        return options.settings.resolve(provider);
      } catch (error) {
        if (error instanceof VisualError && error.code === "no_key") {
          throw new VisualError(
            "network",
            "团队服务器连不上，本机也没填这家的 Key，暂时出不了图；请检查网络或稍后再试",
          );
        }
        throw error;
      }
    }
    return options.settings.resolve(provider);
  }

  return {
    async generateMainImage(
      input: unknown,
      onStart?: (batchId: string) => void,
    ): Promise<{ batchId: string; jobs: VisualJob[] }> {
      const parsed = mainImageRequestSchema.safeParse(input);
      if (!parsed.success) {
        throw new VisualError("invalid_input", parsed.error.issues[0]?.message ?? "填写的内容不对");
      }
      const request = parsed.data;
      const styles = request.styles.map((id) => {
        const style = findStyle(id);
        if (!style) throw new VisualError("invalid_input", `没有这种风格：${id}`);
        return style;
      });
      const client = options.providers[request.provider];
      if (!client) throw new VisualError("invalid_input", "这家模型服务还没接入");
      const prompts = new Map(
        styles.map((style) => [
          style.id,
          buildMainImagePrompt({ style, product: request.product, extra: request.extra }),
        ]),
      );
      const max = client.promptMax;
      if (max !== undefined && [...prompts.values()].some((p) => [...p].length > max)) {
        throw new VisualError(
          "invalid_input",
          `提示词太长：这家模型服务最多 ${max} 字，请缩短补充要求或商品名`,
        );
      }
      const { key, settings } = await credentials(request.provider);

      const batchId = options.randomId();
      const controller = new AbortController();
      running.set(batchId, controller);
      onStart?.(batchId);
      const day = localTime(options.now()).day;
      const folder = join(options.dataDir(), "ecom", "visual", request.shopId ?? "unassigned", day);
      const results: VisualJob[] = [];
      try {
        for (const style of styles) {
          const job: VisualJob = {
            id: options.randomId(),
            createdAt: options.now().toISOString(),
            finishedAt: null,
            shopId: request.shopId,
            kind: "main_image",
            provider: request.provider,
            model: settings.model,
            style: style.id,
            requested: request.perStyle,
            produced: 0,
            status: "running",
            errorCode: null,
            errorMessage: null,
            estimatedCost: null,
            outputs: [],
            requestId: null,
          };
          options.jobs().insert(job);
          options.emit({ batchId, kind: "job", job });

          let finished: VisualJob;
          if (controller.signal.aborted) {
            finished = {
              ...job,
              status: "failed",
              errorCode: "cancelled",
              errorMessage: "已取消",
              estimatedCost: 0,
            };
          } else {
            try {
              const result = await client.generate({
                key,
                baseUrl: settings.baseUrl,
                model: settings.model,
                prompt: prompts.get(style.id) ?? "",
                image: request.sourceImage,
                n: request.perStyle,
                size: client.mainImageSize ?? MAIN_IMAGE_SIZE,
                signal: controller.signal,
              });
              const outputs: string[] = [];
              let mismatch: string | null = null;
              mkdirSync(folder, { recursive: true });
              for (const [index, image] of result.images.entries()) {
                let bytes = image;
                let ext: string = extensionOf(image);
                if (request.overlay.template !== "none") {
                  const rendered = await options.overlay.render(image, request.overlay);
                  const problems = verifyOverlay(request.overlay, rendered.drawn);
                  if (problems.length > 0) {
                    mismatch = problems.join("；");
                    continue;
                  }
                  bytes = rendered.png;
                  ext = "png";
                }
                const file = join(folder, `${job.id}-${index + 1}.${ext}`);
                writeFileSync(file, bytes);
                outputs.push(file);
              }
              const produced = result.images.length;
              finished = {
                ...job,
                produced,
                outputs,
                requestId: result.requestId,
                estimatedCost: estimateVisualCost(settings.pricePerImage, produced),
                status:
                  outputs.length === 0
                    ? "failed"
                    : outputs.length < request.perStyle
                      ? "partial"
                      : "succeeded",
                errorCode: mismatch ? "overlay_mismatch" : (result.partialError?.code ?? null),
                errorMessage: mismatch ?? result.partialError?.message ?? null,
              };
              const stop = result.partialError?.code;
              if (stop === "quota" || stop === "cancelled") controller.abort();
            } catch (error) {
              const visual = error instanceof VisualError ? error : new VisualError("server");
              finished = {
                ...job,
                status: "failed",
                errorCode: visual.code,
                errorMessage: visual.message,
                requestId: visual.requestId,
                // 失败的请求服务商不收费。
                estimatedCost: settings.pricePerImage === null ? null : 0,
              };
              // Key 错、额度不够、没 Key：后面的风格也不会成功，不再浪费请求。
              if (
                visual.code === "bad_key" ||
                visual.code === "quota" ||
                visual.code === "no_key"
              ) {
                controller.abort();
              }
            }
          }
          finished = { ...finished, finishedAt: options.now().toISOString() };
          options.jobs().finish(job.id, finished);
          results.push(finished);
          options.emit({ batchId, kind: "job", job: finished });
        }
      } finally {
        running.delete(batchId);
      }
      options.emit({ batchId, kind: "done", jobs: results });
      return { batchId, jobs: results };
    },
    /** 详情页第一步：每屏一次请求、一张图、一条账单；画面原样存下（文字等拼接时再画）。 */
    async generateDetailScreens(
      input: unknown,
      onStart?: (batchId: string) => void,
    ): Promise<{ batchId: string; jobs: VisualJob[]; screens: DetailScreenResult[] }> {
      const parsed = detailGenerateRequestSchema.safeParse(input);
      if (!parsed.success) {
        throw new VisualError("invalid_input", parsed.error.issues[0]?.message ?? "填写的内容不对");
      }
      const request = parsed.data;
      const client = options.providers[request.provider];
      if (!client) throw new VisualError("invalid_input", "这家模型服务还没接入");
      const plans = request.sections.map((section) => {
        const style = findStyle(section.style);
        if (!style) throw new VisualError("invalid_input", `没有这种风格：${section.style}`);
        return {
          section,
          style,
          prompt: buildDetailScreenPrompt({
            style,
            product: request.product,
            title: section.title,
            text: section.text,
          }),
        };
      });
      const max = client.promptMax;
      if (max !== undefined && plans.some((p) => [...p.prompt].length > max)) {
        throw new VisualError(
          "invalid_input",
          `提示词太长：这家模型服务最多 ${max} 字，请缩短卖点说明或商品名`,
        );
      }
      const { key, settings } = await credentials(request.provider);

      const batchId = options.randomId();
      const controller = new AbortController();
      running.set(batchId, controller);
      onStart?.(batchId);
      const day = localTime(options.now()).day;
      const folder = join(
        options.dataDir(),
        "ecom",
        "visual",
        request.shopId ?? "unassigned",
        day,
        "detail-screens",
      );
      const jobsDone: VisualJob[] = [];
      const screens: DetailScreenResult[] = [];
      try {
        for (const plan of plans) {
          const job: VisualJob = {
            id: options.randomId(),
            createdAt: options.now().toISOString(),
            finishedAt: null,
            shopId: request.shopId,
            kind: "detail_screen",
            provider: request.provider,
            model: settings.model,
            style: plan.style.id,
            requested: 1,
            produced: 0,
            status: "running",
            errorCode: null,
            errorMessage: null,
            estimatedCost: null,
            outputs: [],
            requestId: null,
          };
          options.jobs().insert(job);
          options.emit({ batchId, kind: "job", job, screenKey: plan.section.key });
          let finished: VisualJob;
          if (controller.signal.aborted) {
            finished = {
              ...job,
              status: "failed",
              errorCode: "cancelled",
              errorMessage: "已取消",
              estimatedCost: 0,
            };
          } else {
            try {
              const result = await client.generate({
                key,
                baseUrl: settings.baseUrl,
                model: settings.model,
                prompt: plan.prompt,
                image: request.sourceImage,
                n: 1,
                size: client.mainImageSize ?? MAIN_IMAGE_SIZE,
                signal: controller.signal,
              });
              const image = result.images[0];
              const outputs: string[] = [];
              if (image) {
                mkdirSync(folder, { recursive: true });
                const file = join(folder, `${job.id}.${extensionOf(image)}`);
                writeFileSync(file, image);
                outputs.push(file);
              }
              finished = {
                ...job,
                produced: result.images.length,
                outputs,
                requestId: result.requestId,
                estimatedCost: estimateVisualCost(settings.pricePerImage, result.images.length),
                status: outputs.length > 0 ? "succeeded" : "failed",
                errorCode: outputs.length > 0 ? null : (result.partialError?.code ?? "server"),
                errorMessage:
                  outputs.length > 0
                    ? null
                    : (result.partialError?.message ?? "模型服务没有返回图片"),
              };
            } catch (error) {
              const visual = error instanceof VisualError ? error : new VisualError("server");
              finished = {
                ...job,
                status: "failed",
                errorCode: visual.code,
                errorMessage: visual.message,
                requestId: visual.requestId,
                estimatedCost: settings.pricePerImage === null ? null : 0,
              };
              if (
                visual.code === "bad_key" ||
                visual.code === "quota" ||
                visual.code === "no_key"
              ) {
                controller.abort();
              }
            }
          }
          finished = { ...finished, finishedAt: options.now().toISOString() };
          options.jobs().finish(job.id, finished);
          jobsDone.push(finished);
          screens.push({
            key: plan.section.key,
            jobId: job.id,
            image: finished.outputs[0] ?? null,
            errorMessage: finished.errorMessage,
          });
          options.emit({ batchId, kind: "job", job: finished, screenKey: plan.section.key });
        }
      } finally {
        running.delete(batchId);
      }
      options.emit({ batchId, kind: "done", jobs: jobsDone });
      return { batchId, jobs: jobsDone, screens };
    },
    /** 详情页第二步：本机排版、逐字校验、拼长图。不调模型，不记账。 */
    async composeDetailPage(input: unknown): Promise<DetailComposeResult> {
      const parsed = detailComposeRequestSchema.safeParse(input);
      if (!parsed.success) {
        throw new VisualError("invalid_input", parsed.error.issues[0]?.message ?? "填写的内容不对");
      }
      const renderer = options.detail;
      if (!renderer) throw new VisualError("server", "详情页排版不可用");
      const request = parsed.data;
      const dataDir = options.dataDir();
      const images = request.sections.map((section, index) => {
        if (section.image === DETAIL_SOURCE_IMAGE) return dataUriBytes(request.sourceImage ?? "");
        const file = insideVisualDir(dataDir, section.image);
        if (!file) throw new VisualError("invalid_input", `第 ${index + 1} 屏的画面不在出图目录里`);
        try {
          return readFileSync(file);
        } catch {
          throw new VisualError(
            "invalid_input",
            `第 ${index + 1} 屏的画面文件找不到了，请重新生成`,
          );
        }
      });
      const rendered: Buffer[] = [];
      for (const [index, section] of request.sections.entries()) {
        const screen = await renderer.screen(images[index]!, section, request.theme);
        const problems = verifyDetailScreen(section, screen.drawn);
        if (problems.length > 0) {
          throw new VisualError(
            "overlay_mismatch",
            `第 ${index + 1} 屏文字校验没通过：${problems.join("；")}`,
          );
        }
        rendered.push(screen.jpeg);
      }
      const long = await renderer.stitch(rendered);
      const now = options.now();
      const { day, stamp } = localTime(now);
      const folder = join(
        dataDir,
        "ecom",
        "visual",
        request.shopId ?? "unassigned",
        day,
        `detail-${stamp}-${options.randomId().slice(0, 6)}`,
      );
      mkdirSync(folder, { recursive: true });
      const screens = rendered.map((jpeg, index) => {
        const file = join(folder, `screen-${String(index + 1).padStart(2, "0")}.jpg`);
        writeFileSync(file, jpeg);
        return file;
      });
      const longFile = join(folder, "detail-long.jpg");
      writeFileSync(longFile, long.jpeg);
      return { folder, screens, long: longFile, height: long.height };
    },
    /** 短视频：一张图做首帧，一个异步任务，一条账单（张数字段记秒数）。 */
    async generateVideo(
      input: unknown,
      onStart?: (batchId: string) => void,
    ): Promise<{ batchId: string; jobs: VisualJob[] }> {
      const parsed = videoRequestSchema.safeParse(input);
      if (!parsed.success) {
        throw new VisualError("invalid_input", parsed.error.issues[0]?.message ?? "填写的内容不对");
      }
      const request = parsed.data;
      const motion = findMotion(request.motion);
      if (!motion) throw new VisualError("invalid_input", `没有这种镜头：${request.motion}`);
      const client = options.videoProviders?.[request.provider];
      if (!client) throw new VisualError("invalid_input", "这家的图生视频还没接入");
      const { key, settings } = await credentials(request.provider);
      const model = settings.videoModel || VISUAL_VIDEO_DEFAULT_MODELS[request.provider];

      const batchId = options.randomId();
      const controller = new AbortController();
      running.set(batchId, controller);
      onStart?.(batchId);
      const job: VisualJob = {
        id: options.randomId(),
        createdAt: options.now().toISOString(),
        finishedAt: null,
        shopId: request.shopId,
        kind: "video",
        provider: request.provider,
        model,
        style: motion.id,
        requested: request.duration,
        produced: 0,
        status: "running",
        errorCode: null,
        errorMessage: null,
        estimatedCost: null,
        outputs: [],
        requestId: null,
      };
      let finished: VisualJob;
      try {
        options.jobs().insert(job);
        options.emit({ batchId, kind: "job", job });
        try {
          const result = await client.generateVideo({
            key,
            baseUrl: settings.baseUrl,
            model,
            prompt: buildVideoPrompt({ motion, product: request.product, extra: request.extra }),
            image: request.sourceImage,
            duration: request.duration,
            resolution: request.resolution,
            signal: controller.signal,
            onSubmitted: (taskId) => {
              // 先把任务编号记进账单：软件中途退出也能到控制台对账。
              const submitted = { ...job, requestId: taskId };
              options.jobs().finish(job.id, submitted);
              options.emit({ batchId, kind: "job", job: submitted });
            },
          });
          const folder = join(
            options.dataDir(),
            "ecom",
            "visual",
            request.shopId ?? "unassigned",
            localTime(options.now()).day,
          );
          mkdirSync(folder, { recursive: true });
          const file = join(folder, `video-${job.id}.mp4`);
          writeFileSync(file, result.video);
          finished = {
            ...job,
            status: "succeeded",
            produced: result.seconds,
            outputs: [file],
            requestId: result.taskId,
            estimatedCost: estimateVideoCost(settings.pricePerSecond, result.seconds),
          };
        } catch (error) {
          const visual = error instanceof VisualError ? error : new VisualError("server");
          // 没提交成功、或服务商明确失败：不收费；提交后取消或等超时：可能仍会计费，记"未知"。
          const unknownCharge =
            visual.requestId !== null && (visual.code === "cancelled" || visual.code === "timeout");
          finished = {
            ...job,
            status: "failed",
            errorCode: visual.code,
            errorMessage: visual.message,
            requestId: visual.requestId,
            estimatedCost: unknownCharge || settings.pricePerSecond === null ? null : 0,
          };
        }
        finished = { ...finished, finishedAt: options.now().toISOString() };
        options.jobs().finish(job.id, finished);
        options.emit({ batchId, kind: "job", job: finished });
      } finally {
        running.delete(batchId);
      }
      options.emit({ batchId, kind: "done", jobs: [finished] });
      return { batchId, jobs: [finished] };
    },
    cancel(batchId: unknown): boolean {
      const controller = typeof batchId === "string" ? running.get(batchId) : undefined;
      controller?.abort();
      return Boolean(controller);
    },
    cancelAll(): void {
      for (const controller of running.values()) controller.abort();
    },
  };
}

export type VisualService = ReturnType<typeof createVisualService>;
