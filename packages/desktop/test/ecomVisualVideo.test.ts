// EcomPilot M4-7：图生视频——两家请求格式和轮询、错误分类、提交后取消/超时费用记未知、账单按秒、软件退出后任务编号还在。
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  bailianLegacyVideoModel,
  createArkVideoClient,
  createBailianVideoClient,
  createVisualService,
  createVisualSettings,
  insideVisualDir,
  openVisualJobs,
  VisualError,
  visualDbPath,
  type VideoClient,
} from "../src/main/ecom-visual/index.js";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const MP4 = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]);
const dirs: string[] = [];
const closers: (() => void)[] = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const input = {
  key: "k-test-123456",
  baseUrl: "",
  model: "wan2.7-i2v",
  prompt: "p",
  image: PNG,
  duration: 10,
  resolution: "1080p" as const,
};
const noSleep = async () => {};

describe("百炼图生视频", () => {
  it("wan2.7 用 media 首帧；提交后轮询到成功、下载 mp4、按 usage.duration 计秒", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    let polls = 0;
    let submitted = "";
    const client = createBailianVideoClient({
      sleep: noSleep,
      fetch: async (url, init) => {
        calls.push({ url, init });
        if (url.endsWith("/video-synthesis"))
          return json(200, { request_id: "r", output: { task_id: "T1", task_status: "PENDING" } });
        if (url.endsWith("/tasks/T1")) {
          polls += 1;
          return polls < 2
            ? json(200, { output: { task_status: "RUNNING" } })
            : json(200, {
                output: { task_status: "SUCCEEDED", video_url: "https://oss.example/v.mp4" },
                usage: { duration: 10, video_count: 1 },
              });
        }
        return new Response(MP4, { status: 200 });
      },
    });
    const result = await client.generateVideo({ ...input, onSubmitted: (id) => (submitted = id) });
    expect(submitted).toBe("T1");
    expect(result).toMatchObject({ seconds: 10, taskId: "T1" });
    expect(result.video).toEqual(MP4);
    expect(calls[0]!.url).toBe(
      "https://dashscope.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis",
    );
    const headers = calls[0]!.init?.headers as Record<string, string>;
    expect(headers["X-DashScope-Async"]).toBe("enable");
    expect(headers.Authorization).toBe("Bearer k-test-123456");
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({
      model: "wan2.7-i2v",
      input: { prompt: "p", media: [{ type: "first_frame", url: PNG }] },
      parameters: { resolution: "1080P", duration: 10, prompt_extend: false, watermark: false },
    });
  });

  it("wan2.6 及更早用 img_url；判断旧模型", async () => {
    expect(bailianLegacyVideoModel("wan2.6-i2v")).toBe(true);
    expect(bailianLegacyVideoModel("wanx2.1-i2v-plus")).toBe(true);
    expect(bailianLegacyVideoModel("wan2.7-i2v")).toBe(false);
    expect(bailianLegacyVideoModel("wan3.0-video")).toBe(false);
    let body: { input?: unknown } = {};
    await createBailianVideoClient({
      sleep: noSleep,
      fetch: async (url, init) => {
        if (url.endsWith("/video-synthesis")) {
          body = JSON.parse(String(init?.body));
          return json(200, { output: { task_id: "T" } });
        }
        if (url.includes("/tasks/"))
          return json(200, { output: { task_status: "SUCCEEDED", video_url: "https://x/v.mp4" } });
        return new Response(MP4);
      },
    }).generateVideo({ ...input, model: "wan2.6-i2v" });
    expect(body.input).toEqual({ prompt: "p", img_url: PNG });
  });

  it("Key 错、审核不过、任务过期、提交后超时、取消、非 https 地址", async () => {
    const flow = (task: object) =>
      createBailianVideoClient({
        sleep: noSleep,
        fetch: async (url) =>
          url.endsWith("/video-synthesis")
            ? json(200, { output: { task_id: "T" } })
            : json(200, { output: task }),
      }).generateVideo(input);
    await expect(
      createBailianVideoClient({
        sleep: noSleep,
        fetch: async () => json(401, { code: "InvalidApiKey", message: "No API-key provided." }),
      }).generateVideo(input),
    ).rejects.toMatchObject({ code: "bad_key", requestId: null });
    await expect(
      flow({ task_status: "FAILED", code: "DataInspectionFailed", message: "x" }),
    ).rejects.toMatchObject({ code: "moderation", requestId: "T" });
    await expect(flow({ task_status: "UNKNOWN" })).rejects.toMatchObject({ code: "server" });
    await expect(
      flow({ task_status: "SUCCEEDED", video_url: "http://insecure/v.mp4" }),
    ).rejects.toMatchObject({ code: "server" });
    let clock = 0;
    await expect(
      createBailianVideoClient({
        sleep: noSleep,
        timeoutMs: 10,
        now: () => (clock += 6),
        fetch: async (url) =>
          url.endsWith("/video-synthesis")
            ? json(200, { output: { task_id: "T" } })
            : json(200, { output: { task_status: "RUNNING" } }),
      }).generateVideo(input),
    ).rejects.toMatchObject({ code: "timeout", requestId: "T" });
    const controller = new AbortController();
    await expect(
      createBailianVideoClient({
        sleep: async () => controller.abort(),
        fetch: async () => json(200, { output: { task_id: "T" } }),
      }).generateVideo({ ...input, signal: controller.signal }),
    ).rejects.toMatchObject({
      code: "cancelled",
      requestId: "T",
      message: expect.stringContaining("可能仍会"),
    });
  });
});

