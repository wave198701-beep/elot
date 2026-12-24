// EcomPilot 1.0-F：模型中心——Key 加密保存、会员套餐不能跑自动任务、数字员工选模型、同步到主对话。
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isPlanBaseUrl, MODEL_CENTER_PRESETS, type ModelCenterProviderView } from "@ecom/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createVisualSettings } from "../src/main/ecom-visual/index.js";
import {
  callChat,
  claudeUsesPlanEndpoint,
  createModelCenter,
  modelCenterPath,
  testModels,
} from "../src/main/ecom-shops/modelCenter.js";
import { createSmallModel } from "../src/main/ecom-shops/smallModel.js";
import { removeChatProvider, syncChatProvider } from "../../ui/src/ecom/modelCenterChat.js";

const KEY = "fake-key-0000000000abcd";
const PLAN_KEY = "sk-sp-fake-0000000000abcd";
const box = {
  available: () => true,
  encrypt: (plain: string) => `sealed:${[...plain].reverse().join("")}`,
  decrypt: (sealed: string) => [...sealed.replace(/^sealed:/, "")].reverse().join(""),
};
const silent = { warn: () => undefined };
const answer = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ecom-model-center-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
function setup() {
  const visual = createVisualSettings({ dataDir: () => dir, box });
  const center = createModelCenter({ dataDir: () => dir, box, visual: () => visual });
  return { visual, center };
}
const of = (center: ReturnType<typeof setup>["center"], id: string) =>
  center.view().providers.find((p) => p.provider === id)!;

describe("模型中心设置", () => {
  it("GLM 的 Key 加密保存，界面只看到末 4 位，文件里没有明文", () => {
    const { center } = setup();
    const view = center.setKey("glm", ` ${KEY} `);
    expect(of(center, "glm")).toMatchObject({ hasKey: true, keyHint: "abcd", model: "glm-5.3" });
    expect(JSON.stringify(view)).not.toContain(KEY);
    expect(readFileSync(modelCenterPath(dir), "utf8")).not.toContain(KEY);
    expect(center.resolve("glm")).toMatchObject({ key: KEY, quickModel: "glm-5.3-flash" });
    center.clearKey("glm");
    expect(center.resolve("glm")).toBeNull();
  });

  it("豆包、千问和出图共用一把 Key：哪边填都行，清除后两边都没有", () => {
    const { visual, center } = setup();
    visual.setKey("ark", KEY);
    expect(of(center, "ark")).toMatchObject({ hasKey: true, alsoVisual: true });
    center.setKey("bailian", KEY);
    expect(visual.resolve("bailian").key).toBe(KEY);
    center.clearKey("ark");
    expect(visual.view().find((p) => p.provider === "ark")?.hasKey).toBe(false);
  });

  it("会员套餐的 Key 和地址不收；从出图设置填进来的套餐 Key 也不给数字员工用", () => {
    const { visual, center } = setup();
    expect(() => center.setKey("bailian", PLAN_KEY)).toThrow("会员套餐");
    expect(() => center.setKey("custom", PLAN_KEY)).toThrow("会员套餐");
    const patch = { model: "m", quickModel: "m" };
    for (const baseUrl of [
      "https://coding.dashscope.aliyuncs.com/v1",
      "https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1",
      "https://ark.cn-beijing.volces.com/api/coding/v3",
      "https://ark.cn-beijing.volces.com/api/plan",
      "https://open.bigmodel.cn/api/coding/paas/v4",
      "https://api.z.ai/api/coding/paas/v4",
      "https://api.kimi.com/coding/v1",
    ])
      expect(() => center.save("custom", { ...patch, baseUrl }), baseUrl).toThrow("会员套餐");
    visual.setKey("bailian", PLAN_KEY);
    expect(center.resolve("bailian")).toBeNull();
    for (const preset of Object.values(MODEL_CENTER_PRESETS))
      expect(isPlanBaseUrl(preset.baseUrl + preset.chatPath)).toBe(false);
  });

  it("自定义地址：只收 https 或本机；预设地址改不了；没填地址不能用", () => {
    const { center } = setup();
    expect(() => center.save("custom", { model: "m", quickModel: "m", baseUrl: "" })).toThrow(
      "接口地址",
    );
    expect(() =>
      center.save("custom", { model: "m", quickModel: "m", baseUrl: "http://a.example/v1" }),
    ).toThrow("https://");
    center.setKey("custom", KEY);
    expect(center.resolve("custom")).toBeNull();
    center.save("custom", { model: "m", quickModel: "m", baseUrl: "https://a.example/v1" });
    expect(center.resolve("custom")?.baseUrl).toBe("https://a.example/v1");
    center.save("glm", { baseUrl: "https://evil.example" });
    expect(of(center, "glm").baseUrl).toBe("https://open.bigmodel.cn");
  });

  it("数字员工只能指定填好 Key 的；那家 Key 清掉后回到自动", () => {
    const { center } = setup();
    expect(() => center.setEmployees("glm")).toThrow("先填好");
    center.setKey("glm", KEY);
    expect(center.setEmployees("glm").employees).toBe("glm");
    expect(center.clearKey("glm").employees).toBe("auto");
  });
});

