// EcomPilot M4-6：详情页——每屏一次请求一条账单、失败不扣费、Key 错停止；本机排版逐字校验、只读出图目录、输出每屏和长图。
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createVisualService,
  createVisualSettings,
  type DetailRenderer,
  insideVisualDir,
  localTime,
  openVisualJobs,
  VisualError,
  visualDbPath,
  type VisualProgress,
  type VisualProviderClient,
} from "../src/main/ecom-visual/index.js";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const dirs: string[] = [];
const closers: (() => void)[] = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const box = {
  available: () => true,
  encrypt: (plain: string) => `sealed:${Buffer.from(plain).toString("base64")}`,
  decrypt: (sealed: string) => Buffer.from(sealed.slice(7), "base64").toString(),
};

/** 假排版：把画面字节和文字原样拼起来，方便检查拼接顺序。 */
const fakeDetail = (lie = false): DetailRenderer & { seen: Buffer[] } => {
  const seen: Buffer[] = [];
  return {
    seen,
    screen: async (image, text) => {
      seen.push(image);
      return {
        jpeg: Buffer.from(`[${text.title}]`),
        drawn: lie
          ? [text.title.slice(1), text.text]
          : [text.title, ...(text.text ? [text.text] : [])],
        height: 1000,
      };
    },
    stitch: async (screens) => ({
      jpeg: Buffer.concat(screens),
      height: screens.length * 1000,
    }),
  };
};

function setup(
  client: VisualProviderClient,
  detail = fakeDetail(),
  emit: (progress: VisualProgress) => void = () => {},
) {
  const dir = mkdtempSync(join(tmpdir(), "ecom-visual-detail-"));
  dirs.push(dir);
  const settings = createVisualSettings({ dataDir: () => dir, box });
  settings.setKey("bailian", "sk-abcdef123456");
  settings.save("bailian", { pricePerImage: 0.2 });
  const jobs = openVisualJobs(visualDbPath(dir));
  closers.push(() => jobs.close());
  let n = 0;
  const service = createVisualService({
    dataDir: () => dir,
    settings,
    jobs: () => jobs,
    providers: { bailian: client },
    overlay: { render: async () => ({ png: Buffer.from("x"), drawn: [] }) },
    detail,
    now: () => new Date("2026-12-16T08:00:00Z"),
    randomId: () => `id${++n}`,
    emit,
  });
  return { dir, jobs, service, detail };
}

const sections = [
  { key: "s1", title: "12小时保温", text: "早上倒的热水，下班还烫嘴", style: "home" },
  { key: "s2", title: "一键开盖", text: "", style: "white" },
];

describe("出图文件夹日期", () => {
  it("按本机时间分日期（早上 8 点前不会跑到前一天）", () => {
    expect(localTime(new Date(2026, 11, 17, 7, 5, 9))).toEqual({
      day: "2026-12-17",
      stamp: "20261217-070509",
    });
  });
});

