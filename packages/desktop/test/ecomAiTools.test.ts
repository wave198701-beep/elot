// EcomPilot M1-7：给 AI 的电商工具（白名单查询带来源）、MCP 分发、管道转发和 MCP 配置登记。
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { type EcomToolPorts, ecomTools, IMPORT_DATASET_SCHEMAS, runEcomTool } from "@ecom/core";
import {
  buildRelayServerConfig,
  cliConfigPath,
  createEcomMcpDispatcher,
  loadOrCreateToken,
  pipePathFor,
  registerEcomMcpServer,
  startEcomPipeServer,
} from "../src/main/ecom-ai/index.js";
import { createEcomStore } from "../src/main/ecom-store/index.js";
import { createImportService } from "../src/main/ecom-import/index.js";

const repo = join(__dirname, "..", "..", "..");
const read = (p: string) => readFileSync(join(repo, p), "utf8");
const utf8 = (text: string) => new TextEncoder().encode(text);

async function setup() {
  const db = new DatabaseSync(":memory:");
  let seq = 0;
  const randomId = () => `id${String(++seq).padStart(10, "0")}`;
  const store = createEcomStore(db, { datasets: IMPORT_DATASET_SCHEMAS, randomId });
  const shopA = store.createShop({ name: "甲店", platform: "taobao" });
  const shopB = store.createShop({ name: "乙店", platform: "taobao" });
  const imports = createImportService({
    getStore: () => store,
    randomId,
    now: () => new Date("2026-12-15T02:00:00.000Z"),
  });
  const csv = utf8(
    "统计日期,访客数,支付金额（元）\n2026-12-12,80,40\n2026-12-13,100,50.5\n2026-12-14,120,60\n",
  );
  const preview = await imports.preview(shopA.id, "店铺日报.csv", csv);
  imports.commit(preview.token);
  const ports: EcomToolPorts = {
    now: () => new Date("2026-12-15T02:00:00.000Z"),
    listShops: () =>
      store.listShops().map((shop) => ({
        shop,
        login: store.getLoginState(shop.id),
        windowOpen: false,
      })),
    summarizeRecords: () => store.summarizeRecords(),
    queryRecords: (query) => store.queryRecords(query),
    dailyTotals: (query) => store.dailyTotals(query),
  };
  return { store, shopA, shopB, ports };
}

function tool(ports: EcomToolPorts, name: string) {
  const found = ecomTools(ports).find((t) => t.name === name);
  if (!found) throw new Error(`no tool ${name}`);
  return found;
}

describe("数据库汇总与倒序查询", () => {
  it("summarizeRecords 按店铺和数据集给出条数、日期范围", async () => {
    const { store, shopA } = await setup();
    expect(store.summarizeRecords()).toEqual([
      expect.objectContaining({
        shopId: shopA.id,
        dataset: "shop_daily",
        count: 3,
        firstDate: "2026-12-12",
        lastDate: "2026-12-14",
      }),
    ]);
  });

  it("newestFirst 按日期从新到旧", async () => {
    const { store } = await setup();
    const dates = (newestFirst: boolean) =>
      store.queryRecords({ dataset: "shop_daily", limit: 10, newestFirst }).map((r) => r.bizDate);
    expect(dates(true)).toEqual(["2026-12-14", "2026-12-13", "2026-12-12"]);
    expect(dates(false)).toEqual(["2026-12-12", "2026-12-13", "2026-12-14"]);
  });

  it("删除的店铺不出现在汇总里", async () => {
    const { store, shopA } = await setup();
    store.deleteShop(shopA.id);
    expect(store.summarizeRecords()).toEqual([]);
  });
});

