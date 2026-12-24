// 模型中心（1.0-F）：每家模型服务的模型、地址和加密保存的 Key，以及发请求、测试连接。
// 豆包、千问的 Key 和「主图·详情」共用一份（visual-settings.json），GLM 和自定义的存在 model-center.json。
// 会员套餐的 Key 和地址在这里一律拒收：数字员工是自动任务，三家的套餐都不允许这样用。
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  ECOM_SHOPS_CHANNELS,
  EMPLOYEE_MODEL_CHOICES,
  type EmployeeModelChoice,
  isPlanBaseUrl,
  isPlanKey,
  MODEL_CENTER_PRESETS,
  MODEL_CENTER_PROVIDERS,
  type ModelCenterProvider,
  type ModelCenterSettings,
  modelCenterSettingsSchema,
  type ModelCenterTestResult,
  type ModelCenterView,
  type ShopsBridgeResult,
} from "@ecom/core";
import type { IpcMain } from "electron";
import type { SecretBox, VisualSettings } from "../ecom-visual/index.js";
import { VisualError } from "../ecom-visual/index.js";

export class ModelCenterError extends Error {}

/** 发请求用的接入信息（含 Key 明文，只在主进程内传）。 */
export interface ModelEndpoint {
  key: string;
  /** 空 = 用这家的默认地址。 */
  baseUrl: string;
  model?: string;
  quickModel?: string;
}

interface StoredProvider {
  settings?: unknown;
  keySealed?: string;
  keyHint?: string;
  chatProviderId?: string;
}
interface Stored {
  employees?: unknown;
  providers?: Partial<Record<ModelCenterProvider, StoredProvider>>;
}

type Shared = "ark" | "bailian";
const isShared = (p: ModelCenterProvider): p is Shared => p === "ark" || p === "bailian";
const PLAN_KEY_MESSAGE =
  "这是会员套餐的 Key，不能给数字员工用。请到控制台新建按量计费的 API Key；会员 Key 填到下面「会员套餐」里";

export function modelCenterPath(dataDir: string): string {
  return join(dataDir, "ecom", "model-center.json");
}

