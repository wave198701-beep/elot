// EcomPilot M4-8：AI 出图工具——只能填草稿、看账单；草稿校验、预计费用、不给文件路径。
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  draftUnits,
  ecomTools,
  type EcomToolPorts,
  runEcomTool,
  VISUAL_DRAFT_NEXT_STEP,
  type VisualDraftBody,
  type VisualJob,
  type VisualProviderView,
} from "../src/index.js";

const provider = (
  id: "bailian" | "ark",
  patch: Partial<VisualProviderView["settings"]> & { hasKey?: boolean } = {},
): VisualProviderView => ({
  provider: id,
  label: id === "bailian" ? "阿里云百炼" : "火山方舟",
  hasKey: patch.hasKey ?? true,
  keyHint: null,
  available: true,
  videoAvailable: true,
  settings: {
    model: "",
    baseUrl: "",
    pricePerImage: null,
    videoModel: "",
    pricePerSecond: null,
    ...patch,
  },
});

function setup() {
  const drafts: VisualDraftBody[] = [];
  const job: VisualJob = {
    id: "j1",
    createdAt: "2026-12-17T01:00:00.000Z",
    finishedAt: null,
    shopId: null,
    kind: "video",
    provider: "ark",
    model: "doubao-seedance-2-0-260128",
    style: "turntable",
    requested: 10,
    produced: 11,
    status: "succeeded",
    errorCode: null,
    errorMessage: null,
    estimatedCost: 3.3,
    outputs: ["C:\\Users\\me\\AppData\\Roaming\\EcomPilot\\ecom\\visual\\video-j1.mp4"],
    requestId: "cgt-1",
  };
  const ports: EcomToolPorts = {
    now: () => new Date("2026-12-17T00:00:00Z"),
    listShops: () => [{ shop: { id: "shop_1" }, login: {}, windowOpen: false }] as never,
    summarizeRecords: () => [],
    queryRecords: () => [],
    dailyTotals: () => [],
    visual: {
      providers: () => [
        provider("bailian", { pricePerImage: 0.2, pricePerSecond: 0.5 }),
        provider("ark", { hasKey: false }),
      ],
      ledger: () => ({
        jobs: [job],
        summary: {
          jobs: 1,
          images: 0,
          cost: 3.3,
          unpricedImages: 0,
          failed: 0,
          videoSeconds: 11,
          unpricedSeconds: 0,
        },
      }),
      draft: (body) => {
        drafts.push(body);
        return { ...body, id: `d${drafts.length}`, createdAt: "x" };
      },
    },
  };
  const tool = (name: string) => ecomTools(ports).find((t) => t.name === name)!;
  return { ports, drafts, tool };
}

describe("出图工具列表", () => {
  it("没有接出图时没有出图工具；接了有 3 个填草稿 + 1 个账单，入参都是对象", () => {
    expect(ecomTools({}).some((t) => t.name.startsWith("ecom_visual"))).toBe(false);
    const { ports } = setup();
    const names = ecomTools(ports)
      .map((t) => t.name)
      .filter((n) => n.startsWith("ecom_visual"));
    expect(names).toEqual([
      "ecom_visual_draft_main",
      "ecom_visual_draft_detail",
      "ecom_visual_draft_video",
      "ecom_visual_ledger",
    ]);
    for (const t of ecomTools(ports)) {
      const schema = z.toJSONSchema(t.input, { io: "input" }) as { type?: string };
      expect(schema.type, t.name).toBe("object");
    }
    // 没有任何一个出图工具能直接生成
    expect(names.some((n) => /generate|create/.test(n))).toBe(false);
  });
});