describe("电商工具", () => {
  it("没有采集时只有查店铺、查数据、算指标、找异常、看告警、生成日报六个工具", async () => {
    const { ports } = await setup();
    expect(ecomTools(ports).map((t) => t.name)).toEqual([
      "ecom_list_shops",
      "ecom_query_records",
      "ecom_metrics",
      "ecom_anomalies",
      "ecom_alerts",
      "ecom_daily_report",
    ]);
    const withCollect = { ...ports, collect: async () => ({ ok: true }) };
    expect(ecomTools(withCollect).map((t) => t.name)).toContain("ecom_collect");
  });

  it("查店铺：带登录状态、数据概况、数据集白名单和回答规则", async () => {
    const { ports, shopA, shopB } = await setup();
    const out = await runEcomTool(tool(ports, "ecom_list_shops"), ports, {});
    expect(out.ok).toBe(true);
    const result = (
      out as { result: { shops: unknown[]; datasets: unknown[]; today: string; rule: string } }
    ).result;
    expect(result.today).toBe("2026-12-15");
    expect(result.rule).toContain("来源");
    expect(result.shops).toEqual([
      expect.objectContaining({
        shopId: shopA.id,
        name: "甲店",
        platform: "淘宝",
        data: [expect.objectContaining({ dataset: "shop_daily", label: "店铺每日指标", count: 3 })],
      }),
      expect.objectContaining({ shopId: shopB.id, data: [] }),
    ]);
  });

  it("查数据：每行带来源，limit 截断时 truncated 为 true", async () => {
    const { ports, shopA } = await setup();
    const out = await runEcomTool(tool(ports, "ecom_query_records"), ports, {
      dataset: "shop_daily",
      shopId: shopA.id,
      limit: 2,
    });
    const result = (out as { result: { truncated: boolean; rows: Array<Record<string, unknown>> } })
      .result;
    expect(result.truncated).toBe(true);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      shop: "甲店",
      date: "2026-12-14",
      data: { visitors: 120 },
      source: "导入的文件「店铺日报.csv」（2026-12-15 10:00 北京时间 导入）",
    });
  });

  it("查数据：日期范围、不存在的店铺、白名单外的数据集", async () => {
    const { ports } = await setup();
    const query = tool(ports, "ecom_query_records");
    const ranged = await runEcomTool(query, ports, {
      dataset: "shop_daily",
      fromDate: "2026-12-13",
      toDate: "2026-12-13",
    });
    expect((ranged as { result: { rows: unknown[]; truncated: boolean } }).result).toMatchObject({
      truncated: false,
      rows: [expect.objectContaining({ date: "2026-12-13" })],
    });
    expect(await runEcomTool(query, ports, { dataset: "shop_daily", shopId: "nope" })).toEqual({
      ok: true,
      result: { ok: false, message: expect.stringContaining("找不到这个店铺") },
    });
    const bad = await runEcomTool(query, ports, { dataset: "users" });
    expect(bad).toMatchObject({ ok: false, message: expect.stringContaining("参数不对：dataset") });
    const badDate = await runEcomTool(query, ports, { dataset: "orders", fromDate: "12/13" });
    expect(badDate).toMatchObject({ ok: false, message: expect.stringContaining("YYYY-MM-DD") });
    const tooMany = await runEcomTool(query, ports, { dataset: "orders", limit: 500 });
    expect(tooMany.ok).toBe(false);
  });

  it("采集：失败原因转成中文说明", async () => {
    const { ports } = await setup();
    const withCollect: EcomToolPorts = {
      ...ports,
      collect: async () => ({ ok: false, reason: "auth_required", message: "" }),
    };
    const out = await runEcomTool(tool(withCollect, "ecom_collect"), withCollect, {
      shopId: "s",
      resourceId: "r",
    });
    expect(out).toMatchObject({ ok: true, result: { ok: false, reason: "auth_required" } });
    expect((out as { result: { message: string } }).result.message.length).toBeGreaterThan(0);
  });
});

