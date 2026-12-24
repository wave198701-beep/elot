// M4-11：「Claude / Codex」对话里的 Claude Code 除了用会员订阅，也可以用 API Key。
// 支持 Anthropic 官方和兼容 Claude 接口（Anthropic Messages）的服务商；Key 由用户在界面里填，主进程加密保存。
// 这里只放服务商清单、设置格式和界面看到的样子；Key 本身永远不进这些结构。
import { z } from "zod";

export const CLAUDE_API_PROVIDERS = [
  "anthropic",
  "bailian",
  "deepseek",
  "kimi",
  "minimax",
  "ark",
  "glm",
  "openrouter",
  "custom",
] as const;
export type ClaudeApiProvider = (typeof CLAUDE_API_PROVIDERS)[number];

export interface ClaudeApiPreset {
  label: string;
  /** Claude Code 用的接口地址（不带 /v1）；custom 由用户填。 */
  baseUrl: string | null;
  /** 建议的模型（也可以手填别的）。 */
  models: readonly string[];
  /** 去哪里拿 Key。 */
  keyUrl: string | null;
  /** 官方用 x-api-key；其他服务商按 Bearer 令牌传。 */
  auth: "api-key" | "bearer";
}

export const CLAUDE_API_PRESETS: Record<ClaudeApiProvider, ClaudeApiPreset> = {
  anthropic: {
    label: "Anthropic 官方",
    baseUrl: "https://api.anthropic.com",
    models: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-2", "claude-haiku-5-5"],
    keyUrl: "https://console.anthropic.com/settings/keys",
    auth: "api-key",
  },
  bailian: {
    label: "阿里云百炼",
    baseUrl: "https://dashscope.aliyuncs.com/apps/anthropic",
    models: ["qwen3.8-max", "qwen3.8-flash", "qwen3.7-plus"],
    keyUrl: "https://bailian.console.aliyun.com/",
    auth: "bearer",
  },
  deepseek: {
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/anthropic",
    models: ["deepseek-v4-pro", "deepseek-flash"],
    keyUrl: "https://platform.deepseek.com/api_keys",
    auth: "bearer",
  },
  kimi: {
    label: "Kimi（月之暗面）",
    baseUrl: "https://api.moonshot.cn/anthropic",
    models: ["kimi-k3.1-pro", "kimi-k3"],
    keyUrl: "https://platform.kimi.com/console/api-keys",
    auth: "bearer",
  },
  minimax: {
    label: "MiniMax",
    baseUrl: "https://api.minimaxi.com/anthropic",
    models: ["MiniMax-M4", "MiniMax-M3.1-Flash"],
    keyUrl: "https://platform.minimaxi.com/",
    auth: "bearer",
  },
  ark: {
    label: "火山方舟",
    baseUrl: "https://ark.cn-beijing.volces.com/api/compatible",
    models: ["doubao-seed-2-1-pro-260915", "doubao-seed-2-1-lite-260915"],
    keyUrl: "https://console.volcengine.com/ark/",
    auth: "bearer",
  },
  glm: {
    // 智谱的会员套餐只能用在官方名单里的工具（含 Claude Code），所以 GLM 会员走这里，不进模型中心的 Key。
    label: "智谱 GLM（会员套餐）",
    baseUrl: "https://open.bigmodel.cn/api/anthropic",
    models: ["glm-5.3", "glm-5.4", "glm-5.3-flash"],
    keyUrl: "https://bigmodel.cn/coding-plan/personal/overview",
    auth: "bearer",
  },
  openrouter: {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api",
    models: ["anthropic/claude-fable-5.1", "deepseek/deepseek-v4-pro", "moonshotai/kimi-k3.1-pro"],
    keyUrl: "https://openrouter.ai/keys",
    auth: "bearer",
  },
  custom: {
    label: "其他兼容 Claude 接口的服务",
    baseUrl: null,
    models: [],
    keyUrl: null,
    auth: "bearer",
  },
};

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** 自定义地址：https；本机地址可以用 http（只用于自己搭的转发或测试）。不允许带账号密码、参数。 */
export function isAllowedClaudeApiBaseUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password || url.search || url.hash) return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && LOOPBACK.has(url.hostname);
}

export const modelNameSchema = z
  .string()
  .trim()
  .min(1, "请填写模型名")
  .max(120, "模型名太长")
  .regex(/^[\w.\-/:@]+$/, "模型名只能有字母、数字和 . - _ / : @");

export const claudeApiSettingsSchema = z.object({
  model: modelNameSchema,
  /** 只有 custom 用。 */
  baseUrl: z
    .string()
    .trim()
    .max(300)
    .refine((value) => value === "" || isAllowedClaudeApiBaseUrl(value), {
      message: "地址要以 https:// 开头（本机地址可以用 http://），不能带账号密码或参数",
    })
    .default(""),
});
export type ClaudeApiSettings = z.infer<typeof claudeApiSettingsSchema>;

export interface ClaudeApiProviderView {
  provider: ClaudeApiProvider;
  label: string;
  models: readonly string[];
  keyUrl: string | null;
  /** 实际用的地址（custom 是用户填的，可能为空）。 */
  baseUrl: string;
  model: string;
  hasKey: boolean;
  /** Key 末 4 位，方便认出是哪一个。 */
  keyHint: string | null;
}

export interface ClaudeApiView {
  /** 「用 API Key 对话」时用哪一家。 */
  active: ClaudeApiProvider;
  providers: ClaudeApiProviderView[];
  /** 系统能不能加密保存 Key。 */
  encryptionAvailable: boolean;
}

/** 选好的这家能不能直接开对话；不能时给出原因。 */
export function claudeApiReadiness(view: ClaudeApiView): { ready: boolean; reason: string | null } {
  const current = view.providers.find((p) => p.provider === view.active);
  if (!current) return { ready: false, reason: "请先选择服务商" };
  if (!current.hasKey) return { ready: false, reason: `还没有填写${current.label}的 API Key` };
  if (!current.baseUrl) return { ready: false, reason: "请先填写接口地址" };
  if (!current.model) return { ready: false, reason: "请先填写模型名" };
  return { ready: true, reason: null };
}

/** 外部 AI 对话的用法：会员订阅（本机已登录的官方程序）或 API Key（只有 Claude Code）。 */
export type ExternalChatMode = "subscription" | "api";
