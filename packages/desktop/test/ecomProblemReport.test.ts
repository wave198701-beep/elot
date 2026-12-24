// EcomPilot 1.0 试用：问题报告只带排查要用的内容，不带 Key、店铺名、评价、订单。
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { redactDiagnosticLogText } from "@zcode/shared";
import type { ApprovalItem, EmployeeRun, ShopListItem } from "@ecom/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fromBuffer } from "yauzl";
import {
  buildProblemReport,
  exportProblemReport,
  pickEcomLogLines,
  withErrorText,
} from "../src/main/ecom-shops/problemReport.js";
import { openEcomModelCenter, registerEcomOpener } from "../../ui/src/ecom/ecomSection.js";

const KEY = "sk-fakefakefakefakefakefake1234";
const shop = {
  shop: { id: "shop_abc12345", name: "云朵家居旗舰店", platform: "tmall" },
  login: { status: "expired" },
  windowOpen: false,
} as unknown as ShopListItem;
const run = (patch: Partial<EmployeeRun>) =>
  ({
    id: "r1",
    taskId: "daily_report",
    employee: "analyst",
    trigger: "manual",
    trial: true,
    startedAt: "2026-12-21T01:00:00.000Z",
    status: "failed",
    summary: "云朵家居旗舰店：页面里找不到「支付金额」",
    steps: [{ label: "打开生意参谋", kind: "browser", ok: false, note: "等了 20 秒没打开" }],
    ...patch,
  }) as unknown as EmployeeRun;
const base = {
  now: new Date("2026-12-21T02:00:00.000Z"),
  note: `日报没出来，电话 13800138000`,
  about: ["软件版本：4.2.0"],
  shops: [shop],
  models: ["豆包：已填 Key"],
  runs: [run({})],
  approvals: [] as ApprovalItem[],
  logLines: [],
  redact: redactDiagnosticLogText,
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ecom-report-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function unzip(path: string): Promise<Map<string, string>> {
  return new Promise((resolve, reject) => {
    fromBuffer(readFileSync(path), { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(error);
      const out = new Map<string, string>();
      zip.on("entry", (entry) =>
        zip.openReadStream(entry, (failed, stream) => {
          if (failed || !stream) return reject(failed);
          const chunks: Buffer[] = [];
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("end", () => {
            out.set(entry.fileName, Buffer.concat(chunks).toString("utf8"));
            zip.readEntry();
          });
        }),
      );
      zip.on("end", () => resolve(out));
      zip.readEntry();
    });
  });
}

describe("问题报告正文", () => {
  it("失败原因和步骤在，店铺名、手机号、Key、网址参数都换掉", () => {
    const text = buildProblemReport({
      ...base,
      logLines: [
        `[t] [warn] [pid:1] [main] [ecom-shops] 云朵家居旗舰店 api_key=${KEY} https://sycm.taobao.com/a?token=abc`,
      ],
    });
    expect(text).toContain("店铺1：平台 tmall，登录状态 expired");
    expect(text).toContain("等了 20 秒没打开");
    expect(text).toContain("https://sycm.taobao.com/a");
    for (const secret of ["云朵家居", "13800138000", KEY, "token=abc", "shop_abc12345"])
      expect(text).not.toContain(secret);
  });

  it("成功的结果不带数字；审批单不带标题、内容、参数", () => {
    const text = buildProblemReport({
      ...base,
      runs: [run({ status: "done", summary: "昨天支付 98765 元", detail: "访客 4321" } as never)],
      approvals: [
        {
          id: "a1",
          kind: "review_reply",
          shopId: "shop_abc12345",
          shopName: "云朵家居旗舰店",
          title: "回复差评：杯子碎了",
          context: "买家说杯子碎了",
          options: ["亲，很抱歉"],
          dedupeKey: "k",
          params: { reviewId: "556677" },
          createdAt: "2026-12-21T01:00:00.000Z",
          status: "failed",
          result: "找不到这条评价「杯子碎了」",
        } as ApprovalItem,
      ],
    });
    expect(text).toContain("review_reply 店铺1 → failed");
    expect(text).toContain("找不到这条评价「…」");
    for (const hidden of ["98765", "4321", "杯子碎了", "很抱歉", "556677"])
      expect(text).not.toContain(hidden);
  });

  it("日志只留主进程里电商部分的行", () => {
    const keep = "[2026-12-21 10:00:00.000] [warn] [pid:1] [main] [ecom-employees] daily failed";
    const other = [
      "[2026-12-21 10:00:00.000] [info] [pid:1] [main] [host-log] [ecom-x] 对话内容",
      "[2026-12-21 10:00:00.000] [info] [pid:1] [main] [startup] C:\\ecom-shops",
    ];
    expect(pickEcomLogLines([keep, ...other].join("\r\n"))).toEqual([keep]);
  });
});

describe("导出压缩包", () => {
  const ports = () => ({
    dataDir: () => dir,
    logDir: () => join(dir, "logs"),
    outputDir: () => join(dir, "out"),
    about: () => base.about,
    models: () => base.models,
    shops: async () => [shop],
    redact: redactDiagnosticLogText,
    now: () => new Date(),
  });

  it("没有任何数据也能导出；样本勾选了才带", async () => {
    const samples = join(dir, "ecom", "samples", "shop_abc12345");
    mkdirSync(samples, { recursive: true });
    writeFileSync(join(samples, "a.html"), "<p>样本</p>");
    writeFileSync(join(dir, "ecom", "employee-runs.json"), JSON.stringify({ runs: [run({})] }));
    const plain = await unzip(
      await exportProblemReport(ports(), { note: "打不开", withSamples: false }),
    );
    expect([...plain.keys()]).toEqual(["问题报告.txt"]);
    expect(plain.get("问题报告.txt")).toContain("daily_report manual 试用期 → failed");
    await new Promise((r) => setTimeout(r, 1100));
    const withSamples = await unzip(
      await exportProblemReport(ports(), { note: "", withSamples: true }),
    );
    expect(withSamples.get("页面样本/1.html")).toBe("<p>样本</p>");
  });
});

describe("日志和入口", () => {
  it("日志里的错误写成文字，不再是空的 {}", () => {
    const warn = vi.fn();
    withErrorText({ info: () => undefined, warn }).warn("[ecom] 失败", new TypeError("坏了"));
    expect(warn.mock.calls[0]![0]).toBe("[ecom] 失败");
    expect(warn.mock.calls[0]![1]).toMatch(/^TypeError: 坏了/);
    expect(JSON.stringify(warn.mock.calls[0]![1])).not.toBe("{}");
  });

  it("有左侧栏时「配置模型」打开模型中心，没有时交回原来的设置页", () => {
    expect(openEcomModelCenter()).toBe(false);
    const open = vi.fn();
    const remove = registerEcomOpener(open);
    expect(openEcomModelCenter()).toBe(true);
    expect(open).toHaveBeenCalledOnce();
    remove();
    expect(openEcomModelCenter()).toBe(false);
  });
});
