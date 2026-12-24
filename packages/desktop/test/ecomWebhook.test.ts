// EcomPilot M2-6：飞书 / 钉钉群机器人推送。用本机模拟服务器测试，不连真实平台。
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildDailyReport,
  checkWebhookUrl,
  maskWebhookUrl,
  METRICS,
  redactSecrets,
  renderReportPush,
} from "@ecom/core";
import { createWebhookService, type SecretBox } from "../src/main/ecom-shops/webhooks.js";

const FEISHU = "https://open.feishu.cn/open-apis/bot/v2/hook/0123abcd-4567-89ef-aaaa-bbbbccccdddd";
const DING = "https://oapi.dingtalk.com/robot/send?access_token=abcdef0123456789abcdef0123456789";

const report = buildDailyReport({
  date: "2026-12-14",
  generatedAt: "2026-12-15T01:00:00.000Z",
  defs: METRICS,
  alerts: [
    {
      key: "k",
      rule: "out_of_stock",
      level: "alert",
      shopId: "a",
      date: "2026-12-14",
      title: "「甲店」商品断货",
      detail: "连衣裙（1）库存为 0",
      sources: [],
    },
  ],
  shops: [
    {
      shopId: "a",
      shopName: "甲店",
      metrics: new Map([
        [
          "visitors",
          new Map([
            ["2026-12-13", 100],
            ["2026-12-14", 120],
          ]),
        ],
      ]),
      sources: [],
    },
    { shopId: "b", shopName: "乙店", metrics: new Map(), sources: [] },
  ],
});

describe("推送（纯函数）", () => {
  it("地址校验：只认飞书 / 钉钉群机器人的 https 地址", () => {
    expect(checkWebhookUrl("feishu", FEISHU)).toBeNull();
    expect(checkWebhookUrl("dingtalk", DING)).toBeNull();
    expect(checkWebhookUrl("feishu", DING)).toContain("不是飞书群机器人地址");
    expect(checkWebhookUrl("dingtalk", FEISHU)).toContain("不是钉钉群机器人地址");
    expect(checkWebhookUrl("feishu", FEISHU.replace("https", "http"))).toBe(
      "地址必须以 https:// 开头",
    );
    expect(
      checkWebhookUrl("feishu", "https://evil.example.com/open-apis/bot/v2/hook/12345678"),
    ).toContain("不是飞书");
    expect(checkWebhookUrl("feishu", "随便")).toContain("地址格式不对");
    expect(checkWebhookUrl("feishu", "http://127.0.0.1:9/x")).not.toBeNull();
    expect(checkWebhookUrl("feishu", "http://127.0.0.1:9/x", true)).toBeNull();
  });

  it("打码与去密钥", () => {
    expect(maskWebhookUrl(FEISHU)).toBe("https://open.feishu.cn/…****dddd");
    expect(maskWebhookUrl(DING)).toBe("https://oapi.dingtalk.com/…****6789");
    expect(redactSecrets(`连接 ${DING} 失败`, [])).not.toContain("abcdef0123");
    expect(redactSecrets(`连接 ${FEISHU} 失败`, [])).not.toContain("0123abcd");
    expect(redactSecrets("密钥 SEC123 错了", ["SEC123"])).toBe("密钥 **** 错了");
  });

  it("推送摘要：汇总、告警、没数据的店铺、去软件里看完整日报", () => {
    const { title, text } = renderReportPush(report);
    expect(title).toBe("波动数字电商 2026-12-14 店铺日报");
    expect(text).toContain("- 访客数：120（比前一天 +20%）");
    expect(text).toContain("🔴 「甲店」商品断货：连衣裙（1）库存为 0");
    expect(text).toContain("没有数据的店铺：乙店");
    expect(text).toContain("波动数字电商 →「店铺」→「日报」");
  });
});

