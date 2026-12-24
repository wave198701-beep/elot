// EcomPilot M4-16：对话按任务挑档位（快速 / 均衡 / 深度），手动指定优先；API Key 模式快速档换同一家的轻量模型。
import { describe, expect, it } from "vitest";
import { apiTierModel, classifyChatTask, pickChatTier } from "../src/index.js";

describe("按任务挑档位", () => {
  it("分析、出方案用深度；写文案用均衡；简单查数、问候用快速；其他均衡", () => {
    expect(classifyChatTask("为什么这周甲店转化率下降了？").tier).toBe("deep");
    expect(classifyChatTask("帮我做一份下个月的推广方案").tier).toBe("deep");
    expect(classifyChatTask("给这款保温杯写 5 个标题").tier).toBe("balanced");
    expect(classifyChatTask("有几个店？").tier).toBe("quick");
    expect(classifyChatTask("你好")).toEqual({ tier: "quick", reason: "简单查数或问候" });
    expect(classifyChatTask("店铺的数据从哪里来").tier).toBe("balanced");
    expect(classifyChatTask("看".repeat(301)).tier).toBe("deep");
  });

  it("手动指定的档位优先", () => {
    expect(pickChatTier("deep", "你好")).toEqual({ tier: "deep", reason: "手动指定", auto: false });
    expect(pickChatTier("auto", "你好")).toMatchObject({ tier: "quick", auto: true });
  });

  it("API Key：推荐列表里的模型，快速档换轻量模型；手填的模型名不换", () => {
    expect(apiTierModel("bailian", "qwen3.8-max", "quick")).toBe("qwen3.8-flash");
    expect(apiTierModel("bailian", "qwen3.8-max", "deep")).toBe("qwen3.8-max");
    expect(apiTierModel("anthropic", "claude-opus-5-5", "quick")).toBe("claude-haiku-5-5");
    expect(apiTierModel("bailian", "my-own-model", "quick")).toBe("my-own-model");
  });
});
