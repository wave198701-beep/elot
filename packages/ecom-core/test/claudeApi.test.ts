// EcomPilot M4-11：Claude 的 API Key 接入——服务商清单、地址和模型名检查、能不能开对话。
import { describe, expect, it } from "vitest";
import {
  CLAUDE_API_PRESETS,
  CLAUDE_API_PROVIDERS,
  type ClaudeApiView,
  claudeApiReadiness,
  claudeApiSettingsSchema,
  ECOM_TOOLS_NEEDING_CONFIRM,
  isAllowedClaudeApiBaseUrl,
  isEcomReadOnlyTool,
} from "../src/index.js";

describe("服务商清单", () => {
  it("预设地址都是 https、不带 /v1；只有官方用 x-api-key；只有自定义没有地址", () => {
    for (const provider of CLAUDE_API_PROVIDERS) {
      const preset = CLAUDE_API_PRESETS[provider];
      if (provider === "custom") {
        expect(preset.baseUrl).toBeNull();
        continue;
      }
      expect(preset.baseUrl).toMatch(/^https:\/\/[^/]+/);
      expect(preset.baseUrl).not.toMatch(/\/v1\/?$/);
      expect(preset.models.length).toBeGreaterThan(0);
      expect(preset.auth).toBe(provider === "anthropic" ? "api-key" : "bearer");
      if (preset.keyUrl) expect(preset.keyUrl).toMatch(/^https:\/\//);
    }
  });
});

describe("地址和模型名", () => {
  it("自定义地址：https 或本机 http；不收账号密码、参数、其他协议", () => {
    expect(isAllowedClaudeApiBaseUrl("https://gateway.example/anthropic")).toBe(true);
    expect(isAllowedClaudeApiBaseUrl("http://127.0.0.1:18765")).toBe(true);
    expect(isAllowedClaudeApiBaseUrl("http://localhost:8080")).toBe(true);
    for (const bad of [
      "http://gateway.example",
      "http://192.168.1.5",
      "https://u:p@gateway.example",
      "https://gateway.example?key=1",
      "file:///C:/x",
      "不是地址",
    ]) {
      expect(isAllowedClaudeApiBaseUrl(bad)).toBe(false);
    }
  });

  it("模型名只收常见字符；地址可以为空", () => {
    expect(claudeApiSettingsSchema.parse({ model: " qwen3.8-max " })).toEqual({
      model: "qwen3.8-max",
      baseUrl: "",
    });
    expect(claudeApiSettingsSchema.safeParse({ model: "anthropic/claude-fable-5.1" }).success).toBe(
      true,
    );
    expect(claudeApiSettingsSchema.safeParse({ model: "a b" }).success).toBe(false);
    expect(claudeApiSettingsSchema.safeParse({ model: '"; rm' }).success).toBe(false);
    expect(claudeApiSettingsSchema.safeParse({ model: "" }).success).toBe(false);
  });
});

describe("能不能开 API Key 对话", () => {
  const view = (patch: Partial<ClaudeApiView["providers"][number]>): ClaudeApiView => ({
    active: "deepseek",
    encryptionAvailable: true,
    providers: [
      {
        provider: "deepseek",
        label: "DeepSeek",
        models: [],
        keyUrl: null,
        baseUrl: "https://api.deepseek.com/anthropic",
        model: "deepseek-v4-pro",
        hasKey: true,
        keyHint: "abcd",
        ...patch,
      },
    ],
  });

  it("Key、地址、模型都有才行，缺什么说什么", () => {
    expect(claudeApiReadiness(view({}))).toEqual({ ready: true, reason: null });
    expect(claudeApiReadiness(view({ hasKey: false })).reason).toBe("还没有填写DeepSeek的 API Key");
    expect(claudeApiReadiness(view({ baseUrl: "" })).reason).toBe("请先填写接口地址");
    expect(claudeApiReadiness(view({ model: "" })).reason).toBe("请先填写模型名");
  });
});

describe("哪些电商工具要确认", () => {
  it("采集和关注竞品要确认，其余只读", () => {
    expect([...ECOM_TOOLS_NEEDING_CONFIRM].sort()).toEqual([
      "ecom_collect",
      "ecom_competitor_watch",
    ]);
    expect(isEcomReadOnlyTool("ecom_list_shops")).toBe(true);
    expect(isEcomReadOnlyTool("ecom_visual_draft_main")).toBe(true);
    expect(isEcomReadOnlyTool("ecom_collect")).toBe(false);
    expect(isEcomReadOnlyTool("ecom_competitor_watch")).toBe(false);
  });
});
