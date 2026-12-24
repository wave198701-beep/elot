// EcomPilot M4：出图设置（Key 加密）、账单、百炼异步任务、主图生成流程（叠字校验、失败不扣费、Key 错停止）。
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createBailianClient,
  createOverlayRenderer,
  createVisualService,
  createVisualSettings,
  openVisualJobs,
  VisualError,
  visualDbPath,
  visualSettingsPath,
  type OverlayRenderer,
  type VisualProgress,
  type VisualProviderClient,
} from "../src/main/ecom-visual/index.js";

const dirs: string[] = [];
const closers: (() => void)[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "ecom-visual-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const close of closers.splice(0)) close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const box = {
  available: () => true,
  encrypt: (plain: string) => `sealed:${Buffer.from(plain).toString("base64")}`,
  decrypt: (sealed: string) => Buffer.from(sealed.slice(7), "base64").toString(),
};
const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("出图设置", () => {
  it("Key 加密保存，界面只看到末 4 位；清除后不能用", () => {
    const dir = tempDir();
    const settings = createVisualSettings({ dataDir: () => dir, box });
    expect(settings.view().find((v) => v.provider === "bailian")).toMatchObject({
      hasKey: false,
      available: true,
    });
    const view = settings.setKey("bailian", "sk-abcdef123456");
    expect(view.find((v) => v.provider === "bailian")).toMatchObject({
      hasKey: true,
      keyHint: "3456",
    });
    const raw = readFileSync(visualSettingsPath(dir), "utf8");
    expect(raw).not.toContain("sk-abcdef123456");
    expect(JSON.stringify(view)).not.toContain("sk-abcdef123456");
    expect(settings.resolve("bailian").key).toBe("sk-abcdef123456");
    settings.clearKey("bailian");
    expect(() => settings.resolve("bailian")).toThrow(VisualError);
  });
  it("单价、地址校验；不支持的服务和不能加密时拒绝", () => {
    const dir = tempDir();
    const settings = createVisualSettings({ dataDir: () => dir, box });
    const view = settings.save("bailian", { pricePerImage: 0.2 });
    expect(view[0]?.settings).toMatchObject({ model: "wan2.7-image", pricePerImage: 0.2 });
    expect(() => settings.save("bailian", { baseUrl: "http://evil" })).toThrow("https");
    expect(() => settings.save("openai", {})).toThrow(VisualError);
    const noBox = createVisualSettings({
      dataDir: () => dir,
      box: { ...box, available: () => false },
    });
    expect(() => noBox.setKey("bailian", "sk-abcdef123456")).toThrow("加密");
  });
});

