// EcomPilot M4-6：详情页长图的规则——请求校验、画面提示词、逐字校验。
import { describe, expect, it } from "vitest";
import {
  buildDetailScreenPrompt,
  DETAIL_SOURCE_IMAGE,
  detailComposeRequestSchema,
  detailGenerateRequestSchema,
  findStyle,
  verifyDetailScreen,
} from "../src/index.js";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("详情页请求", () => {
  it("每屏要有标题；标题 ≤12、说明 ≤40；最多 8 屏", () => {
    const section = {
      key: "a",
      title: "12小时保温",
      text: "早上倒的热水，下班还烫嘴",
      style: "home",
    };
    const ok = detailGenerateRequestSchema.safeParse({
      provider: "ark",
      sourceImage: PNG,
      sections: [section],
    });
    expect(ok.success).toBe(true);
    const bad = (patch: object) =>
      detailGenerateRequestSchema.safeParse({
        provider: "ark",
        sourceImage: PNG,
        sections: [{ ...section, ...patch }],
      });
    expect(bad({ title: " " }).error?.issues[0]?.message).toBe("每屏都要写标题");
    expect(bad({ title: "一".repeat(13) }).error?.issues[0]?.message).toBe("标题最多 12 个字");
    expect(bad({ text: "一".repeat(41) }).error?.issues[0]?.message).toBe("说明最多 40 个字");
    expect(
      detailGenerateRequestSchema.safeParse({
        provider: "ark",
        sourceImage: PNG,
        sections: Array.from({ length: 9 }, (_, i) => ({ ...section, key: String(i) })),
      }).success,
    ).toBe(false);
  });

  it("拼接：用原图的屏必须带实拍图；没有画面的屏不能拼", () => {
    const withSource = detailComposeRequestSchema.safeParse({
      sections: [{ title: "原图", image: DETAIL_SOURCE_IMAGE }],
    });
    expect(withSource.success).toBe(false);
    expect(withSource.error?.issues[0]?.message).toBe("用原图的屏需要先上传商品实拍图");
    expect(
      detailComposeRequestSchema.safeParse({
        sourceImage: PNG,
        sections: [{ title: "原图", image: DETAIL_SOURCE_IMAGE }],
      }).data?.theme,
    ).toBe("light");
    expect(
      detailComposeRequestSchema.safeParse({ sections: [{ title: "空", image: "" }] }).error
        ?.issues[0]?.message,
    ).toBe("这一屏还没有画面");
  });
});

describe("画面提示词", () => {
  it("带上卖点、要求商品不变、画面不出字，最长也在 300 字以内", () => {
    const style = findStyle("outdoor")!;
    const prompt = buildDetailScreenPrompt({
      style,
      product: "保温杯",
      title: "12小时保温",
      text: "早上倒的热水，下班还烫嘴",
    });
    expect(prompt).toContain("（保温杯）");
    expect(prompt).toContain("12小时保温：早上倒的热水，下班还烫嘴");
    expect(prompt).toContain("与图1完全一致");
    expect(prompt).toContain("不要出现任何文字");
    const longest = buildDetailScreenPrompt({
      style,
      product: "长".repeat(40),
      title: "标".repeat(12),
      text: "说".repeat(40),
    });
    expect([...longest].length).toBeLessThanOrEqual(300);
  });
});

describe("逐字校验", () => {
  it("标题一段、说明可分多行；少字、错字都报出来", () => {
    const want = { title: "一键开盖", text: "单手就能打开，开车也方便" };
    expect(verifyDetailScreen(want, ["一键开盖", "单手就能打开，", "开车也方便"])).toEqual([]);
    expect(verifyDetailScreen({ title: "只有标题", text: "" }, ["只有标题"])).toEqual([]);
    expect(verifyDetailScreen(want, ["一键开盖", "单手就能打开"])).toHaveLength(1);
    expect(verifyDetailScreen(want, ["一健开盖", "单手就能打开，开车也方便"])[0]).toContain(
      "标题应为「一键开盖」",
    );
  });
});