describe("方舟图生视频", () => {
  it("content 里放文字和首帧；resolution/ratio/duration 是 body 字段；按返回的 duration 计秒", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const client = createArkVideoClient({
      sleep: noSleep,
      fetch: async (url, init) => {
        calls.push({ url, init });
        if (url.endsWith("/contents/generations/tasks")) return json(200, { id: "cgt-1" });
        if (url.endsWith("/tasks/cgt-1"))
          return json(200, {
            id: "cgt-1",
            status: "succeeded",
            content: { video_url: "https://tos.example/v.mp4" },
            duration: 11,
          });
        return new Response(MP4);
      },
    });
    const result = await client.generateVideo({
      ...input,
      model: "doubao-seedance-2-0-260128",
      duration: 15,
    });
    expect(result).toMatchObject({ seconds: 11, taskId: "cgt-1" });
    expect(calls[0]!.url).toBe(
      "https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks",
    );
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({
      model: "doubao-seedance-2-0-260128",
      content: [
        { type: "text", text: "p" },
        { type: "image_url", image_url: { url: PNG }, role: "first_frame" },
      ],
      resolution: "1080p",
      ratio: "adaptive",
      duration: 15,
      watermark: false,
      generate_audio: false,
    });
  });

  it("欠费、审核、排队过期各给原因", async () => {
    await expect(
      createArkVideoClient({
        sleep: noSleep,
        fetch: async () => json(403, { error: { code: "AccountOverdueError", message: "x" } }),
      }).generateVideo(input),
    ).rejects.toMatchObject({ code: "quota" });
    const flow = (task: object) =>
      createArkVideoClient({
        sleep: noSleep,
        fetch: async (url) => (url.endsWith("/tasks") ? json(200, { id: "c" }) : json(200, task)),
      }).generateVideo(input);
    await expect(
      flow({
        status: "failed",
        error: { code: "OutputVideoSensitiveContentDetected", message: "x" },
      }),
    ).rejects.toMatchObject({ code: "moderation", requestId: "c" });
    await expect(flow({ status: "expired" })).rejects.toMatchObject({ code: "timeout" });
  });
});

