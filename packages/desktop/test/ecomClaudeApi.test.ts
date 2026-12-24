// EcomPilot M4-11：Claude Code 对话可以用会员订阅，也可以用 API Key（Key 加密保存、经环境变量交给 claude）。
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  type ChatProcess,
  type ClaudeApiCredentials,
  claudeApiSettingsPath,
  claudeArgs,
  claudeChatEnv,
  cliConfigPath,
  createClaudeApiSettings,
  createExternalChat,
  registerEcomMcpServer,
} from "../src/main/ecom-ai/index.js";

const repo = join(__dirname, "..", "..", "..");
const read = (p: string) => readFileSync(join(repo, p), "utf8");
const KEY = "sk-test-fake-0000000000000000abcd";

// 假的系统加密：倒过来再加前缀，保证文件里看不到明文。
const box = {
  available: () => true,
  encrypt: (plain: string) => `sealed:${[...plain].reverse().join("")}`,
  decrypt: (sealed: string) => [...sealed.replace(/^sealed:/, "")].reverse().join(""),
};

function withDir<T>(work: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "ecom-claude-api-"));
  try {
    return work(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("API Key 设置", () => {
  it("默认官方、没有 Key；保存 Key 后界面只看到末 4 位，文件里没有明文", () => {
    withDir((dir) => {
      const store = createClaudeApiSettings({ dataDir: () => dir, box });
      const first = store.view();
      expect(first.active).toBe("anthropic");
      expect(first.providers.every((p) => !p.hasKey)).toBe(true);
      expect(() => store.resolveActive()).toThrow("还没有填写Anthropic 官方的 API Key");

      const saved = store.setKey("anthropic", ` ${KEY} `);
      const anthropic = saved.providers.find((p) => p.provider === "anthropic");
      expect(anthropic).toMatchObject({ hasKey: true, keyHint: "abcd" });
      expect(JSON.stringify(saved)).not.toContain(KEY);
      expect(readFileSync(claudeApiSettingsPath(dir), "utf8")).not.toContain(KEY);
      expect(store.resolveActive()).toMatchObject({
        provider: "anthropic",
        baseUrl: "https://api.anthropic.com",
        model: "claude-sonnet-5-5",
        key: KEY,
        auth: "api-key",
      });

      store.clearKey("anthropic");
      expect(store.view().providers.find((p) => p.provider === "anthropic")?.hasKey).toBe(false);
    });
  });

  it("换服务商：保存后成为对话用的那家；预设地址改不了；自定义地址只收 https 或本机", () => {
    withDir((dir) => {
      const store = createClaudeApiSettings({ dataDir: () => dir, box });
      store.save("bailian", { model: "qwen3.8-max", baseUrl: "https://evil.example" });
      store.setKey("bailian", KEY);
      const view = store.view();
      expect(view.active).toBe("bailian");
      expect(view.providers.find((p) => p.provider === "bailian")?.baseUrl).toBe(
        "https://dashscope.aliyuncs.com/apps/anthropic",
      );
      expect(store.resolveActive()).toMatchObject({ model: "qwen3.8-max", auth: "bearer" });

      expect(() => store.save("custom", { model: "m", baseUrl: "http://gateway.example" })).toThrow(
        "https://",
      );
      expect(() =>
        store.save("custom", { model: "m", baseUrl: "https://u:p@gateway.example" }),
      ).toThrow();
      expect(() => store.save("custom", { model: "bad model", baseUrl: "" })).toThrow("模型名");
      store.save("custom", { model: "my-model", baseUrl: "http://127.0.0.1:18765" });
      expect(() => store.resolveActive()).toThrow("还没有填写");
      store.setKey("custom", KEY);
      expect(store.resolveActive()).toMatchObject({
        provider: "custom",
        baseUrl: "http://127.0.0.1:18765",
        model: "my-model",
      });
      expect(() => store.setKey("custom", "short")).toThrow("格式不对");
      expect(() => store.setKey("nope", KEY)).toThrow("不支持的服务商");
    });
  });

  it("系统不能加密时不保存 Key；保存的 Key 解不开时提示重填", () => {
    withDir((dir) => {
      const noBox = { ...box, available: () => false };
      const store = createClaudeApiSettings({ dataDir: () => dir, box: noBox });
      expect(store.view().encryptionAvailable).toBe(false);
      expect(() => store.setKey("anthropic", KEY)).toThrow("不支持加密保存");

      const ok = createClaudeApiSettings({ dataDir: () => dir, box });
      ok.setKey("anthropic", KEY);
      const broken = createClaudeApiSettings({
        dataDir: () => dir,
        box: {
          ...box,
          decrypt: () => {
            throw new Error("bad");
          },
        },
      });
      expect(() => broken.resolveActive()).toThrow("读不出来了");
    });
  });
});

describe("启动 Claude Code 的环境变量和参数", () => {
  const base = {
    PATH: "C:\\bin",
    anthropic_api_key: "from-elsewhere",
    ANTHROPIC_BASE_URL: "https://other.example",
    CLAUDE_CODE_USE_BEDROCK: "1",
  };
  const api: ClaudeApiCredentials = {
    provider: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/anthropic",
    model: "deepseek-v4-pro",
    key: KEY,
    auth: "bearer",
  };

  it("会员订阅：清掉电脑里别的 Key 和地址，保证真的用订阅", () => {
    expect(claudeChatEnv(base, null)).toEqual({ PATH: "C:\\bin" });
  });

  it("API Key：第三方按 Bearer 令牌传，所有模型都指向选的那个；官方用 x-api-key", () => {
    const env = claudeChatEnv(base, api);
    expect(env).toMatchObject({
      PATH: "C:\\bin",
      ANTHROPIC_AUTH_TOKEN: KEY,
      ANTHROPIC_BASE_URL: "https://api.deepseek.com/anthropic",
      ANTHROPIC_MODEL: "deepseek-v4-pro",
      ANTHROPIC_DEFAULT_HAIKU_MODEL: "deepseek-v4-pro",
      ANTHROPIC_SMALL_FAST_MODEL: "deepseek-v4-pro",
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    });
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.anthropic_api_key).toBeUndefined();
    expect(env.CLAUDE_CODE_USE_BEDROCK).toBeUndefined();

    const official = claudeChatEnv(base, {
      ...api,
      provider: "anthropic",
      baseUrl: "https://api.anthropic.com",
      auth: "api-key",
    });
    expect(official.ANTHROPIC_API_KEY).toBe(KEY);
    expect(official.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
    expect(official.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC).toBeUndefined();
  });

  it("参数里只多一个 --model，Key 不进命令行", () => {
    const args = claudeArgs("C:\\data\\mcp.json", "deepseek-v4-pro");
    expect(args.slice(0, 2)).toEqual(["--model", "deepseek-v4-pro"]);
    expect(args.join(" ")).not.toContain(KEY);
    expect(claudeArgs("C:\\data\\mcp.json")).not.toContain("--model");
  });
});

class FakeProcess extends EventEmitter implements ChatProcess {
  stdin = new PassThrough();
  stdout = new PassThrough();
  stderr = new PassThrough();
  kill() {
    this.emit("exit", 0);
  }
}

describe("对话选用订阅还是 API Key", () => {
  function setup(resolve: () => ClaudeApiCredentials) {
    const dataDir = mkdtempSync(join(tmpdir(), "ecom-chat-api-"));
    const spawned: Array<{ args: readonly string[]; api: ClaudeApiCredentials | null }> = [];
    const located: string[] = [];
    const chat = createExternalChat({
      locate: async (agent) => {
        located.push(agent);
        return agent === "claude" ? "C:\\npm\\claude.cmd" : "C:\\npm\\codex.cmd";
      },
      mcpConfig: () => ({ command: "x", args: [], env: {} }),
      dataDir,
      spawn: (_command, args, _cwd, apiInput) => {
        spawned.push({ args, api: apiInput });
        return new FakeProcess();
      },
      emit: () => undefined,
      claudeApi: resolve,
    });
    return { chat, spawned, located };
  }
  const creds: ClaudeApiCredentials = {
    provider: "kimi",
    label: "Kimi（月之暗面）",
    baseUrl: "https://api.moonshot.cn/anthropic",
    model: "kimi-k3.1-pro",
    key: KEY,
    auth: "bearer",
  };

  it("默认用订阅；选 API Key 时把接入信息交给启动程序，标题写明用的是哪种", async () => {
    const { chat, spawned } = setup(() => creds);
    const sub = await chat.start("claude");
    expect(sub.via).toBe("会员订阅");
    expect(spawned[0]?.api).toBeNull();
    const viaApi = await chat.start("claude", "api");
    expect(viaApi).toMatchObject({ model: "kimi-k3.1-pro", via: "API Key · Kimi（月之暗面）" });
    expect(spawned[1]?.api).toEqual(creds);
    expect(spawned[1]?.args).toContain("--model");
    chat.closeAll();
  });

  it("Key 没设置好：不去启动程序，直接说原因；Codex 不能用 API Key", async () => {
    const { chat, spawned, located } = setup(() => {
      throw new Error("还没有填写 Kimi 的 API Key");
    });
    await expect(chat.start("claude", "api")).rejects.toThrow("还没有填写");
    await expect(chat.start("codex", "api")).rejects.toThrow("只能给 Claude Code 用");
    expect(spawned).toHaveLength(0);
    expect(located).toHaveLength(0);
  });
});

describe("主对话里只读电商工具免确认", () => {
  const input = (homeDir: string, tools?: string[]) => ({
    homeDir,
    execPath: "C:\\EcomPilot\\EcomPilot.exe",
    pipePath: "\\\\.\\pipe\\ecompilot-mcp-0123456789abcdef",
    token: "a".repeat(48),
    ...(tools ? { autoApproveTools: tools } : {}),
  });

  it("写进免确认清单；保留用户自己的项；工具变了会更新；不传就不动", () => {
    withDir((home) => {
      const file = cliConfigPath(home);
      expect(
        registerEcomMcpServer(
          input(home, ["mcp__ecompilot__ecom_metrics", "mcp__ecompilot__ecom_list_shops"]),
        ),
      ).toBe("written");
      const first = JSON.parse(readFileSync(file, "utf8"));
      expect(first.permission.allowedTools).toEqual([
        "mcp__ecompilot__ecom_list_shops",
        "mcp__ecompilot__ecom_metrics",
      ]);
      expect(
        registerEcomMcpServer(
          input(home, ["mcp__ecompilot__ecom_list_shops", "mcp__ecompilot__ecom_metrics"]),
        ),
      ).toBe("unchanged");

      first.permission.allowedTools.push("Read");
      first.permission.mode = "build";
      writeFileSync(file, JSON.stringify(first));
      expect(registerEcomMcpServer(input(home, ["mcp__ecompilot__ecom_list_shops", "Bash"]))).toBe(
        "written",
      );
      const second = JSON.parse(readFileSync(file, "utf8"));
      expect(second.permission).toEqual({
        mode: "build",
        allowedTools: ["Read", "mcp__ecompilot__ecom_list_shops"],
      });
      expect(registerEcomMcpServer(input(home))).toBe("unchanged");
    });
  });

  it("采集和关注竞品不算只读：要确认，MCP 上也不标只读", () => {
    const wiring = read("packages/desktop/src/main/ecom-shops/aiWiring.ts");
    expect(wiring).toMatch(
      /autoApproveTools: ecomTools\(ports\)\s*\.filter\(\(tool\) => isEcomReadOnlyTool/,
    );
    const dispatcher = read("packages/desktop/src/main/ecom-ai/mcpDispatcher.ts");
    expect(dispatcher).toContain("readOnlyHint: isEcomReadOnlyTool(tool.name)");
  });
});
