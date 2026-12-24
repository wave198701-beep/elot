// 模型中心（1.0-F）：客户自己选模型服务、填一次 API Key，对话和数字员工共用。
// 这里只放服务商清单、设置格式和「会员套餐不能跑自动任务」的判断；Key 本身永远不进这些结构。
import { z } from "zod";
import { isAllowedClaudeApiBaseUrl, modelNameSchema } from "./claudeApi.js";

export const MODEL_CENTER_PROVIDERS = ["ark", "bailian", "glm", "custom"] as const;
export type ModelCenterProvider = (typeof MODEL_CENTER_PROVIDERS)[number];

/** 数字员工实际用到的模型来源。 */
export type EmployeeModelName = ModelCenterProvider | "claude";

/** 数字员工用哪家：auto = 按顺序自动选；指定了就只用那一家。 */
export const EMPLOYEE_MODEL_CHOICES = ["auto", ...MODEL_CENTER_PROVIDERS, "claude"] as const;
export type EmployeeModelChoice = (typeof EMPLOYEE_MODEL_CHOICES)[number];

export interface ModelCenterPreset {
  label: string;
  /** 按量计费的接口地址；custom 由用户填。 */
  baseUrl: string;
  /** 兼容 OpenAI 的对话接口路径。 */
  chatPath: string;
  /** 写回复、写诊断用的模型，和分类这类小活用的模型。 */
  model: string;
  quickModel: string;
  models: readonly string[];
  keyUrl: string | null;
  /** 主对话的供应商模板（config/provider 里的 templateId）；custom 没有模板。 */
  chatTemplateId: string | null;
}

export const MODEL_CENTER_PRESETS: Record<ModelCenterProvider, ModelCenterPreset> = {
  ark: {
    label: "豆包（火山方舟）",
    baseUrl: "https://ark.cn-beijing.volces.com",
    chatPath: "/api/v3/chat/completions",
    model: "doubao-seed-2-1-pro-260915",
    quickModel: "doubao-seed-2-1-lite-260915",
    models: ["doubao-seed-2-1-pro-260915", "doubao-seed-2-1-lite-260915"],
    keyUrl: "https://console.volcengine.com/ark/",
    chatTemplateId: "volcengine-ark",
  },
  bailian: {
    label: "千问（阿里云百炼）",
    baseUrl: "https://dashscope.aliyuncs.com",
    chatPath: "/compatible-mode/v1/chat/completions",
    model: "qwen3.8-max",
    quickModel: "qwen3.8-flash",
    models: ["qwen3.8-max", "qwen3.8-flash", "qwen3.7-plus"],
    keyUrl: "https://bailian.console.aliyun.com/",
    chatTemplateId: "qwen-alibaba-model-studio-cn",
  },
  glm: {
    label: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn",
    chatPath: "/api/paas/v4/chat/completions",
    model: "glm-5.3",
    quickModel: "glm-5.3-flash",
    models: ["glm-5.3", "glm-5.3-flash", "glm-5.4"],
    keyUrl: "https://bigmodel.cn/usercenter/proj-mgmt/apikeys",
    chatTemplateId: "bigmodel-standard-api",
  },
  custom: {
    label: "其他模型（自定义地址）",
    baseUrl: "",
    chatPath: "/chat/completions",
    model: "",
    quickModel: "",
    models: [],
    keyUrl: null,
    chatTemplateId: null,
  },
};

/**
 * 会员套餐（Coding Plan、Agent Plan、Token Plan）的专用接口地址。
 * 三家都规定套餐只能在 AI 工具里由人交互使用，不能给自动任务当接口调用，所以数字员工一律不连。
 */
const PLAN_ENDPOINTS: ReadonlyArray<(url: URL) => boolean> = [
  (u) => /^(coding|token-plan)[.-]/.test(u.hostname) && u.hostname.endsWith(".aliyuncs.com"),
  (u) => u.hostname.endsWith(".volces.com") && /^\/api\/(coding|plan)(\/|$)/.test(u.pathname),
  (u) =>
    (u.hostname === "open.bigmodel.cn" || u.hostname === "api.z.ai") &&
    /^\/api\/(coding|anthropic)(\/|$)/.test(u.pathname),
  (u) => /^api\.kimi\.(com|ai)$/.test(u.hostname) && u.pathname.startsWith("/coding"),
];

export function isPlanBaseUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return PLAN_ENDPOINTS.some((match) => match(url));
}

/** 阿里云百炼套餐的专属 Key 以 sk-sp- 开头。 */
export function isPlanKey(key: string): boolean {
  return key.trim().startsWith("sk-sp-");
}

export const modelCenterSettingsSchema = z.object({
  model: modelNameSchema,
  quickModel: modelNameSchema,
  /** 只有 custom 用；写到 /v1 为止。 */
  baseUrl: z
    .string()
    .trim()
    .max(300)
    .refine((value) => value === "" || isAllowedClaudeApiBaseUrl(value), {
      message: "地址要以 https:// 开头（本机地址可以用 http://），不能带账号密码或参数",
    })
    .refine((value) => !isPlanBaseUrl(value), {
      message: "这是会员套餐的地址，不能给数字员工用。请填按量计费的接口地址",
    })
    .default(""),
});
export type ModelCenterSettings = z.infer<typeof modelCenterSettingsSchema>;

export interface ModelCenterProviderView {
  provider: ModelCenterProvider;
  label: string;
  baseUrl: string;
  model: string;
  quickModel: string;
  models: readonly string[];
  keyUrl: string | null;
  chatTemplateId: string | null;
  hasKey: boolean;
  /** Key 末 4 位。 */
  keyHint: string | null;
  /** 这把 Key 也用来出图、出视频。 */
  alsoVisual: boolean;
  /** 模型中心在主对话里建的供应商；没建过为 null。 */
  chatProviderId: string | null;
}

export interface ModelCenterView {
  employees: EmployeeModelChoice;
  encryptionAvailable: boolean;
  providers: ModelCenterProviderView[];
}

/** 测试连接的结果：两个模型各发一句话。 */
export interface ModelCenterTestResult {
  ok: boolean;
  items: Array<{ model: string; ok: boolean; message: string }>;
}