export function createModelCenter(options: {
  dataDir: () => string;
  box: SecretBox;
  visual: () => Pick<VisualSettings, "view" | "setKey" | "clearKey" | "resolve">;
}) {
  const file = () => modelCenterPath(options.dataDir());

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
  function update(provider: ModelCenterProvider, change: (e: StoredProvider) => StoredProvider) {
    const stored = read();
    write({
      ...stored,
      providers: { ...stored.providers, [provider]: change({ ...stored.providers?.[provider] }) },
    });
  }
  function settingsOf(stored: Stored, provider: ModelCenterProvider): ModelCenterSettings {
    const parsed = modelCenterSettingsSchema.safeParse(stored.providers?.[provider]?.settings);
    const preset = MODEL_CENTER_PRESETS[provider];
    return parsed.success
      ? parsed.data
      : { model: preset.model, quickModel: preset.quickModel, baseUrl: "" };
  }
  function choiceOf(stored: Stored): EmployeeModelChoice {
    return EMPLOYEE_MODEL_CHOICES.find((c) => c === stored.employees) ?? "auto";
  }
  function parseProvider(value: unknown): ModelCenterProvider {
    const found = MODEL_CENTER_PROVIDERS.find((p) => p === value);
    if (!found) throw new ModelCenterError("不支持的模型服务");
    return found;
  }

  function view(): ModelCenterView {
    const stored = read();
    const visual = options.visual().view();
    return {
      employees: choiceOf(stored),
      encryptionAvailable: options.box.available(),
      providers: MODEL_CENTER_PROVIDERS.map((provider) => {
        const preset = MODEL_CENTER_PRESETS[provider];
        const settings = settingsOf(stored, provider);
        const entry = stored.providers?.[provider];
        const shared = isShared(provider) ? visual.find((v) => v.provider === provider) : undefined;
        return {
          provider,
          label: preset.label,
          baseUrl: shared?.settings.baseUrl || preset.baseUrl || settings.baseUrl,
          model: settings.model,
          quickModel: settings.quickModel,
          models: preset.models,
          keyUrl: preset.keyUrl,
          chatTemplateId: preset.chatTemplateId,
          hasKey: shared ? shared.hasKey : Boolean(entry?.keySealed),
          keyHint: (shared ? shared.keyHint : entry?.keyHint) ?? null,
          alsoVisual: isShared(provider),
          chatProviderId: entry?.chatProviderId ?? null,
        };
      }),
    };
  }

  return {
    view,
    parseProvider,
    choice: () => choiceOf(read()),
    save(providerInput: unknown, patch: unknown): ModelCenterView {
      const provider = parseProvider(providerInput);
      const next = {
        ...settingsOf(read(), provider),
        ...(patch && typeof patch === "object" ? patch : {}),
      };
      // 预设服务商的地址固定，不让改。
      if (provider !== "custom") next.baseUrl = "";
      const parsed = modelCenterSettingsSchema.safeParse(next);
      if (!parsed.success)
        throw new ModelCenterError(parsed.error.issues[0]?.message ?? "设置不对");
      if (provider === "custom" && !parsed.data.baseUrl)
        throw new ModelCenterError("请填写接口地址");
      update(provider, (entry) => ({ ...entry, settings: parsed.data }));
      return view();
    },
    setKey(providerInput: unknown, keyInput: unknown): ModelCenterView {
      const provider = parseProvider(providerInput);
      const key = typeof keyInput === "string" ? keyInput.trim() : "";
      if (isPlanKey(key)) throw new ModelCenterError(PLAN_KEY_MESSAGE);
      if (key.length < 8 || key.length > 300 || !/^[\x21-\x7e]+$/.test(key))
        throw new ModelCenterError("API Key 格式不对，请从控制台完整复制");
      if (!options.box.available())
        throw new ModelCenterError("这台电脑不支持加密保存，不能保存 API Key");
      if (isShared(provider)) options.visual().setKey(provider, key);
      else {
        const keySealed = options.box.encrypt(key);
        update(provider, (entry) => ({ ...entry, keySealed, keyHint: key.slice(-4) }));
      }
      return view();
    },
    clearKey(providerInput: unknown): ModelCenterView {
      const provider = parseProvider(providerInput);
      if (isShared(provider)) options.visual().clearKey(provider);
      const stored = read();
      const { settings } = stored.providers?.[provider] ?? {};
      write({
        ...stored,
        // 正在用的这家没 Key 了，回到自动选。
        employees: choiceOf(stored) === provider ? "auto" : choiceOf(stored),
        providers: { ...stored.providers, [provider]: settings === undefined ? {} : { settings } },
      });
      return view();
    },
    setEmployees(input: unknown): ModelCenterView {
      const choice = EMPLOYEE_MODEL_CHOICES.find((c) => c === input);
      if (!choice) throw new ModelCenterError("不支持的模型服务");
      if (
        choice !== "auto" &&
        choice !== "claude" &&
        !view().providers.find((p) => p.provider === choice)?.hasKey
      )
        throw new ModelCenterError("先填好这一家的 API Key");
      write({ ...read(), employees: choice });
      return view();
    },
    linkChat(providerInput: unknown, idInput: unknown): ModelCenterView {
      const provider = parseProvider(providerInput);
      if (idInput !== null && (typeof idInput !== "string" || !/^[\w.:-]{1,200}$/.test(idInput)))
        throw new ModelCenterError("参数不对");
      update(provider, ({ chatProviderId: _old, ...entry }) =>
        typeof idInput === "string" ? { ...entry, chatProviderId: idInput } : entry,
      );
      return view();
    },
    /** 数字员工、测试连接用：没 Key、读不出来、是会员套餐的都返回 null。 */
    resolve(provider: ModelCenterProvider): ModelEndpoint | null {
      const stored = read();
      const settings = settingsOf(stored, provider);
      let key: string;
      let baseUrl = settings.baseUrl;
      try {
        if (isShared(provider)) {
          const saved = options.visual().resolve(provider);
          key = saved.key;
          baseUrl = saved.settings.baseUrl;
        } else {
          const sealed = stored.providers?.[provider]?.keySealed;
          if (!sealed) return null;
          key = options.box.decrypt(sealed);
        }
      } catch {
        return null;
      }
      if (isPlanKey(key) || isPlanBaseUrl(baseUrl)) return null;
      if (provider === "custom" && !baseUrl) return null;
      return { key, baseUrl, model: settings.model, quickModel: settings.quickModel };
    },
  };
}

export type ModelCenter = ReturnType<typeof createModelCenter>;

/** 接口出错时给人看的话；不带 Key。 */
function explain(status: number): string {
  if (status === 401 || status === 403) return "Key 不对，或者没有这个模型的权限";
  if (status === 404 || status === 400) return "模型名不对，或者还没在控制台开通";
  if (status === 402) return "账户余额不足";
  if (status === 429) return "余额不足，或者请求太快";
  return "服务商那边出错了，稍后再试";
}

