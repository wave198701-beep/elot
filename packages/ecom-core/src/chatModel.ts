// M4-16：「Claude / Codex」对话按任务自动挑模型，也可以手动指定。
// 只分三档：快速（简单查数、问候）、均衡（写文案、回复、一般问题）、深度（分析原因、出方案、写报告）。
// 规则是关键词 + 长度，不调模型；挑中的档位和原因会显示在这条消息下面，用户不满意可以手动改。
import { CLAUDE_API_PRESETS, type ClaudeApiProvider } from "./claudeApi.js";

export const CHAT_TIERS = ["quick", "balanced", "deep"] as const;
export type ChatTier = (typeof CHAT_TIERS)[number];

/** auto = 按任务自动挑；其他 = 用户手动指定的档位。 */
export const CHAT_MODEL_CHOICES = ["auto", ...CHAT_TIERS] as const;
export type ChatModelChoice = (typeof CHAT_MODEL_CHOICES)[number];

export const CHAT_TIER_LABELS: Record<ChatTier, string> = {
  quick: "快速",
  balanced: "均衡",
  deep: "深度",
};

/** 会员订阅的 Claude Code：用官方的模型简称，官方升级模型时自动跟上。 */
export const CLAUDE_TIER_MODELS: Record<ChatTier, string> = {
  quick: "haiku",
  balanced: "sonnet",
  deep: "opus",
};

/** Codex：模型不变，只调思考深度。 */
export const CODEX_TIER_EFFORT: Record<ChatTier, "low" | "medium" | "high"> = {
  quick: "low",
  balanced: "medium",
  deep: "high",
};

const DEEP_WORDS =
  /分析|诊断|为什么|为啥|原因|对比|比较|复盘|策略|规划|计划|方案|报告|周报|月报|预测|异常|下滑|下降|暴跌|上涨|涨了|跌了|优化|建议|竞品|竞争|定价|利润|毛利|ROI|投产/i;
const WRITING_WORDS = /写|文案|标题|卖点|详情|回复|话术|翻译|改写|润色|总结|摘要|描述|介绍/;
const QUICK_WORDS =
  /^(你好|您好|hi|hello|谢谢|好的|ok|在吗)|多少|几个|几单|是什么|有哪些|列出|列一下|查一下|看看|看一下|今天|昨天/i;

export interface ChatTaskPick {
  tier: ChatTier;
  /** 给用户看的原因（自动挑时）。 */
  reason: string;
}

/** 按这条消息的内容挑档位。 */
export function classifyChatTask(text: string): ChatTaskPick {
  const content = text.trim();
  const length = [...content].length;
  if (DEEP_WORDS.test(content)) return { tier: "deep", reason: "要分析原因或出方案" };
  if (length > 300) return { tier: "deep", reason: "内容较长" };
  if (WRITING_WORDS.test(content)) return { tier: "balanced", reason: "写文案或回复" };
  if (length <= 40 && QUICK_WORDS.test(content)) return { tier: "quick", reason: "简单查数或问候" };
  return { tier: "balanced", reason: "一般问题" };
}

/** 选好的档位：手动指定的直接用，auto 时按内容挑。 */
export function pickChatTier(
  choice: ChatModelChoice,
  text: string,
): ChatTaskPick & { auto: boolean } {
  if (choice !== "auto") return { tier: choice, reason: "手动指定", auto: false };
  return { ...classifyChatTask(text), auto: true };
}

/**
 * 用 API Key 对话时每档用哪个模型：用户填的模型是这家推荐列表里的，快速档换成同一家的轻量模型
 * （名字带 flash / lite / haiku / mini），其他档用用户填的；手填了别的模型名就一直用它，不乱换。
 */
export function apiTierModel(
  provider: ClaudeApiProvider,
  configured: string,
  tier: ChatTier,
): string {
  if (tier !== "quick") return configured;
  const models = CLAUDE_API_PRESETS[provider].models;
  if (!models.includes(configured)) return configured;
  return models.find((model) => /flash|lite|haiku|mini/i.test(model)) ?? configured;
}

/** 每条消息实际用的档位和模型（界面显示在这条消息下面）。 */
export interface ChatTurnModel {
  tier: ChatTier;
  auto: boolean;
  reason: string;
  /** 实际的模型名或思考深度说明；不知道时为 null。 */
  model: string | null;
}
