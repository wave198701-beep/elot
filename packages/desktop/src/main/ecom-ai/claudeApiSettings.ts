// M4-11：Claude 的 API Key 接入设置。每家服务商各存模型、地址和加密后的 Key（系统加密，界面只看得到末 4 位）。
// 文件在 EcomPilot 自己的数据目录（ecom/claude-api.json），Key 明文只在主进程启动 Claude Code 时用一下。
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  CLAUDE_API_PRESETS,
  CLAUDE_API_PROVIDERS,
  type ClaudeApiProvider,
  type ClaudeApiSettings,
  type ClaudeApiView,
  claudeApiReadiness,
  claudeApiSettingsSchema,
} from "@ecom/core";
import { ExternalAgentError } from "./externalAgents.js";

export interface ClaudeApiSecretBox {
  available(): boolean;
  encrypt(plain: string): string;
  decrypt(sealed: string): string;
}

/** 启动 Claude Code 用的接入信息（含 Key 明文，只在主进程内传）。 */
export interface ClaudeApiCredentials {
  provider: ClaudeApiProvider;
  label: string;
  baseUrl: string;
  model: string;
  key: string;
  auth: "api-key" | "bearer";
}

interface StoredProvider {
  settings?: unknown;
  keySealed?: string;
  keyHint?: string;
}

interface Stored {
  active?: unknown;
  providers?: Partial<Record<ClaudeApiProvider, StoredProvider>>;
}

export function claudeApiSettingsPath(dataDir: string): string {
  return join(dataDir, "ecom", "claude-api.json");
}

function isProvider(value: unknown): value is ClaudeApiProvider {
  return CLAUDE_API_PROVIDERS.includes(value as ClaudeApiProvider);
}

function defaults(provider: ClaudeApiProvider): ClaudeApiSettings {
  return { model: CLAUDE_API_PRESETS[provider].models[0] ?? "", baseUrl: "" };
}