describe("MCP 分发", () => {
  it("initialize / tools/list / tools/call / 未知方法 / 通知", async () => {
    const { ports } = await setup();
    const mcp = createEcomMcpDispatcher({ tools: () => ecomTools(ports), ports: () => ports });
    const init = await mcp.handle({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26" },
    });
    expect(init).toMatchObject({
      id: 1,
      result: { protocolVersion: "2025-03-26", serverInfo: { name: "ecompilot" } },
    });
    expect(await mcp.handle({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
    const list = (await mcp.handle({ jsonrpc: "2.0", id: 2, method: "tools/list" })) as {
      result: {
        tools: Array<{ name: string; inputSchema: { type: string; properties?: object } }>;
      };
    };
    expect(list.result.tools.map((t) => t.name)).toEqual([
      "ecom_list_shops",
      "ecom_query_records",
      "ecom_metrics",
      "ecom_anomalies",
      "ecom_alerts",
      "ecom_daily_report",
    ]);
    expect(list.result.tools[1]?.inputSchema).toMatchObject({
      type: "object",
      // M5-2 起 AI 也能查导入的结算流水、退款、评价。
      properties: {
        dataset: {
          enum: [
            "shop_daily",
            "products",
            "orders",
            "settlements",
            "refunds",
            "reviews",
            "market_items",
          ],
        },
      },
    });
    const call = (await mcp.handle({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "ecom_query_records", arguments: { dataset: "shop_daily", limit: 1 } },
    })) as { result: { isError: boolean; content: Array<{ text: string }> } };
    expect(call.result.isError).toBe(false);
    expect(JSON.parse(call.result.content[0]?.text ?? "")).toMatchObject({ truncated: true });
    const invalid = (await mcp.handle({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "ecom_query_records", arguments: {} },
    })) as { result: { isError: boolean } };
    expect(invalid.result.isError).toBe(true);
    expect(await mcp.handle({ jsonrpc: "2.0", id: 5, method: "resources/list" })).toMatchObject({
      error: { code: -32601 },
    });
    expect(
      await mcp.handle({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "x" } }),
    ).toMatchObject({ error: { code: -32602 } });
  });
});

describe("管道和转发", () => {
  it("转发进程经管道完成 initialize 和查询；口令不对直接断开", async () => {
    const { ports } = await setup();
    const dir = mkdtempSync(join(tmpdir(), "ecom-ai-"));
    const mcp = createEcomMcpDispatcher({ tools: () => ecomTools(ports), ports: () => ports });
    const token = loadOrCreateToken(join(dir, "ecom", "mcp-token"));
    expect(loadOrCreateToken(join(dir, "ecom", "mcp-token"))).toBe(token);
    const endpoint = await startEcomPipeServer({
      dispatcher: mcp,
      pipePath: pipePathFor(dir),
      token,
    });
    const relay = (relayToken: string) => {
      const config = buildRelayServerConfig({
        execPath: process.execPath,
        pipePath: endpoint.pipePath,
        token: relayToken,
      });
      return spawn(config.command, config.args, {
        env: { ...process.env, ...config.env },
        stdio: ["pipe", "pipe", "pipe"],
      });
    };
    try {
      const child = relay(token);
      const lines: string[] = [];
      let buffer = "";
      child.stdout.setEncoding("utf8");
      const gotTwo = new Promise<void>((resolve) => {
        child.stdout.on("data", (chunk: string) => {
          buffer += chunk;
          const parts = buffer.split("\n");
          buffer = parts.pop() ?? "";
          lines.push(...parts.filter(Boolean));
          if (lines.length >= 2) resolve();
        });
      });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })}\n`,
      );
      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "ecom_list_shops", arguments: {} },
        })}\n`,
      );
      await gotTwo;
      expect(JSON.parse(lines[0] ?? "")).toMatchObject({
        id: 1,
        result: { serverInfo: { name: "ecompilot" } },
      });
      const listed = JSON.parse(lines[1] ?? "") as { result: { content: Array<{ text: string }> } };
      expect(listed.result.content[0]?.text).toContain("甲店");
      child.stdin.end();
      await new Promise((resolve) => child.on("exit", resolve));

      const wrong = relay("0".repeat(48));
      wrong.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" })}\n`);
      let output = "";
      wrong.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
      await new Promise((resolve) => wrong.on("exit", resolve));
      expect(output).toBe("");
    } finally {
      endpoint.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20000);

  it("同一个数据目录总是同一个管道名", () => {
    expect(pipePathFor("C:\\Data\\EcomPilot", "win32")).toBe(
      pipePathFor("c:\\data\\ecompilot", "win32"),
    );
    expect(pipePathFor("C:\\Data\\EcomPilot", "win32")).toMatch(
      /^\\\\\.\\pipe\\ecompilot-mcp-[0-9a-f]{16}$/,
    );
    expect(pipePathFor("/a", "linux")).not.toBe(pipePathFor("/b", "linux"));
  });
});

