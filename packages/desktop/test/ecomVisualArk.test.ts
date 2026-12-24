// EcomPilot M4-5：火山方舟（豆包 Seedream）同步出图——请求格式、一次一张、错误分类、部分成功、提示词字数上限。
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ARK_PROMPT_MAX,
  createArkClient,
  createVisualService,
  createVisualSettings,
  openVisualJobs,
  visualDbPath,
  type VisualFetch,
} from "../src/main/ecom-visual/index.js";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const IMG = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64");
const input = {
  key: "ark-test-key",
  baseUrl: "",
  model: "doubao-seedream-5-5-261028",
  prompt: "p",
  image: PNG,
  n: 1,
  size: "2048x2048",
};
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

const dirs: string[] = [];
const closers: (() => void)[] = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("火山方舟客户端", () => {
  it("按文档发请求：Bearer、参考图 data URI、2048x2048、要 base64、不加水印；n 张就请求 n 次", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const client = createArkClient({
      fetch: async (url, init) => {
        calls.push({ url, init });
        return json(
          200,
          { data: [{ b64_json: IMG, size: "2048x2048" }] },
          { "x-request-id": "rq" },
        );
      },
    });
    expect(client.mainImageSize).toBe("2048x2048");
    expect(client.promptMax).toBe(300);
    const result = await client.generate({ ...input, n: 2 });
    expect(result.images).toHaveLength(2);
    expect(result.images[0]!.subarray(0, 2)).toEqual(Buffer.from([0x89, 0x50]));
    expect(result.requestId).toBe("rq");
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).toBe("https://ark.cn-beijing.volces.com/api/v3/images/generations");
    const headers = calls[0]!.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer ark-test-key");
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({
      model: "doubao-seedream-5-5-261028",
      prompt: "p",
      image: PNG,
      size: "2048x2048",
      response_format: "b64_json",
      watermark: false,
    });
  });

  it("自填服务地址时去掉末尾斜杠", async () => {
    let seen = "";
    await createArkClient({
      fetch: async (url) => {
        seen = url;
        return json(200, { data: [{ b64_json: IMG }] });
      },
    }).generate({ ...input, baseUrl: "https://ark.example.com/" });
    expect(seen).toBe("https://ark.example.com/api/v3/images/generations");
  });

  it("错误分类：Key 错、额度、审核、参数、服务出错、网络、超时、取消", async () => {
    const fail = (status: number, code: string, message = "说明") =>
      createArkClient({ fetch: async () => json(status, { error: { code, message } }) }).generate(
        input,
      );
    await expect(fail(401, "AuthenticationError")).rejects.toMatchObject({ code: "bad_key" });
    await expect(fail(429, "RateLimitExceeded.EndpointIPMExceeded")).rejects.toMatchObject({
      code: "quota",
    });
    await expect(fail(403, "AccountOverdueError")).rejects.toMatchObject({ code: "quota" });
    await expect(fail(400, "InputImageSensitiveContentDetected", "图片违规")).rejects.toMatchObject(
      { code: "moderation", message: expect.stringContaining("图片违规") },
    );
    await expect(fail(400, "InvalidParameter")).rejects.toMatchObject({ code: "invalid_input" });
    await expect(fail(500, "InternalServiceError")).rejects.toMatchObject({ code: "server" });
    await expect(
      createArkClient({
        fetch: async () => {
          throw new Error("offline");
        },
      }).generate(input),
    ).rejects.toMatchObject({ code: "network" });
    await expect(
      createArkClient({
        timeoutMs: 20,
        fetch: (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          }),
      }).generate(input),
    ).rejects.toMatchObject({ code: "timeout" });
    const controller = new AbortController();
    const pending = createArkClient({
      fetch: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    }).generate({ ...input, signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "cancelled" });
  });

  it("200 但单张带 error：按错误码分类；没有图也没有 error 算服务出错", async () => {
    await expect(
      createArkClient({
        fetch: async () =>
          json(200, {
            data: [{ error: { code: "OutputImageSensitiveContentDetected", message: "x" } }],
          }),
      }).generate(input),
    ).rejects.toMatchObject({ code: "moderation" });
    await expect(
      createArkClient({ fetch: async () => json(200, { data: [] }) }).generate(input),
    ).rejects.toMatchObject({ code: "server" });
  });

  it("要 3 张、第 2 次被审核拦下：交回已出的 1 张和原因，不再请求第 3 次", async () => {
    let n = 0;
    const result = await createArkClient({
      fetch: async () => {
        n += 1;
        return n === 2
          ? json(400, { error: { code: "OutputImageSensitiveContentDetected", message: "x" } })
          : json(200, { data: [{ b64_json: IMG }] });
      },
    }).generate({ ...input, n: 3 });
    expect(n).toBe(2);
    expect(result.images).toHaveLength(1);
    expect(result.partialError?.code).toBe("moderation");
  });

  it("提示词超过 300 字直接拒绝，不发请求", async () => {
    let called = false;
    const fetch: VisualFetch = async () => {
      called = true;
      return json(200, {});
    };
    await expect(
      createArkClient({ fetch }).generate({ ...input, prompt: "字".repeat(ARK_PROMPT_MAX + 1) }),
    ).rejects.toMatchObject({ code: "invalid_input" });
    expect(called).toBe(false);
  });
});