describe("推送服务（本机模拟服务器）", () => {
  let dir: string | null = null;
  let server: Server | null = null;
  afterEach(async () => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = null;
    await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
    server = null;
  });

  // 假的系统加密：反转再 base64，能看出文件里没有原文。
  const box: SecretBox = {
    available: () => true,
    encrypt: (s) => Buffer.from([...s].reverse().join("")).toString("base64"),
    decrypt: (s) => [...Buffer.from(s, "base64").toString()].reverse().join(""),
  };

  async function mock(reply: (req: { url: string; body: any }) => unknown) {
    const seen: Array<{ url: string; body: any }> = [];
    server = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const entry = { url: req.url ?? "", body: JSON.parse(raw) };
        seen.push(entry);
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(reply(entry)));
      });
    });
    await new Promise<void>((done) => server!.listen(0, "127.0.0.1", () => done()));
    const port = (server!.address() as { port: number }).port;
    return { base: `http://127.0.0.1:${port}`, seen };
  }

  function service() {
    dir = mkdtempSync(join(tmpdir(), "ecom-webhook-"));
    let seq = 0;
    return createWebhookService({
      dataDir: () => dir!,
      box,
      fetch: (url, init) => fetch(url, init),
      now: () => new Date("2026-12-15T01:00:00Z"),
      randomId: () => `w${++seq}`,
      allowLocal: true,
      timeoutMs: 2000,
    });
  }

  it("飞书：加签名、卡片消息；同一天只推一次，强制可重推；文件里没有地址和密钥原文", async () => {
    const { base, seen } = await mock(() => ({ code: 0, msg: "success" }));
    const hooks = service();
    const url = `${base}/open-apis/bot/v2/hook/abcdefgh1234`;
    const target = await hooks.save({
      kind: "feishu",
      name: "运营群",
      enabled: true,
      url,
      secret: "SEC-feishu",
    });
    expect(target).toMatchObject({
      id: "w1",
      maskedUrl: "http://127.0.0.1/…****1234",
      hasSecret: true,
    });
    const stored = readFileSync(join(dir!, "ecom", "webhooks.json"), "utf8");
    expect(stored).not.toContain("abcdefgh1234");
    expect(stored).not.toContain("SEC-feishu");

    const results = await hooks.pushReport(report);
    expect(results).toEqual([{ id: "w1", name: "运营群", ok: true, message: "已推送" }]);
    const body = seen[0]!.body;
    expect(body.msg_type).toBe("interactive");
    expect(body.card.elements[0].content).toContain("「甲店」商品断货");
    const ts = String(Date.parse("2026-12-15T01:00:00Z") / 1000);
    expect(body.timestamp).toBe(ts);
    expect(body.sign).toBe(createHmac("sha256", `${ts}\nSEC-feishu`).update("").digest("base64"));

    expect((await hooks.pushReport(report))[0]).toMatchObject({ skipped: true });
    expect(seen).toHaveLength(1);
    await hooks.pushReport(report, true);
    expect(seen).toHaveLength(2);
    expect((await hooks.list())[0]?.lastPush).toMatchObject({ date: "2026-12-14", ok: true });
  });

  it("钉钉：签名在地址上、markdown 消息；平台报错原样转成中文；测试消息", async () => {
    const { base, seen } = await mock(({ body }) =>
      body.markdown.title.includes("测试")
        ? { errcode: 0, errmsg: "ok" }
        : { errcode: 310000, errmsg: "keywords not in content" },
    );
    const hooks = service();
    const url = `${base}/robot/send?access_token=tok123`;
    await hooks.save({ kind: "dingtalk", name: "老板群", enabled: true, url, secret: "SEC-ding" });
    expect(await hooks.test("w1")).toEqual({ ok: true, message: "已推送" });
    const ts = String(Date.parse("2026-12-15T01:00:00Z"));
    const sign = createHmac("sha256", "SEC-ding").update(`${ts}\nSEC-ding`).digest("base64");
    expect(seen[0]!.url).toBe(
      `/robot/send?access_token=tok123&timestamp=${ts}&sign=${encodeURIComponent(sign)}`,
    );
    expect(seen[0]!.body.msgtype).toBe("markdown");

    const [result] = await hooks.pushReport(report);
    expect(result).toMatchObject({ ok: false, message: "钉钉返回：keywords not in content" });
    // 失败的不算推过，下次还会推。
    expect((await hooks.pushReport(report))[0]?.skipped).toBeUndefined();
  });

  it("保存时校验；关掉的不推；连不上给中文提示；删除", async () => {
    const hooks = service();
    await expect(
      hooks.save({ kind: "feishu", name: "", enabled: true, url: FEISHU }),
    ).rejects.toThrow("名称要 1–40 个字");
    await expect(hooks.save({ kind: "feishu", name: "群", enabled: true })).rejects.toThrow(
      "请填写群机器人地址",
    );
    await expect(
      hooks.save({ kind: "feishu", name: "群", enabled: true, url: DING }),
    ).rejects.toThrow("不是飞书群机器人地址");
    const noCrypto = createWebhookService({
      dataDir: () => dir!,
      box: { ...box, available: () => false },
      fetch: () => Promise.reject(new Error("x")),
      now: () => new Date(),
      randomId: () => "x",
    });
    await expect(
      noCrypto.save({ kind: "feishu", name: "群", enabled: true, url: FEISHU }),
    ).rejects.toThrow("系统加密不可用");

    await hooks.save({
      kind: "feishu",
      name: "关掉的",
      enabled: false,
      url: "http://127.0.0.1:9/open-apis/bot/v2/hook/abcdefgh",
    });
    await hooks.save({
      kind: "feishu",
      name: "连不上",
      enabled: true,
      url: "http://127.0.0.1:9/open-apis/bot/v2/hook/abcdefgh",
    });
    const results = await hooks.pushReport(report);
    expect(results).toEqual([
      { id: "w2", name: "连不上", ok: false, message: "推送失败：网络连不上" },
    ]);
    // 改名不用重填地址。
    expect(
      await hooks.save({ id: "w2", kind: "feishu", name: "改名", enabled: true }),
    ).toMatchObject({ name: "改名" });
    await hooks.remove("w1");
    expect((await hooks.list()).map((t) => t.name)).toEqual(["改名"]);
    await expect(hooks.remove("w1")).rejects.toThrow("找不到这个推送目标");
  });
});
