// EcomPilot M4-8：AI 出图草稿——草稿存放（新的替换旧的）、经 MCP 调用填草稿、AI 拿不到生成。
import { describe, expect, it } from "vitest";
import { ecomTools, type EcomToolPorts } from "@ecom/core";
import { createEcomMcpDispatcher } from "../src/main/ecom-ai/index.js";
import { createVisualDrafts } from "../src/main/ecom-visual/index.js";

describe("草稿存放", () => {
  it("只放最新一份；处理掉的 id 对不上就不动；新草稿推给订阅者", () => {
    let n = 0;
    const drafts = createVisualDrafts({
      now: () => new Date("2026-12-17T08:00:00Z"),
      randomId: () => `id${++n}`,
    });
    const seen: string[] = [];
    const off = drafts.subscribe((d) => seen.push(d.id));
    const first = drafts.put({
      kind: "video",
      motion: "turntable",
      duration: 10,
      resolution: "1080p",
      extra: "",
      product: "",
      note: "",
    });
    const second = drafts.put({
      kind: "video",
      motion: "push-in",
      duration: 5,
      resolution: "720p",
      extra: "",
      product: "",
      note: "",
    });
    expect(drafts.current()?.id).toBe(second.id);
    expect(drafts.dismiss(first.id)).toBe(false);
    expect(drafts.current()?.id).toBe("id2");
    expect(drafts.dismiss(second.id)).toBe(true);
    expect(drafts.current()).toBeNull();
    off();
    drafts.put({
      kind: "video",
      motion: "turntable",
      duration: 10,
      resolution: "1080p",
      extra: "",
      product: "",
      note: "",
    });
    expect(seen).toEqual(["id1", "id2"]);
    expect(second.createdAt).toBe("2026-12-17T08:00:00.000Z");
  });
});

describe("经 MCP 填草稿", () => {
  it("tools/list 有出图草稿工具；tools/call 把草稿放进存放处，回复说明没生成没花钱", async () => {
    const drafts = createVisualDrafts({ now: () => new Date(), randomId: () => "d1" });
    const ports: EcomToolPorts = {
      now: () => new Date(),
      listShops: () => [],
      summarizeRecords: () => [],
      queryRecords: () => [],
      dailyTotals: () => [],
      visual: {
        providers: () => [],
        ledger: () => ({
          jobs: [],
          summary: {
            jobs: 0,
            images: 0,
            cost: 0,
            unpricedImages: 0,
            failed: 0,
            videoSeconds: 0,
            unpricedSeconds: 0,
          },
        }),
        draft: (body) => drafts.put(body),
      },
    };
    const dispatcher = createEcomMcpDispatcher({
      tools: () => ecomTools(ports),
      ports: () => ports,
    });
    const list = (await dispatcher.handle({ jsonrpc: "2.0", id: 1, method: "tools/list" })) as {
      result: { tools: { name: string; inputSchema: { type: string } }[] };
    };
    const names = list.result.tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "ecom_visual_draft_main",
        "ecom_visual_draft_detail",
        "ecom_visual_draft_video",
        "ecom_visual_ledger",
      ]),
    );
    expect(list.result.tools.every((t) => t.inputSchema.type === "object")).toBe(true);

    const call = (await dispatcher.handle({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "ecom_visual_draft_main",
        arguments: { styles: ["white", "studio"], product: "保温杯" },
      },
    })) as { result: { content: { text: string }[]; isError: boolean } };
    expect(call.result.isError).toBe(false);
    expect(call.result.content[0]!.text).toContain("没有花钱");
    expect(drafts.current()).toMatchObject({
      id: "d1",
      kind: "main",
      styles: ["white", "studio"],
      perStyle: 1,
    });

    const bad = (await dispatcher.handle({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "ecom_visual_draft_video", arguments: { motion: "free" } },
    })) as { result: { isError: boolean } };
    expect(bad.result.isError).toBe(true);
    // 没有生成工具
    const generate = (await dispatcher.handle({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "ecom_visual_generate", arguments: {} },
    })) as { error?: { message: string } };
    expect(generate.error?.message).toContain("Unknown tool");
  });
});