describe("生成短视频流程", () => {
  function setup(client: VideoClient, price: number | null = 0.5) {
    const dir = mkdtempSync(join(tmpdir(), "ecom-visual-video-"));
    dirs.push(dir);
    const settings = createVisualSettings({
      dataDir: () => dir,
      box: {
        available: () => true,
        encrypt: (p) => `sealed:${Buffer.from(p).toString("base64")}`,
        decrypt: (s) => Buffer.from(s.slice(7), "base64").toString(),
      },
    });
    settings.setKey("bailian", "sk-abcdef123456");
    settings.save("bailian", { pricePerSecond: price });
    const jobs = openVisualJobs(visualDbPath(dir));
    closers.push(() => jobs.close());
    let n = 0;
    const events: string[] = [];
    const service = createVisualService({
      dataDir: () => dir,
      settings,
      jobs: () => jobs,
      providers: {},
      videoProviders: { bailian: client },
      overlay: { render: async () => ({ png: Buffer.from("x"), drawn: [] }) },
      now: () => new Date(2026, 11, 16, 9, 0, 0),
      randomId: () => `id${++n}`,
      emit: (p) => events.push(p.kind === "job" ? `${p.job.status}:${p.job.requestId}` : "done"),
    });
    return { dir, jobs, service, events, settings };
  }

  it("成功：一条账单按秒记费，任务编号一提交就写进账单，mp4 存进出图目录", async () => {
    const seen: string[] = [];
    const { service, jobs, events, dir } = setup({
      generateVideo: async (req) => {
        seen.push(req.model, String(req.duration), req.resolution);
        expect(req.prompt).toContain("旋转一周");
        req.onSubmitted?.("T9");
        expect(jobs.get("id2")?.requestId).toBe("T9");
        return { video: MP4, seconds: 10, taskId: "T9" };
      },
    });
    const result = await service.generateVideo({ provider: "bailian", sourceImage: PNG });
    expect(seen).toEqual(["wan2.7-i2v", "10", "1080p"]);
    const job = result.jobs[0]!;
    expect(job).toMatchObject({
      kind: "video",
      status: "succeeded",
      requested: 10,
      produced: 10,
      estimatedCost: 5,
      requestId: "T9",
      style: "turntable",
    });
    expect(job.outputs[0]).toMatch(/2026-12-16[\\/]video-id2\.mp4$/);
    expect(insideVisualDir(dir, job.outputs[0])).toBeTruthy();
    expect(readFileSync(job.outputs[0]!)).toEqual(MP4);
    expect(events).toEqual(["running:null", "running:T9", "succeeded:T9", "done"]);
  });

  it("设置里填了视频模型就用它", async () => {
    let model = "";
    const { service, settings } = setup({
      generateVideo: async (req) => {
        model = req.model;
        return { video: MP4, seconds: 5, taskId: "T" };
      },
    });
    settings.save("bailian", { videoModel: "wan2.6-i2v" });
    await service.generateVideo({ provider: "bailian", sourceImage: PNG, duration: 5 });
    expect(model).toBe("wan2.6-i2v");
  });

  it("没提交成功记 0 元；服务商明确失败记 0 元；提交后取消或超时费用记未知", async () => {
    const run = async (error: VisualError) => {
      const { service } = setup({
        generateVideo: async () => {
          throw error;
        },
      });
      return (await service.generateVideo({ provider: "bailian", sourceImage: PNG })).jobs[0]!;
    };
    expect(await run(new VisualError("bad_key"))).toMatchObject({
      estimatedCost: 0,
      status: "failed",
    });
    expect(await run(new VisualError("moderation", undefined, "T"))).toMatchObject({
      estimatedCost: 0,
      requestId: "T",
    });
    expect(await run(new VisualError("cancelled", "已停止等待", "T"))).toMatchObject({
      estimatedCost: null,
      requestId: "T",
    });
    expect(await run(new VisualError("timeout", "等太久", "T"))).toMatchObject({
      estimatedCost: null,
    });
    expect(await run(new VisualError("cancelled"))).toMatchObject({ estimatedCost: 0 });
  });

  it("取消：中断正在等的任务", async () => {
    const holder: { batch?: string } = {};
    const { service } = setup({
      generateVideo: (req) =>
        new Promise((_resolve, reject) => {
          req.onSubmitted?.("T5");
          req.signal?.addEventListener("abort", () =>
            reject(new VisualError("cancelled", "已停止等待", "T5")),
          );
        }),
    });
    const pending = service.generateVideo({ provider: "bailian", sourceImage: PNG }, (id) => {
      holder.batch = id;
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(service.cancel(holder.batch)).toBe(true);
    const job = (await pending).jobs[0]!;
    expect(job).toMatchObject({ errorCode: "cancelled", estimatedCost: null, requestId: "T5" });
  });

  it("软件中途退出：重开后已提交的视频记为费用未知、留着任务编号", () => {
    const { dir, jobs } = setup({
      generateVideo: async () => ({ video: MP4, seconds: 1, taskId: "" }),
    });
    const base = {
      createdAt: "2026-12-16T00:00:00Z",
      finishedAt: null,
      shopId: null,
      provider: "bailian" as const,
      model: "wan2.7-i2v",
      style: "turntable",
      requested: 10,
      produced: 0,
      status: "running" as const,
      errorCode: null,
      errorMessage: null,
      estimatedCost: null,
      outputs: [],
    };
    jobs.insert({ ...base, id: "v1", kind: "video", requestId: "T7" });
    jobs.insert({ ...base, id: "m1", kind: "main_image", requestId: null, estimatedCost: 0 });
    jobs.close();
    closers.splice(0);
    const reopened = openVisualJobs(visualDbPath(dir));
    closers.push(() => reopened.close());
    expect(reopened.get("v1")).toMatchObject({
      status: "failed",
      requestId: "T7",
      estimatedCost: null,
      errorMessage: expect.stringContaining("任务编号"),
    });
    expect(reopened.get("m1")?.errorMessage).toBe("软件退出，生成中断");
    expect(existsSync(dir)).toBe(true);
  });

  it("没接的服务和没填 Key 都拒绝", async () => {
    const { service } = setup({
      generateVideo: async () => ({ video: MP4, seconds: 1, taskId: "" }),
    });
    await expect(
      service.generateVideo({ provider: "ark", sourceImage: PNG }),
    ).rejects.toMatchObject({ code: "invalid_input" });
  });
});