describe("填主图草稿", () => {
  it("补上默认值、放到页面上、按单价估费用，告诉 AI 还没生成", async () => {
    const { ports, drafts, tool } = setup();
    const out = await runEcomTool(tool("ecom_visual_draft_main"), ports, {
      product: "保温杯",
      styles: ["white", "home", "festive"],
      perStyle: 2,
      overlay: {
        template: "bottom-bar",
        title: "加厚保温杯",
        sellingPoints: ["12小时保温"],
        price: "59.9",
      },
      note: "白底做首图，居家和节日做辅图",
    });
    expect(out).toMatchObject({
      ok: true,
      result: {
        ok: true,
        draftId: "d1",
        willGenerate: "6 张图",
        estimates: [
          { provider: "阿里云百炼", hasKey: true, estimatedCost: 1.2 },
          { provider: "火山方舟", hasKey: false, estimatedCost: null },
        ],
        next: VISUAL_DRAFT_NEXT_STEP,
      },
    });
    expect(VISUAL_DRAFT_NEXT_STEP).toContain("还没有生成，也没有花钱");
    expect(drafts[0]).toMatchObject({
      kind: "main",
      extra: "",
      overlay: { template: "bottom-bar", priceLabel: "到手价", badge: "", price: "59.9" },
    });
  });

  it("风格不认识、价格写汉字、店铺不存在都拒绝，不放草稿", async () => {
    const { ports, drafts, tool } = setup();
    const main = tool("ecom_visual_draft_main");
    expect((await runEcomTool(main, ports, { styles: ["anime"] })).ok).toBe(false);
    expect(
      (await runEcomTool(main, ports, { styles: ["white"], overlay: { price: "九十九" } })).ok,
    ).toBe(false);
    const wrongShop = await runEcomTool(main, ports, { styles: ["white"], shopId: "shop_x" });
    expect(wrongShop).toMatchObject({ ok: true, result: { ok: false } });
    expect(drafts).toHaveLength(0);
  });
});

describe("填详情页和短视频草稿", () => {
  it("详情页：用原图的屏不算钱；标题超过 12 字拒绝", async () => {
    const { ports, drafts, tool } = setup();
    const detail = tool("ecom_visual_draft_detail");
    const out = await runEcomTool(detail, ports, {
      sections: [
        { title: "商品全貌", style: "source" },
        { title: "保温 12 小时", text: "早上装的热水晚上还烫嘴" },
        { title: "一键开盖", style: "home" },
      ],
    });
    expect(out).toMatchObject({ result: { willGenerate: "2 张图（每屏一张）" } });
    expect(draftUnits(drafts[0]!)).toBe(2);
    expect(drafts[0]).toMatchObject({ theme: "light", sections: [{}, { style: "studio" }, {}] });
    expect(
      (await runEcomTool(detail, ports, { sections: [{ title: "这是一个超过十二个字的标题啊" }] }))
        .ok,
    ).toBe(false);
  });

  it("短视频：按秒估价；时长只能 5/10/15；自己描述必须写要求", async () => {
    const { ports, tool } = setup();
    const video = tool("ecom_visual_draft_video");
    expect(await runEcomTool(video, ports, { duration: 15 })).toMatchObject({
      result: {
        willGenerate: "15 秒视频",
        estimates: [{ estimatedCost: 7.5 }, { estimatedCost: null }],
      },
    });
    expect((await runEcomTool(video, ports, { duration: 12 })).ok).toBe(false);
    const free = await runEcomTool(video, ports, { motion: "free" });
    expect(free).toMatchObject({ ok: false, message: expect.stringContaining("extra") });
  });
});

describe("出图账单", () => {
  it("给汇总和最近记录，不给文件路径和任务以外的东西", async () => {
    const { ports, tool } = setup();
    const out = await runEcomTool(tool("ecom_visual_ledger"), ports, {});
    expect(out).toMatchObject({
      ok: true,
      result: {
        summary: { videoSeconds: 11, knownCost: 3.3 },
        recent: [{ kind: "短视频", style: "360° 旋转展示", amount: "11 秒", estimatedCost: 3.3 }],
      },
    });
    expect(JSON.stringify(out)).not.toContain("AppData");
  });
});