describe("发请求和测试连接", () => {
  it("GLM 走按量计费地址、Bearer、不跟随跳转", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return answer("你好");
    }) as unknown as typeof fetch;
    const result = await testModels(fetchFn, "glm", { key: KEY, baseUrl: "" });
    expect(result.ok).toBe(true);
    expect(calls.map((c) => c.url)).toEqual(
      Array(2).fill("https://open.bigmodel.cn/api/paas/v4/chat/completions"),
    );
    expect(calls.map((c) => JSON.parse(String(c.init.body)).model)).toEqual([
      "glm-5.3",
      "glm-5.3-flash",
    ]);
    expect(calls[0]!.init.redirect).toBe("error");
  });

  it("出错给中文原因，不带 Key；网络错误不显示原文", async () => {
    const bad = (async () =>
      new Response(`bad ${KEY}`, { status: 401 })) as unknown as typeof fetch;
    const denied = await testModels(bad, "ark", { key: KEY, baseUrl: "" });
    expect(denied.ok).toBe(false);
    expect(denied.items[0]!.message).toContain("Key 不对");
    const down = (async () => {
      throw new TypeError(`fetch failed ${KEY}`);
    }) as unknown as typeof fetch;
    const offline = await testModels(down, "ark", { key: KEY, baseUrl: "" });
    expect(offline.items[0]!.message).toContain("连不上");
    expect(JSON.stringify([denied, offline])).not.toContain(KEY);
  });

  it("最后一道：套餐 Key 或套餐地址根本不发请求", async () => {
    const never = (async () => {
      throw new Error("不该联网");
    }) as unknown as typeof fetch;
    const options = { model: "m", timeoutMs: 1000 };
    await expect(
      callChat(never, "bailian", { key: PLAN_KEY, baseUrl: "" }, "x", options),
    ).rejects.toThrow("会员套餐");
    await expect(
      callChat(
        never,
        "ark",
        { key: KEY, baseUrl: "https://ark.cn-beijing.volces.com/api/plan" },
        "x",
        options,
      ),
    ).rejects.toThrow("会员套餐");
  });

  it("本机 Claude Code 被设成走 GLM 套餐时，数字员工不用它", () => {
    const plan = JSON.stringify({
      env: { ANTHROPIC_BASE_URL: "https://open.bigmodel.cn/api/anthropic" },
    });
    expect(claudeUsesPlanEndpoint({}, () => plan)).toBe(true);
    expect(claudeUsesPlanEndpoint({}, () => "{}")).toBe(false);
    expect(
      claudeUsesPlanEndpoint({}, () => {
        throw new Error("没有文件");
      }),
    ).toBe(false);
  });
});

describe("数字员工用哪家", () => {
  const make = (choice: "auto" | "glm" | "claude", keys: string[], claude: boolean) => {
    const models: string[] = [];
    const model = createSmallModel({
      key: (p) => (keys.includes(p) ? { key: KEY, baseUrl: "" } : null),
      choice: () => choice,
      claudeQuick: async () => "Claude 写的",
      claudeThink: async () => "Claude 写的",
      hasClaude: async () => claude,
      fetch: (async (_url: string, init: RequestInit) => {
        models.push(JSON.parse(String(init.body)).model);
        return answer("接口写的");
      }) as unknown as typeof fetch,
      logger: silent,
    });
    return { model, models };
  };

  it("自动：没有 Claude 时，诊断和回复用填了 Key 的那家的主模型", async () => {
    const { model, models } = make("auto", ["glm"], false);
    expect(await model.thinker()).toBe("glm");
    expect(await model.current()).toBe("glm");
    expect(await model.think("写", "balanced")).toBe("接口写的");
    expect(await model.think("写", "quick")).toBe("接口写的");
    expect(models).toEqual(["glm-5.3", "glm-5.3-flash"]);
  });

  it("自动：有 Claude 时写字仍用 Claude，分类先用 Key", async () => {
    const { model } = make("auto", ["glm"], true);
    expect(await model.thinker()).toBe("claude");
    expect(await model.current()).toBe("glm");
  });

  it("指定了就只用那一家；那家不能用时不偷偷换别家", async () => {
    const fixed = make("glm", ["glm", "bailian"], true);
    expect([await fixed.model.thinker(), await fixed.model.current()]).toEqual(["glm", "glm"]);
    const missing = make("glm", ["bailian"], true);
    expect(await missing.model.current()).toBeNull();
    expect(await missing.model.think("写", "balanced")).toBeNull();
    const claude = make("claude", ["bailian"], false);
    expect(await claude.model.current()).toBeNull();
  });
});