describe("详情页：出画面", () => {
  it("每屏的进度都带屏编号：开始一条、结束一条（M4-13 界面按屏显示状态）", async () => {
    const events: VisualProgress[] = [];
    const { service } = setup(
      {
        generate: async () => ({ images: [Buffer.from([0x89, 0x50])], requestId: null }),
      },
      fakeDetail(),
      (progress) => events.push(progress),
    );
    await service.generateDetailScreens({ provider: "bailian", sourceImage: PNG, sections });
    const jobs = events.flatMap((e) => (e.kind === "job" ? [[e.screenKey, e.job.status]] : []));
    expect(jobs).toEqual([
      ["s1", "running"],
      ["s1", "succeeded"],
      ["s2", "running"],
      ["s2", "succeeded"],
    ]);
    expect(events.at(-1)?.kind).toBe("done");
  });

  it("每屏一次请求、一张、一条账单（detail_screen），画面原样存下", async () => {
    const prompts: string[] = [];
    const { service, jobs, dir } = setup({
      generate: async (input) => {
        prompts.push(input.prompt);
        expect(input.n).toBe(1);
        return {
          images: [Buffer.from([0x89, 0x50, prompts.length])],
          requestId: `r${prompts.length}`,
        };
      },
    });
    const result = await service.generateDetailScreens({
      provider: "bailian",
      sourceImage: PNG,
      product: "保温杯",
      sections,
    });
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain("12小时保温：早上倒的热水，下班还烫嘴");
    expect(result.screens.map((s) => s.key)).toEqual(["s1", "s2"]);
    for (const screen of result.screens) {
      expect(screen.image && insideVisualDir(dir, screen.image)).toBeTruthy();
      expect(existsSync(screen.image!)).toBe(true);
    }
    const ledger = jobs.list(10);
    expect(ledger).toHaveLength(2);
    expect(ledger.every((j) => j.kind === "detail_screen" && j.estimatedCost === 0.2)).toBe(true);
  });

  it("审核不过的屏记 0 元、给原因，其他屏照常；Key 错后面的屏不再请求", async () => {
    let calls = 0;
    const { service } = setup({
      generate: async () => {
        calls += 1;
        if (calls === 1) throw new VisualError("moderation");
        return { images: [Buffer.from([0x89, 0x50])], requestId: null };
      },
    });
    const first = await service.generateDetailScreens({
      provider: "bailian",
      sourceImage: PNG,
      sections,
    });
    expect(first.screens[0]).toMatchObject({ image: null });
    expect(first.screens[0]?.errorMessage).toContain("审核");
    expect(first.jobs[0]).toMatchObject({ status: "failed", estimatedCost: 0 });
    expect(first.screens[1]?.image).toBeTruthy();

    calls = 0;
    const { service: service2 } = setup({
      generate: async () => {
        calls += 1;
        throw new VisualError("bad_key");
      },
    });
    const bad = await service2.generateDetailScreens({
      provider: "bailian",
      sourceImage: PNG,
      sections,
    });
    expect(calls).toBe(1);
    expect(bad.jobs.map((j) => j.errorCode)).toEqual(["bad_key", "cancelled"]);
  });

  it("提示词超过这家的上限：开工前拒绝，不请求不记账", async () => {
    let called = false;
    const { service, jobs } = setup({
      promptMax: 50,
      generate: async () => {
        called = true;
        return { images: [], requestId: null };
      },
    });
    await expect(
      service.generateDetailScreens({ provider: "bailian", sourceImage: PNG, sections }),
    ).rejects.toMatchObject({ code: "invalid_input" });
    expect(called).toBe(false);
    expect(jobs.list(10)).toHaveLength(0);
  });
});

describe("详情页：排版拼接", () => {
  it("按顺序排版、逐字校验，输出每屏和长图；用原图的屏用上传的图；不记账", async () => {
    const { service, jobs, dir, detail } = setup({
      generate: async () => ({ images: [Buffer.from([0x89, 0x50, 7])], requestId: null }),
    });
    const generated = await service.generateDetailScreens({
      provider: "bailian",
      sourceImage: PNG,
      sections: [sections[0]!],
    });
    const before = jobs.list(10).length;
    const result = await service.composeDetailPage({
      theme: "dark",
      sourceImage: PNG,
      sections: [
        { title: "原图", text: "", image: "source" },
        { title: sections[0]!.title, text: sections[0]!.text, image: generated.screens[0]!.image },
      ],
    });
    expect(detail.seen[0]).toEqual(Buffer.from(PNG.split(",")[1]!, "base64"));
    expect(detail.seen[1]).toEqual(Buffer.from([0x89, 0x50, 7]));
    expect(result.screens).toHaveLength(2);
    expect(result.screens[0]).toMatch(/screen-01\.jpg$/);
    expect(readFileSync(result.long, "utf8")).toBe("[原图][12小时保温]");
    expect(result.height).toBe(2000);
    expect(insideVisualDir(dir, result.long)).toBeTruthy();
    expect(jobs.list(10)).toHaveLength(before);
  });

  it("不读出图目录以外的文件；文件丢了提示重做；画的字和输入不一致就报错不出图", async () => {
    const { service, dir } = setup({ generate: async () => ({ images: [], requestId: null }) });
    const outside = join(dir, "secret.png");
    writeFileSync(outside, "x");
    await expect(
      service.composeDetailPage({ sections: [{ title: "偷看", image: outside }] }),
    ).rejects.toThrow("不在出图目录里");
    await expect(
      service.composeDetailPage({
        sections: [{ title: "穿越", image: join(dir, "ecom", "visual", "..", "..", "secret.png") }],
      }),
    ).rejects.toThrow("不在出图目录里");
    await expect(
      service.composeDetailPage({
        sections: [{ title: "丢了", image: join(dir, "ecom", "visual", "gone.png") }],
      }),
    ).rejects.toThrow("找不到了");

    const { service: liar } = setup(
      { generate: async () => ({ images: [], requestId: null }) },
      fakeDetail(true),
    );
    await expect(
      liar.composeDetailPage({
        sourceImage: PNG,
        sections: [{ title: "一键开盖", text: "单手打开", image: "source" }],
      }),
    ).rejects.toMatchObject({ code: "overlay_mismatch" });
  });
});
