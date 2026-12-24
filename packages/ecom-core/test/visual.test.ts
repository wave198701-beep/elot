// EcomPilot M4：视觉素材纯函数（提示词、叠字内容和校验、请求校验、错误分类、费用）。
import { describe, expect, it } from "vitest";
import {
  buildMainImagePrompt,
  classifyVisualError,
  estimateVisualCost,
  findStyle,
  MAIN_IMAGE_STYLES,
  mainImageRequestSchema,
  overlayLines,
  overlayTextSchema,
  summarizeVisualJobs,
  verifyOverlay,
  visualProviderSettingsSchema,
  type VisualJob,
} from "../src/index.js";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("主图提示词", () => {
  it("保持商品不变、带场景、明确不要任何文字", () => {
    const prompt = buildMainImagePrompt({
      style: findStyle("home")!,
      product: "陶瓷马克杯",
      extra: "暖色调",
    });
    expect(prompt).toContain("图1中的商品（陶瓷马克杯）");
    expect(prompt).toContain("必须与图1完全一致");
    expect(prompt).toContain(findStyle("home")!.scene);
    expect(prompt).toContain("补充要求：暖色调");
    expect(prompt).toContain("不要出现任何文字、数字、字母、价格、水印或 logo");
  });
  it("风格 id 不重复", () => {
    expect(new Set(MAIN_IMAGE_STYLES.map((s) => s.id)).size).toBe(MAIN_IMAGE_STYLES.length);
  });
});

describe("叠加文字", () => {
  it("底部横条：标题、卖点、价格、角标按顺序", () => {
    const text = overlayTextSchema.parse({
      template: "bottom-bar",
      title: "加厚保温杯",
      sellingPoints: ["316不锈钢", "12小时保温", ""],
      price: "59.9",
      badge: "包邮",
    });
    expect(overlayLines(text)).toEqual([
      "加厚保温杯",
      "316不锈钢",
      "12小时保温",
      "到手价 ¥59.9",
      "包邮",
    ]);
  });
  it("角标价格不画标题和卖点；不加文字时为空", () => {
    const corner = overlayTextSchema.parse({
      template: "corner-price",
      title: "x",
      sellingPoints: ["y"],
      price: "9",
    });
    expect(overlayLines(corner)).toEqual(["到手价 ¥9"]);
    expect(overlayLines(overlayTextSchema.parse({ template: "none", price: "9" }))).toEqual([]);
  });
  it("价格只能是数字（最多两位小数），文字有长度上限", () => {
    expect(overlayTextSchema.safeParse({ price: "九十九" }).success).toBe(false);
    expect(overlayTextSchema.safeParse({ price: "99.999" }).success).toBe(false);
    expect(overlayTextSchema.safeParse({ title: "一".repeat(17) }).success).toBe(false);
    expect(overlayTextSchema.safeParse({ sellingPoints: ["a", "b", "c", "d"] }).success).toBe(
      false,
    );
  });
  it("逐字校验：完全一致才通过，错一个字、少一段都报出来", () => {
    const text = overlayTextSchema.parse({ template: "bottom-bar", title: "保温杯", price: "59" });
    expect(verifyOverlay(text, ["保温杯", "到手价 ¥59"])).toEqual([]);
    expect(verifyOverlay(text, ["保温杯", "到手价 ¥58"])).toEqual([
      "第 2 段应为「到手价 ¥59」，实际「到手价 ¥58」",
    ]);
    expect(verifyOverlay(text, ["保温杯"])).toHaveLength(2);
  });
});

describe("请求和设置", () => {
  it("只收 PNG/JPG/WEBP 的 data URI；风格至少一种；默认不加文字", () => {
    const ok = mainImageRequestSchema.parse({
      provider: "bailian",
      sourceImage: PNG,
      styles: ["white"],
    });
    expect(ok.overlay.template).toBe("none");
    expect(ok.perStyle).toBe(1);
    expect(
      mainImageRequestSchema.safeParse({
        provider: "bailian",
        sourceImage: "data:image/gif;base64,R0lG",
        styles: ["white"],
      }).success,
    ).toBe(false);
    expect(
      mainImageRequestSchema.safeParse({ provider: "bailian", sourceImage: PNG, styles: [] })
        .success,
    ).toBe(false);
  });
  it("服务地址只允许 https 域名", () => {
    expect(visualProviderSettingsSchema.parse({ model: "m" })).toEqual({
      model: "m",
      baseUrl: "",
      pricePerImage: null,
      videoModel: "",
      pricePerSecond: null,
    });
    expect(
      visualProviderSettingsSchema.safeParse({ model: "m", baseUrl: "http://x.com" }).success,
    ).toBe(false);
    expect(
      visualProviderSettingsSchema.safeParse({
        model: "m",
        baseUrl: "https://ws1.cn-beijing.maas.aliyuncs.com",
      }).success,
    ).toBe(true);
  });
});

describe("错误分类和费用", () => {
  it("两家的错误码统一分类", () => {
    expect(classifyVisualError(400, "DataInspectionFailed")).toBe("moderation");
    expect(classifyVisualError(401, "InvalidApiKey")).toBe("bad_key");
    expect(classifyVisualError(400, "Arrearage")).toBe("quota");
    expect(classifyVisualError(429, "Throttling.RateQuota")).toBe("quota");
    expect(classifyVisualError(400, "InvalidParameter")).toBe("invalid_input");
    expect(classifyVisualError(null, null)).toBe("network");
    expect(classifyVisualError(500, "InternalError")).toBe("server");
  });
  it("费用 = 单价 × 实际张数；没填单价为 null；汇总分开算", () => {
    expect(estimateVisualCost(0.2, 3)).toBe(0.6);
    expect(estimateVisualCost(null, 3)).toBeNull();
    const job = (
      produced: number,
      cost: number | null,
      status: VisualJob["status"],
    ): VisualJob => ({
      id: "j",
      createdAt: "",
      finishedAt: null,
      shopId: null,
      kind: "main_image",
      provider: "bailian",
      model: "m",
      style: "white",
      requested: 2,
      produced,
      status,
      errorCode: null,
      errorMessage: null,
      estimatedCost: cost,
      outputs: [],
      requestId: null,
    });
    expect(
      summarizeVisualJobs([job(2, 0.4, "succeeded"), job(1, null, "partial"), job(0, 0, "failed")]),
    ).toEqual({
      jobs: 3,
      images: 3,
      cost: 0.4,
      unpricedImages: 1,
      failed: 1,
      videoSeconds: 0,
      unpricedSeconds: 0,
    });
  });
});