export function createClaudeApiSettings(options: {
  dataDir: () => string;
  box: ClaudeApiSecretBox;
}) {
  const file = () => claudeApiSettingsPath(options.dataDir());

  function read(): Stored {
    try {
      const parsed: unknown = JSON.parse(readFileSync(file(), "utf8"));
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Stored)
        : {};
    } catch {
      return {};
    }
  }

  function write(stored: Stored): void {
    const target = file();
    mkdirSync(dirname(target), { recursive: true });
    const temp = `${target}.tmp`;
    writeFileSync(temp, `${JSON.stringify(stored, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    renameSync(temp, target);
  }

  function settingsOf(stored: Stored, provider: ClaudeApiProvider): ClaudeApiSettings {
    const parsed = claudeApiSettingsSchema.safeParse(stored.providers?.[provider]?.settings);
    return parsed.success ? parsed.data : defaults(provider);
  }

  function activeOf(stored: Stored): ClaudeApiProvider {
    return isProvider(stored.active) ? stored.active : "anthropic";
  }

  function parseProvider(value: unknown): ClaudeApiProvider {
    if (!isProvider(value)) throw new ExternalAgentError("不支持的服务商");
    return value;
  }

  function view(): ClaudeApiView {
    const stored = read();
    return {
      active: activeOf(stored),
      encryptionAvailable: options.box.available(),
      providers: CLAUDE_API_PROVIDERS.map((provider) => {
        const preset = CLAUDE_API_PRESETS[provider];
        const settings = settingsOf(stored, provider);
        const saved = stored.providers?.[provider];
        return {
          provider,
          label: preset.label,
          models: preset.models,
          keyUrl: preset.keyUrl,
          baseUrl: preset.baseUrl ?? settings.baseUrl,
          model: settings.model,
          hasKey: Boolean(saved?.keySealed),
          keyHint: saved?.keyHint ?? null,
        };
      }),
    };
  }

  function update(provider: ClaudeApiProvider, change: (entry: StoredProvider) => StoredProvider) {
    const stored = read();
    const providers = { ...stored.providers };
    providers[provider] = change({ ...providers[provider] });
    write({ ...stored, active: provider, providers });
  }

  return {
    view,
    save(providerInput: unknown, patch: unknown): ClaudeApiView {
      const provider = parseProvider(providerInput);
      const current = settingsOf(read(), provider);
      const next = { ...current, ...(patch && typeof patch === "object" ? patch : {}) };
      // 预设服务商的地址固定，不让改。
      if (CLAUDE_API_PRESETS[provider].baseUrl !== null) next.baseUrl = "";
      const parsed = claudeApiSettingsSchema.safeParse(next);
      if (!parsed.success) {
        throw new ExternalAgentError(parsed.error.issues[0]?.message ?? "设置不对");
      }
      update(provider, (entry) => ({ ...entry, settings: parsed.data }));
      return view();
    },
    setKey(providerInput: unknown, keyInput: unknown): ClaudeApiView {
      const provider = parseProvider(providerInput);
      const key = typeof keyInput === "string" ? keyInput.trim() : "";
      if (key.length < 8 || key.length > 400 || !/^[\x21-\x7e]+$/.test(key)) {
        throw new ExternalAgentError("API Key 格式不对，请从控制台完整复制");
      }
      if (!options.box.available()) {
        throw new ExternalAgentError("这台电脑不支持加密保存，不能保存 API Key");
      }
      const settings = settingsOf(read(), provider);
      update(provider, (entry) => ({
        ...entry,
        settings,
        keySealed: options.box.encrypt(key),
        keyHint: key.slice(-4),
      }));
      return view();
    },
    clearKey(providerInput: unknown): ClaudeApiView {
      const provider = parseProvider(providerInput);
      const settings = settingsOf(read(), provider);
      update(provider, () => ({ settings }));
      return view();
    },
    /** 只给主进程启动 Claude Code 用：当前选中那家的地址、模型和 Key。 */
    resolveActive(): ClaudeApiCredentials {
      const current = view();
      const readiness = claudeApiReadiness(current);
      if (!readiness.ready) throw new ExternalAgentError(readiness.reason ?? "API Key 还没设置好");
      const provider = current.active;
      const sealed = read().providers?.[provider]?.keySealed;
      if (!sealed) throw new ExternalAgentError("还没有填写 API Key");
      let key: string;
      try {
        key = options.box.decrypt(sealed);
      } catch {
        throw new ExternalAgentError("保存的 API Key 读不出来了，请重新填写");
      }
      const shown = current.providers.find((p) => p.provider === provider);
      return {
        provider,
        label: CLAUDE_API_PRESETS[provider].label,
        baseUrl: shown?.baseUrl ?? "",
        model: shown?.model ?? "",
        key,
        auth: CLAUDE_API_PRESETS[provider].auth,
      };
    },
  };
}

export type ClaudeApiSettingsStore = ReturnType<typeof createClaudeApiSettings>;

/** Claude Code 读的这些环境变量会改变它连哪里、用谁的账号；对话前一律清掉，再按需要设置。 */
const CLAUDE_ROUTING_ENV = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "ANTHROPIC_MODEL",
  "ANTHROPIC_SMALL_FAST_MODEL",
  "ANTHROPIC_DEFAULT_OPUS_MODEL",
  "ANTHROPIC_DEFAULT_SONNET_MODEL",
  "ANTHROPIC_DEFAULT_HAIKU_MODEL",
  "ANTHROPIC_CUSTOM_HEADERS",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
  "CLAUDE_CODE_SUBAGENT_MODEL",
];

/**
 * 外部对话的环境变量：
 * - 会员订阅（api 为 null）：清掉上面这些，保证真的用本机登录的订阅，不会被电脑里别的 Key 顶替；
 * - API Key：按服务商设置地址、Key 和模型（所有内部用到的模型都指向这一个）。
 */
export function claudeChatEnv(
  base: Record<string, string | undefined>,
  api: ClaudeApiCredentials | null,
): Record<string, string | undefined> {
  const blocked = new Set(CLAUDE_ROUTING_ENV);
  const env: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(base)) {
    if (!blocked.has(name.toUpperCase())) env[name] = value;
  }
  if (!api) return env;
  if (api.auth === "api-key") env.ANTHROPIC_API_KEY = api.key;
  else env.ANTHROPIC_AUTH_TOKEN = api.key;
  env.ANTHROPIC_BASE_URL = api.baseUrl;
  env.ANTHROPIC_MODEL = api.model;
  env.ANTHROPIC_SMALL_FAST_MODEL = api.model;
  env.ANTHROPIC_DEFAULT_OPUS_MODEL = api.model;
  env.ANTHROPIC_DEFAULT_SONNET_MODEL = api.model;
  env.ANTHROPIC_DEFAULT_HAIKU_MODEL = api.model;
  // 第三方服务商：不发遥测、错误上报这类额外请求。
  if (api.provider !== "anthropic") env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = "1";
  return env;
}