describe("同步到主对话", () => {
  type Provider = {
    providerId: string;
    templateId?: string;
    personalConfig?: Record<string, unknown>;
    models: Array<{ modelId: string }>;
  };
  function fakeService(providers: Provider[]) {
    const log: string[] = [];
    const service = {
      getView: async () => ({ providers }),
      createPersonalProvider: async (input: {
        templateId?: string;
        initialConfig: Record<string, unknown>;
      }) => {
        const providerId = `made-${providers.length}`;
        providers.push({
          providerId,
          templateId: input.templateId,
          personalConfig: input.initialConfig,
          models: [],
        });
        return { providerId };
      },
      savePersonalProviderOverlay: async (id: string, config: Record<string, unknown>) => {
        providers.find((p) => p.providerId === id)!.personalConfig = config;
      },
      addPersonalModel: async (id: string, modelId: string) => {
        providers.find((p) => p.providerId === id)!.models.push({ modelId });
      },
      deletePersonalProvider: async (id: string) => {
        log.push(`delete ${id}`);
        providers.splice(
          providers.findIndex((p) => p.providerId === id),
          1,
        );
      },
    };
    return { service: service as unknown as Parameters<typeof syncChatProvider>[0], log };
  }
  const view = (patch: Partial<ModelCenterProviderView>): ModelCenterProviderView => ({
    provider: "glm",
    label: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn",
    model: "glm-5.3",
    quickModel: "glm-5.3-flash",
    models: [],
    keyUrl: null,
    chatTemplateId: "bigmodel-standard-api",
    hasKey: true,
    keyHint: null,
    alsoVisual: false,
    chatProviderId: null,
    ...patch,
  });

  it("没有就新建；自己已经加过的只换 Key，清除时不删它", async () => {
    const empty: Provider[] = [];
    const a = fakeService(empty);
    const made = await syncChatProvider(a.service, view({}), KEY, "zh-CN");
    expect(made.created).toBe(true);
    const linked = view({ chatProviderId: made.providerId });
    expect((await syncChatProvider(a.service, linked, "new-key-12345", "zh-CN")).created).toBe(
      false,
    );
    expect(empty).toHaveLength(1);
    expect(empty[0]!.personalConfig?.access).toMatchObject({ apiKey: "new-key-12345" });
    expect(await removeChatProvider(a.service, linked)).toBe("removed");

    const own: Provider[] = [
      {
        providerId: "mine",
        templateId: "bigmodel-standard-api",
        personalConfig: { modelOrder: ["x"], personalModelIds: ["x"] },
        models: [],
      },
    ];
    const b = fakeService(own);
    expect((await syncChatProvider(b.service, view({}), KEY, "zh-CN")).created).toBe(false);
    expect(own[0]!.personalConfig).toMatchObject({ modelOrder: ["x"] });
    expect(own[0]!.personalConfig).not.toHaveProperty("personalModelIds");
    expect(await removeChatProvider(b.service, view({}))).toBe("left");
    expect(b.log).toEqual([]);
  });

  it("自定义地址：建兼容 OpenAI 的供应商并加上主模型，重复保存不重复加", async () => {
    const list: Provider[] = [];
    const { service } = fakeService(list);
    const custom = view({
      provider: "custom",
      chatTemplateId: null,
      baseUrl: "https://a.example/v1",
      model: "my-model",
    });
    const made = await syncChatProvider(service, custom, KEY, "zh-CN");
    await syncChatProvider(
      service,
      { ...custom, chatProviderId: made.providerId, baseUrl: "https://b.example/v1" },
      KEY,
      "zh-CN",
    );
    expect(list).toHaveLength(1);
    expect(list[0]!.models).toEqual([{ modelId: "my-model" }]);
    expect(list[0]!.personalConfig?.api).toMatchObject({ baseUrl: "https://b.example/v1" });
  });
});

describe("内置模型目录", () => {
  const catalog = join(__dirname, "../../../config/provider/zcode-builtin.json");
  it("有智谱按量计费的 API Key 入口；没有智谱登录和套餐入口", () => {
    expect(existsSync(catalog)).toBe(true);
    const rules = JSON.parse(readFileSync(catalog, "utf8")).config.providerConfigRules;
    const ids = rules.templateRules.map((r: { templateId: string }) => r.templateId);
    for (const preset of Object.values(MODEL_CENTER_PRESETS))
      if (preset.chatTemplateId) expect(ids).toContain(preset.chatTemplateId);
    for (const plan of [
      "volcengine-coding-plan",
      "volcengine-agent-plan",
      "qwen-coding-plan-cn",
      "qwen-token-plan-team-cn",
    ])
      expect(ids).toContain(plan);
    expect(ids).not.toContain("bigmodel-api");
    expect(ids).not.toContain("zai-api");
    expect(
      rules.providerRules.filter((p: { providerId: string }) =>
        p.providerId.startsWith("account:"),
      ),
    ).toEqual([]);
  });
});