describe("账单", () => {
  it("写入、更新、列出；上次没跑完的记为中断", () => {
    const dir = tempDir();
    const file = visualDbPath(dir);
    const jobs = openVisualJobs(file);
    const base = {
      createdAt: "2026-12-16T00:00:00Z",
      finishedAt: null,
      shopId: null,
      kind: "main_image" as const,
      provider: "bailian" as const,
      model: "wan2.7-image",
      style: "white",
      requested: 2,
      produced: 0,
      status: "running" as const,
      errorCode: null,
      errorMessage: null,
      estimatedCost: null,
      outputs: [],
      requestId: null,
    };
    jobs.insert({ ...base, id: "a" });
    jobs.insert({ ...base, id: "b" });
    jobs.finish("a", {
      finishedAt: "2026-12-16T00:01:00Z",
      produced: 2,
      status: "succeeded",
      errorCode: null,
      errorMessage: null,
      estimatedCost: 0.4,
      outputs: ["x.png", "y.png"],
      requestId: "r1",
    });
    jobs.close();
    const reopened = openVisualJobs(file);
    expect(reopened.get("a")).toMatchObject({
      status: "succeeded",
      produced: 2,
      outputs: ["x.png", "y.png"],
    });
    expect(reopened.get("b")).toMatchObject({ status: "failed", errorCode: "cancelled" });
    expect(reopened.list()).toHaveLength(2);
    reopened.close();
  });
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("百炼出图", () => {
  it("建异步任务 → 轮询 → 下载结果图；请求带 Key、异步头和 data URI", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    let polls = 0;
    const client = createBailianClient({
      sleep: async () => {},
      fetch: async (url, init) => {
        calls.push({ url, init });
        if (url.endsWith("/generation"))
          return jsonResponse(200, { request_id: "req1", output: { task_id: "t1" } });
        if (url.includes("/tasks/t1")) {
          polls += 1;
          if (polls === 1) return jsonResponse(200, { output: { task_status: "RUNNING" } });
          return jsonResponse(200, {
            output: {
              task_status: "SUCCEEDED",
              choices: [
                {
                  message: {
                    content: [
                      { image: "https://oss.example/a.png" },
                      { image: "https://oss.example/b.png" },
                    ],
                  },
                },
              ],
            },
          });
        }
        return new Response(Buffer.from("img"), { status: 200 });
      },
    });
    const result = await client.generate({
      key: "sk-test",
      baseUrl: "",
      model: "wan2.7-image",
      prompt: "p",
      image: PNG,
      n: 2,
      size: "1440*1440",
    });
    expect(result.images).toHaveLength(2);
    expect(result.requestId).toBe("req1");
    const create = calls[0]!;
    expect(create.url).toBe(
      "https://dashscope.aliyuncs.com/api/v1/services/aigc/image-generation/generation",
    );
    const headers = create.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-test");
    expect(headers["X-DashScope-Async"]).toBe("enable");
    const body = JSON.parse(String(create.init?.body));
    expect(body.input.messages[0].content[0].image).toBe(PNG);
    expect(body.parameters).toEqual({ size: "1440*1440", n: 2, watermark: false });
    expect(polls).toBe(2);
  });
  it("Key 错、审核不过、超时、网络断，各给中文原因", async () => {
    const make = (fetch: Parameters<typeof createBailianClient>[0]["fetch"], extra = {}) =>
      createBailianClient({ fetch, sleep: async () => {}, ...extra });
    const input = { key: "k", baseUrl: "", model: "m", prompt: "p", image: PNG, n: 1, size: "1K" };
    await expect(
      make(async () => jsonResponse(401, { code: "InvalidApiKey", request_id: "r" })).generate(
        input,
      ),
    ).rejects.toMatchObject({ code: "bad_key", requestId: "r" });
    await expect(
      make(async (url) =>
        url.endsWith("/generation")
          ? jsonResponse(200, { output: { task_id: "t" } })
          : jsonResponse(200, {
              output: { task_status: "FAILED", code: "DataInspectionFailed", message: "内容违规" },
            }),
      ).generate(input),
    ).rejects.toMatchObject({ code: "moderation" });
    let clock = 0;
    await expect(
      make(
        async (url) =>
          url.endsWith("/generation")
            ? jsonResponse(200, { output: { task_id: "t" } })
            : jsonResponse(200, { output: { task_status: "RUNNING" } }),
        { timeoutMs: 10, now: () => (clock += 6) },
      ).generate(input),
    ).rejects.toMatchObject({ code: "timeout" });
    await expect(
      make(async () => {
        throw new Error("offline");
      }).generate(input),
    ).rejects.toMatchObject({ code: "network" });
  });
  it("不下载非 https 的结果地址", async () => {
    const client = createBailianClient({
      sleep: async () => {},
      fetch: async (url) =>
        url.endsWith("/generation")
          ? jsonResponse(200, { output: { task_id: "t" } })
          : jsonResponse(200, {
              output: {
                task_status: "SUCCEEDED",
                choices: [{ message: { content: [{ image: "http://x/a.png" }] } }],
              },
            }),
    });
    await expect(
      client.generate({
        key: "k",
        baseUrl: "",
        model: "m",
        prompt: "p",
        image: PNG,
        n: 1,
        size: "1K",
      }),
    ).rejects.toMatchObject({ code: "server" });
  });
});

describe("主图生成流程", () => {
  function setup(options: {
    client: VisualProviderClient;
    overlay?: OverlayRenderer;
    price?: number | null;
  }) {
    const dir = tempDir();
    const settings = createVisualSettings({ dataDir: () => dir, box });
    settings.setKey("bailian", "sk-abcdef123456");
    if (options.price !== undefined) settings.save("bailian", { pricePerImage: options.price });
    const jobs = openVisualJobs(visualDbPath(dir));
    closers.push(() => jobs.close());
    let n = 0;
    const events: VisualProgress[] = [];
    const service = createVisualService({
      dataDir: () => dir,
      settings,
      jobs: () => jobs,
      providers: { bailian: options.client },
      overlay: options.overlay ?? {
        render: async (_image, text) => ({
          png: Buffer.from("png"),
          drawn: [`到手价 ¥${text.price}`],
        }),
      },
      now: () => new Date("2026-12-16T08:00:00Z"),
      randomId: () => `id${++n}`,
      emit: (event) => events.push(event),
    });
    return { dir, jobs, service, events };
  }

  it("每种风格一条账单，费用按实际张数，文件写进出图目录", async () => {
    const prompts: string[] = [];
    const { jobs, service, events, dir } = setup({
      price: 0.2,
      client: {
        generate: async (input) => {
          prompts.push(input.prompt);
          expect(input.key).toBe("sk-abcdef123456");
          return { images: [Buffer.from([0x89, 0x50]), Buffer.from([0x89, 0x50])], requestId: "r" };
        },
      },
    });
    const result = await service.generateMainImage({
      provider: "bailian",
      sourceImage: PNG,
      styles: ["white", "home"],
      perStyle: 2,
      product: "马克杯",
    });
    expect(result.jobs.map((j) => [j.style, j.status, j.produced, j.estimatedCost])).toEqual([
      ["white", "succeeded", 2, 0.4],
      ["home", "succeeded", 2, 0.4],
    ]);
    expect(result.jobs[0]!.outputs[0]).toContain(
      join(dir, "ecom", "visual", "unassigned", "2026-12-16"),
    );
    expect(prompts[0]).toContain("马克杯");
    expect(jobs.list()).toHaveLength(2);
    expect(events.at(-1)?.kind).toBe("done");
    expect(JSON.stringify(jobs.list())).not.toContain("sk-abcdef");
  });

  it("叠字和输入不一致的图作废，记 overlay_mismatch，张数照算", async () => {
    const { service } = setup({
      price: 0.2,
      client: { generate: async () => ({ images: [Buffer.from("a")], requestId: null }) },
      overlay: { render: async () => ({ png: Buffer.from("p"), drawn: ["到手价 ¥58"] }) },
    });
    const result = await service.generateMainImage({
      provider: "bailian",
      sourceImage: PNG,
      styles: ["white"],
      overlay: { template: "corner-price", price: "59" },
    });
    expect(result.jobs[0]).toMatchObject({
      status: "failed",
      errorCode: "overlay_mismatch",
      produced: 1,
      outputs: [],
    });
    expect(result.jobs[0]!.estimatedCost).toBe(0.2);
  });

  it("Key 错时停止后面的风格，失败不计费", async () => {
    let calls = 0;
    const { service } = setup({
      price: 0.2,
      client: {
        generate: async () => {
          calls += 1;
          throw new VisualError("bad_key");
        },
      },
    });
    const result = await service.generateMainImage({
      provider: "bailian",
      sourceImage: PNG,
      styles: ["white", "home", "studio"],
    });
    expect(calls).toBe(1);
    expect(result.jobs.map((j) => j.errorCode)).toEqual(["bad_key", "cancelled", "cancelled"]);
    expect(result.jobs.every((j) => j.estimatedCost === 0)).toBe(true);
  });

  it("没填 Key、风格不存在、服务没接入时直接拒绝", async () => {
    const dir = tempDir();
    const jobs = openVisualJobs(visualDbPath(dir));
    const service = createVisualService({
      dataDir: () => dir,
      settings: createVisualSettings({ dataDir: () => dir, box }),
      jobs: () => jobs,
      providers: { bailian: { generate: async () => ({ images: [], requestId: null }) } },
      overlay: { render: async () => ({ png: Buffer.from(""), drawn: [] }) },
      now: () => new Date(),
      randomId: () => "x",
      emit: () => {},
    });
    await expect(
      service.generateMainImage({ provider: "bailian", sourceImage: PNG, styles: ["white"] }),
    ).rejects.toMatchObject({
      code: "no_key",
    });
    await expect(
      service.generateMainImage({ provider: "bailian", sourceImage: PNG, styles: ["nope"] }),
    ).rejects.toMatchObject({
      code: "invalid_input",
    });
    await expect(
      service.generateMainImage({ provider: "ark", sourceImage: PNG, styles: ["white"] }),
    ).rejects.toMatchObject({
      code: "invalid_input",
    });
    jobs.close();
  });

  it("取消后剩下的风格不再请求", async () => {
    let calls = 0;
    const holder: { service?: ReturnType<typeof setup>["service"]; batch?: string } = {};
    const env = setup({
      client: {
        generate: async () => {
          calls += 1;
          holder.service!.cancel(holder.batch);
          return { images: [Buffer.from("a")], requestId: null };
        },
      },
    });
    holder.service = env.service;
    const result = await env.service.generateMainImage(
      { provider: "bailian", sourceImage: PNG, styles: ["white", "home"] },
      (batchId) => (holder.batch = batchId),
    );
    expect(calls).toBe(1);
    expect(result.jobs[1]).toMatchObject({ status: "failed", errorCode: "cancelled" });
  });
});

describe("文字叠加渲染器", () => {
  it("字体只传一次；返回成品 PNG 和实际画的文字", async () => {
    const dir = tempDir();
    const font = join(dir, "font.ttf");
    writeFileSync(font, "FONT");
    const sent: { fontBase64: string | null }[] = [];
    let loaded = false;
    const renderer = createOverlayRenderer({
      fontFile: () => font,
      runInPage: async (script, input) => {
        expect(script).toContain("fillText");
        const payload = input as { fontBase64: string | null };
        sent.push(payload);
        if (!loaded && !payload.fontBase64) return { needFont: true };
        loaded = true;
        return {
          png: `data:image/png;base64,${Buffer.from("out").toString("base64")}`,
          drawn: ["到手价 ¥9"],
        };
      },
    });
    const text = {
      template: "corner-price" as const,
      title: "",
      sellingPoints: [],
      price: "9",
      priceLabel: "到手价",
      badge: "",
    };
    const first = await renderer.render(Buffer.from([0x89, 0x50]), text);
    await renderer.render(Buffer.from([0xff, 0xd8]), text);
    expect(first.png.toString()).toBe("out");
    expect(first.drawn).toEqual(["到手价 ¥9"]);
    expect(sent.map((s) => Boolean(s.fontBase64))).toEqual([false, true, false]);
  });
  it("找不到字体时明确报错，不用别的字体凑合", async () => {
    const renderer = createOverlayRenderer({ fontFile: () => null, runInPage: async () => ({}) });
    await expect(
      renderer.render(Buffer.from("a"), {
        template: "corner-price",
        title: "",
        sellingPoints: [],
        price: "9",
        priceLabel: "",
        badge: "",
      }),
    ).rejects.toThrow("Noto Sans SC");
  });
});
