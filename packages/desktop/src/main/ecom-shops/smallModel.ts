// M5-2 小模型通道：评价分类、退款原因归类这类高频、简单的判断；1.0-F 起也负责选谁来写诊断、回复。
// 自动选的顺序（分类）：已填 Key 的百炼 → 方舟 → GLM → 自定义 → 本机 Claude 快速档 → 都没有就只用关键词规则。
// 写诊断、简报、回复：先用本机 Claude，没有时用填了 Key 的那家。在模型中心指定了某一家，就只用那一家。
// Key 只在主进程里解密，不进日志、不进记录；会员套餐的 Key 和地址在 modelCenter.ts 里就拦掉了。
import {
  buildClassifyPrompt,
  type ChatTier,
  CLASSIFY_BATCH_SIZE,
  type ClassifyItem,
  type ClassifyKind,
  type ClassifyLabel,
  type EmployeeModelChoice,
  type EmployeeModelName,
  MODEL_CENTER_PRESETS,
  type ModelCenterProvider,
  parseClassifyOutput,
  ruleClassify,
} from "@ecom/core";
import { callChat, type ModelEndpoint } from "./modelCenter.js";

export type ClassifierName = EmployeeModelName;

const KEY_ORDER: readonly ModelCenterProvider[] = ["bailian", "ark", "glm", "custom"];
const QUICK_TIMEOUT_MS = 60_000;
const WRITE_TIMEOUT_MS = 180_000;

export interface SmallModelDeps {
  /** 这家有没有填 Key、Key 和地址（只在发请求时取）。没有 Key 时返回 null。 */
  key(provider: ModelCenterProvider): ModelEndpoint | null;
  /** 数字员工用哪家（模型中心里选的）；不传 = 自动。 */
  choice?(): EmployeeModelChoice;
  /** 本机 Claude 快速档写一段话；没有可用的 Claude 返回 null。 */
  claudeQuick(prompt: string): Promise<string | null>;
  /** 本机 Claude 按档位写一段话；不传 = 用快速档。 */
  claudeThink?(prompt: string, tier: ChatTier): Promise<string | null>;
  /** 本机有没有 Claude。 */
  hasClaude(): Promise<boolean>;
  fetch: typeof fetch;
  logger: { warn(message: string, detail?: unknown): void };
}

export interface ClassifyOutcome {
  labels: ClassifyLabel[];
  /** 实际用到的模型；全部靠规则时为 null。 */
  by: ClassifierName | null;
  /** 模型出错的说明（不含 Key）。 */
  errors: string[];
}

export function createSmallModel(deps: SmallModelDeps) {
  const firstKey = () => KEY_ORDER.find((provider) => deps.key(provider)) ?? null;

  /** 指定了某一家就只看那一家；没指定返回 undefined。 */
  async function chosen(): Promise<ClassifierName | null | undefined> {
    const choice = deps.choice?.() ?? "auto";
    if (choice === "auto") return undefined;
    if (choice === "claude") return (await deps.hasClaude()) ? "claude" : null;
    return deps.key(choice) ? choice : null;
  }

  async function pick(): Promise<ClassifierName | null> {
    const fixed = await chosen();
    if (fixed !== undefined) return fixed;
    return firstKey() ?? ((await deps.hasClaude()) ? "claude" : null);
  }

  async function pickThinker(): Promise<ClassifierName | null> {
    const fixed = await chosen();
    if (fixed !== undefined) return fixed;
    return (await deps.hasClaude()) ? "claude" : firstKey();
  }

  async function callApi(
    provider: ModelCenterProvider,
    prompt: string,
    tier: "quick" | "write",
  ): Promise<string> {
    const endpoint = deps.key(provider);
    if (!endpoint) throw new Error("没有 Key");
    const preset = MODEL_CENTER_PRESETS[provider];
    const quick = tier === "quick";
    return callChat(deps.fetch, provider, endpoint, prompt, {
      model: quick ? endpoint.quickModel || preset.quickModel : endpoint.model || preset.model,
      timeoutMs: quick ? QUICK_TIMEOUT_MS : WRITE_TIMEOUT_MS,
    });
  }

  async function run(name: ClassifierName, prompt: string): Promise<string> {
    if (name === "claude") {
      const text = await deps.claudeQuick(prompt);
      if (!text) throw new Error("本机 Claude 没有回答");
      return text;
    }
    return callApi(name, prompt, "quick");
  }

  return {
    current: pick,
    thinker: pickThinker,

    /** 写诊断、简报、回复草稿；没有可用的模型或出错返回 null。 */
    async think(prompt: string, tier: ChatTier): Promise<string | null> {
      const name = await pickThinker();
      if (!name) return null;
      try {
        if (name === "claude")
          return await (deps.claudeThink?.(prompt, tier) ?? deps.claudeQuick(prompt));
        const text = await callApi(name, prompt, tier === "quick" ? "quick" : "write");
        return text.trim().slice(0, 2000);
      } catch (error) {
        deps.logger.warn("[ecom-employees] 模型没写出来", {
          name,
          message: error instanceof Error ? error.message : String(error),
        });
        return null;
      }
    },

    /** 让小模型写一段（M5-3 标题用）；没有可用的模型或出错返回 null。 */
    async complete(prompt: string): Promise<string | null> {
      const name = await pick();
      if (!name) return null;
      try {
        return await run(name, prompt);
      } catch (error) {
        deps.logger.warn("[ecom-employees] 小模型没写出来", {
          name,
          message: error instanceof Error ? error.message : String(error),
        });
        return null;
      }
    },

    /** 分一批（自动按 CLASSIFY_BATCH_SIZE 拆开）。模型出错的那一批用规则。 */
    async classify(kind: ClassifyKind, items: readonly ClassifyItem[]): Promise<ClassifyOutcome> {
      const name = await pick();
      const labels: ClassifyLabel[] = [];
      const errors: string[] = [];
      let used = false;
      for (let i = 0; i < items.length; i += CLASSIFY_BATCH_SIZE) {
        const batch = items.slice(i, i + CLASSIFY_BATCH_SIZE);
        if (!name) {
          labels.push(...batch.map((item) => ruleClassify(kind, item)));
          continue;
        }
        try {
          const raw = await run(name, buildClassifyPrompt(kind, batch));
          const result = parseClassifyOutput(kind, raw, batch);
          if (result.parsed > 0) used = true;
          labels.push(...result.labels);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          errors.push(message);
          deps.logger.warn("[ecom-employees] 小模型分类失败，改用规则", { name, message });
          labels.push(...batch.map((item) => ruleClassify(kind, item)));
        }
      }
      return { labels, by: used ? name : null, errors };
    },
  };
}

export type SmallModel = ReturnType<typeof createSmallModel>;