describe("用方舟生成主图", () => {
  function setup(client: ReturnType<typeof createArkClient>) {
    const dir = mkdtempSync(join(tmpdir(), "ecom-visual-ark-"));
    dirs.push(dir);
    const settings = createVisualSettings({
      dataDir: () => dir,
      box: {
        available: () => true,
        encrypt: (plain) => `sealed:${Buffer.from(plain).toString("base64")}`,
        decrypt: (sealed) => Buffer.from(sealed.slice(7), "base64").toString(),
      },
    });
    settings.setKey("ark", "ark-test-key-0001");
    settings.save("ark", { pricePerImage: 0.25 });
    const jobs = openVisualJobs(visualDbPath(dir));
    closers.push(() => jobs.close());
    let id = 0;
    const service = createVisualService({
      dataDir: () => dir,
      settings,
      jobs: () => jobs,
      providers: { ark: client },
      overlay: { render: async () => ({ png: Buffer.from("png"), drawn: [] }) },
      now: () => new Date("2026-12-16T08:00:00Z"),
      randomId: () => `id${++id}`,
      emit: () => {},
    });
    return { service, jobs, settings };
  }

  it("方舟默认可用；用 2048x2048 和方舟默认模型；部分成功按实际张数记费并写明原因", async () => {
    const sizes: string[] = [];
    let n = 0;
    const base = createArkClient({
      fetch: async (_url, init) => {
        const body = JSON.parse(String(init?.body));
        sizes.push(body.size);
        expect(body.model).toBe("doubao-seedream-5-5-261028");
        n += 1;
        return n === 2
          ? json(400, { error: { code: "OutputImageSensitiveContentDetected", message: "x" } })
          : json(200, { data: [{ b64_json: IMG }] });
      },
    });
    const { service, settings } = setup(base);
    expect(settings.view().find((v) => v.provider === "ark")?.available).toBe(true);
    const result = await service.generateMainImage({
      provider: "ark",
      sourceImage: PNG,
      styles: ["white"],
      perStyle: 3,
    });
    const job = result.jobs[0]!;
    expect(sizes.every((s) => s === "2048x2048")).toBe(true);
    expect(job).toMatchObject({
      provider: "ark",
      status: "partial",
      produced: 1,
      estimatedCost: 0.25,
      errorCode: "moderation",
    });
    expect(job.outputs).toHaveLength(1);
  });

  it("补充要求太长：开工前就拒绝，不发请求、不记账", async () => {
    let called = false;
    const { service, jobs } = setup(
      createArkClient({
        fetch: async () => {
          called = true;
          return json(200, { data: [{ b64_json: IMG }] });
        },
      }),
    );
    await expect(
      service.generateMainImage({
        provider: "ark",
        sourceImage: PNG,
        styles: ["white"],
        extra: "很".repeat(200),
        product: "长".repeat(40),
      }),
    ).rejects.toMatchObject({ code: "invalid_input" });
    expect(called).toBe(false);
    expect(jobs.list(10)).toHaveLength(0);
  });
});