/** 发一句话，拿回一段文字。按量计费的兼容接口；不跟随跳转，免得把 Key 带到别的地址。 */
export async function callChat(
  fetchFn: typeof fetch,
  provider: ModelCenterProvider,
  endpoint: ModelEndpoint,
  prompt: string,
  options: { model: string; timeoutMs: number },
): Promise<string> {
  const preset = MODEL_CENTER_PRESETS[provider];
  const base = (endpoint.baseUrl || preset.baseUrl).replace(/\/+$/, "");
  if (isPlanKey(endpoint.key) || isPlanBaseUrl(base)) throw new Error("会员套餐不能用于自动任务");
  const response = await fetchFn(`${base}${preset.chatPath}`, {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/json", authorization: `Bearer ${endpoint.key}` },
    body: JSON.stringify({
      model: options.model,
      messages: [{ role: "user", content: prompt }],
      // 自定义服务里有的模型不收 temperature。
      ...(provider === "custom" ? {} : { temperature: 0 }),
    }),
    signal: AbortSignal.timeout(options.timeoutMs),
  });
  if (!response.ok) throw new Error(`接口返回 ${response.status}：${explain(response.status)}`);
  const body = (await response.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  const content = body.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new Error("接口没有返回内容");
  return content;
}

export async function testModels(
  fetchFn: typeof fetch,
  provider: ModelCenterProvider,
  endpoint: ModelEndpoint,
): Promise<ModelCenterTestResult> {
  const preset = MODEL_CENTER_PRESETS[provider];
  const models = [
    ...new Set([endpoint.model || preset.model, endpoint.quickModel || preset.quickModel]),
  ].filter(Boolean);
  const items = await Promise.all(
    models.map(async (model) => {
      try {
        await callChat(fetchFn, provider, endpoint, "只回复两个字：你好", {
          model,
          timeoutMs: 60_000,
        });
        return { model, ok: true, message: "能用" };
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        const text = error instanceof Error ? error.message : "";
        const message =
          name === "TimeoutError"
            ? "60 秒没有回答"
            : text.startsWith("接口") || text.startsWith("会员")
              ? text
              : "连不上，检查网络或接口地址";
        return { model, ok: false, message };
      }
    }),
  );
  return { ok: items.length > 0 && items.every((i) => i.ok), items };
}

/**
 * 本机 Claude Code 是不是被设成了走会员套餐的地址（例如按智谱文档配过 GLM Coding Plan）。
 * 是的话数字员工不用它：自动任务不能花套餐额度。人在「Claude / Codex」里对话不受影响。
 */
export function claudeUsesPlanEndpoint(
  env: Readonly<Record<string, string | undefined>>,
  readSettings: () => string = () =>
    readFileSync(join(env.USERPROFILE ?? homedir(), ".claude", "settings.json"), "utf8"),
): boolean {
  let fromFile: unknown;
  try {
    const parsed = JSON.parse(readSettings()) as { env?: { ANTHROPIC_BASE_URL?: unknown } };
    fromFile = parsed.env?.ANTHROPIC_BASE_URL;
  } catch {
    fromFile = undefined;
  }
  return [fromFile, env.ANTHROPIC_BASE_URL].some((v) => typeof v === "string" && isPlanBaseUrl(v));
}

/** 给问题报告用：每家填没填 Key、用哪个模型；不含 Key 和自定义地址。 */
export function describeModels(view: ModelCenterView): string[] {
  return [
    `数字员工用：${view.employees}`,
    ...view.providers.map(
      (p) =>
        `${p.label}：${p.hasKey ? "已填 Key" : "没填 Key"}，模型 ${p.model || "没填"} / ${p.quickModel || "没填"}`,
    ),
  ];
}

export function registerModelCenterIpc(options: {
  ipcMain: IpcMain;
  center: ModelCenter;
  fetch: typeof fetch;
  onChanged(): void;
  logger: { warn(message: string): void };
}): void {
  const { ipcMain, center } = options;
  const guard = async <T>(work: () => T | Promise<T>): Promise<ShopsBridgeResult<T>> => {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      if (error instanceof ModelCenterError || error instanceof VisualError)
        return { ok: false, message: error.message };
      options.logger.warn("[ecom-model-center] failed");
      return { ok: false, message: "模型设置失败，请重试" };
    }
  };
  const changing = (work: () => ModelCenterView) =>
    guard(() => {
      const next = work();
      options.onChanged();
      return next;
    });
  ipcMain.handle(ECOM_SHOPS_CHANNELS.modelCenterView, () => guard(() => center.view()));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.modelCenterSave, (_e, provider: unknown, patch: unknown) =>
    changing(() => center.save(provider, patch)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.modelCenterSetKey, (_e, provider: unknown, key: unknown) =>
    changing(() => center.setKey(provider, key)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.modelCenterClearKey, (_e, provider: unknown) =>
    changing(() => center.clearKey(provider)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.modelCenterEmployees, (_e, choice: unknown) =>
    changing(() => center.setEmployees(choice)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.modelCenterLinkChat, (_e, provider: unknown, id: unknown) =>
    guard(() => center.linkChat(provider, id)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.modelCenterTest, (_e, input: unknown) =>
    guard(async () => {
      const provider = center.parseProvider(input);
      const endpoint = center.resolve(provider);
      if (!endpoint)
        throw new ModelCenterError("没有能用的 API Key：还没填、读不出来，或者填的是会员套餐 Key");
      return testModels(options.fetch, provider, endpoint);
    }),
  );
}