describe("MCP 配置登记", () => {
  const input = (homeDir: string) => ({
    homeDir,
    execPath: "C:\\EcomPilot\\EcomPilot.exe",
    pipePath: "\\\\.\\pipe\\ecompilot-mcp-0123456789abcdef",
    token: "a".repeat(48),
  });

  it("新建配置；再次登记不改；保留用户的其他 MCP 和关闭开关", () => {
    const home = mkdtempSync(join(tmpdir(), "ecom-home-"));
    try {
      expect(registerEcomMcpServer(input(home))).toBe("written");
      const file = cliConfigPath(home);
      const first = JSON.parse(readFileSync(file, "utf8"));
      expect(first.mcp.servers.ecompilot).toMatchObject({
        type: "stdio",
        command: "C:\\EcomPilot\\EcomPilot.exe",
        enabled: true,
        env: { ELECTRON_RUN_AS_NODE: "1" },
      });
      expect(registerEcomMcpServer(input(home))).toBe("unchanged");

      first.model = "keep-me";
      first.mcp.servers.mine = { type: "stdio", command: "node", args: ["x.js"] };
      first.mcp.servers.ecompilot.enabled = false;
      writeFileSync(file, JSON.stringify(first));
      expect(registerEcomMcpServer({ ...input(home), token: "b".repeat(48) })).toBe("written");
      const second = JSON.parse(readFileSync(file, "utf8"));
      expect(second.model).toBe("keep-me");
      expect(second.mcp.servers.mine).toEqual({ type: "stdio", command: "node", args: ["x.js"] });
      expect(second.mcp.servers.ecompilot.enabled).toBe(false);
      expect(second.mcp.servers.ecompilot.env.ECOMPILOT_MCP_TOKEN).toBe("b".repeat(48));
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("配置文件不是合法 JSON 时不动它；没有主目录跳过", () => {
    const home = mkdtempSync(join(tmpdir(), "ecom-home-"));
    try {
      registerEcomMcpServer(input(home));
      writeFileSync(cliConfigPath(home), "{ broken");
      expect(registerEcomMcpServer(input(home))).toBe("skipped_invalid_json");
      expect(readFileSync(cliConfigPath(home), "utf8")).toBe("{ broken");
      expect(registerEcomMcpServer({ ...input(home), homeDir: undefined })).toBe("skipped_no_home");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe("接入点", () => {
  it("店铺模块启动时开电商工具，退出时关闭；新增两条用工具的建议问题", () => {
    const register = read("packages/desktop/src/main/ecom-shops/register.ts");
    expect(register).toMatch(/startEcomAiTools\(/);
    expect(register).toMatch(/aiTools\?\.close\(\)/);
    const prompts = JSON.parse(read("branding/suggested-prompts.json")) as {
      items: Array<{ id: string; prompt: { cn: string } }>;
    };
    const ids = prompts.items.map((p) => p.id);
    expect(ids.slice(0, 2)).toEqual(["ecom-shop-weekly", "ecom-order-summary"]);
    for (const item of prompts.items.slice(0, 2)) expect(item.prompt.cn).toContain("电商工具");
  });
});
