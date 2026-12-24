// EcomPilot M4-7：短视频的规则——请求校验、提示词、按秒估价、账单汇总把秒数和张数分开。
import { describe, expect, it } from "vitest";
import {
  buildVideoPrompt,
  estimateVideoCost,
  findMotion,
  summarizeVisualJobs,
  videoRequestSchema,
  visualProviderSettingsSchema,
  type VisualJob,
} from "../src/index.js";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("短视频请求", () => {
  it("默认 10 秒 1080p 旋转展示；时长只能 5/10/15；自己描述必须写要求", () => {
    const ok = videoRequestSchema.parse({ provider: "bailian", sourceImage: PNG });
    expect(ok).toMatchObject({ duration: 10, resolution: "1080p", motion: "turntable" });
    expect(
      videoRequestSchema.safeParse({ provider: "ark", sourceImage: PNG, duration: 15 }).success,
    ).toBe(true);
    expect(
      videoRequestSchema.safeParse({ provider: "ark", sourceImage: PNG, duration: 12 }).error
        ?.issues[0]?.message,
    ).toBe("时长只能选 5、10 或 15 秒");
    expect(
      videoRequestSchema.safeParse({ provider: "ark", sourceImage: PNG, motion: "free" }).error
        ?.issues[0]?.message,
    ).toBe("选了「自己描述」就要写画面要求");
    expect(
      videoRequestSchema.safeParse({ provider: "ark", sourceImage: PNG, resolution: "4k" }).success,
    ).toBe(false);
  });

  it("旧的设置文件没有视频字段也能读，默认空模型、未设每秒单价", () => {
    expect(visualProviderSettingsSchema.parse({ model: "wan2.7-image" })).toMatchObject({
      videoModel: "",
      pricePerSecond: null,
    });
  });
});

describe("视频提示词", () => {
  it("带镜头和商品名，要求商品不变、不出字幕文字；自己描述时只用用户的要求", () => {
    const prompt = buildVideoPrompt({ motion: findMotion("turntable")!, product: "保温杯" });
    expect(prompt).toContain("（保温杯）");
    expect(prompt).toContain("旋转一周");
    expect(prompt).toContain("与首帧完全一致");
    expect(prompt).toContain("不要出现字幕、文字");
    const free = buildVideoPrompt({
      motion: findMotion("free")!,
      product: "",
      extra: "木质桌面上慢慢倒水",
    });
    expect(free).toContain("画面：木质桌面上慢慢倒水。");
    expect(free).not.toContain("补充要求");
  });
});

describe("按秒估价和账单汇总", () => {
  it("费用 = 每秒单价 × 秒数；汇总里视频秒数不算进张数", () => {
    expect(estimateVideoCost(0.5, 10)).toBe(5);
    expect(estimateVideoCost(null, 10)).toBeNull();
    const base = {
      createdAt: "",
      finishedAt: null,
      shopId: null,
      provider: "bailian" as const,
      model: "m",
      style: "s",
      requested: 1,
      status: "succeeded" as const,
      errorCode: null,
      errorMessage: null,
      outputs: [],
      requestId: null,
    };
    const jobs: VisualJob[] = [
      { ...base, id: "a", kind: "main_image", produced: 2, estimatedCost: 0.4 },
      { ...base, id: "b", kind: "video", produced: 10, requested: 10, estimatedCost: 5 },
      { ...base, id: "c", kind: "video", produced: 5, requested: 5, estimatedCost: null },
    ];
    expect(summarizeVisualJobs(jobs)).toEqual({
      jobs: 3,
      images: 2,
      cost: 5.4,
      unpricedImages: 0,
      failed: 0,
      videoSeconds: 15,
      unpricedSeconds: 5,
    });
  });
});
