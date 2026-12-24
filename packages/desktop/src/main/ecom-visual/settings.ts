// 出图设置：每家模型服务的模型、地址、单价，以及加密保存的 API Key（界面只看得到末 4 位）。
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  VISUAL_DEFAULT_MODELS,
  VISUAL_PROVIDER_LABELS,
  VISUAL_PROVIDERS,
  type VisualProvider,
  type VisualProviderSettings,
  type VisualProviderView,
  visualProviderSettingsSchema,
} from "@ecom/core";
import { VisualError } from "./errors.js";

export interface SecretBox {
  available(): boolean;
  encrypt(plain: string): string;
  decrypt(sealed: string): string;
}

interface StoredProvider {
  settings: VisualProviderSettings;
  keySealed?: string;
  keyHint?: string;
}

type Stored = Partial<Record<VisualProvider, StoredProvider>>;

/** 现在能用的服务（火山方舟在 M4-5 接入）。 */
export const AVAILABLE_PROVIDERS: ReadonlySet<VisualProvider> = new Set(["bailian", "ark"]);
/** 图生视频接好了的服务（M4-7）。 */
export const VIDEO_PROVIDERS: ReadonlySet<VisualProvider> = new Set(["bailian", "ark"]);

export function visualSettingsPath(dataDir: string): string {
  return join(dataDir, "ecom", "visual-settings.json");
}

export function createVisualSettings(options: { dataDir: () => string; box: SecretBox }) {
  const file = () => visualSettingsPath(options.dataDir());

  function read(): Stored {
    try {
      const parsed: unknown = JSON.parse(readFileSync(file(), "utf8"));
      return parsed && typeof parsed === "object" ? (parsed as Stored) : {};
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

  function entry(stored: Stored, provider: VisualProvider): StoredProvider {
    const current = stored[provider];
    const parsed = visualProviderSettingsSchema.safeParse(current?.settings ?? {});
    return {
      ...current,
      settings: parsed.success
        ? parsed.data
        : visualProviderSettingsSchema.parse({ model: VISUAL_DEFAULT_MODELS[provider] }),
    };
  }

  function view(): VisualProviderView[] {
    const stored = read();
    return VISUAL_PROVIDERS.map((provider) => {
      const current = stored[provider];
      const settings = current?.settings
        ? entry(stored, provider).settings
        : visualProviderSettingsSchema.parse({ model: VISUAL_DEFAULT_MODELS[provider] });
      return {
        provider,
        label: VISUAL_PROVIDER_LABELS[provider],
        hasKey: Boolean(current?.keySealed),
        keyHint: current?.keyHint ?? null,
        settings,
        available: AVAILABLE_PROVIDERS.has(provider),
        videoAvailable: VIDEO_PROVIDERS.has(provider),
        ready: Boolean(current?.keySealed),
      };
    });
  }

  function parseProvider(value: unknown): VisualProvider {
    if (!VISUAL_PROVIDERS.includes(value as VisualProvider))
      throw new VisualError("invalid_input", "不支持的模型服务");
    return value as VisualProvider;
  }

  return {
    view,
    parseProvider,
    save(providerInput: unknown, patch: unknown): VisualProviderView[] {
      const provider = parseProvider(providerInput);
      const stored = read();
      const current = entry(stored, provider);
      const parsed = visualProviderSettingsSchema.safeParse({
        ...current.settings,
        ...(patch && typeof patch === "object" ? patch : {}),
      });
      if (!parsed.success) {
        throw new VisualError("invalid_input", parsed.error.issues[0]?.message ?? "设置不对");
      }
      stored[provider] = { ...current, settings: parsed.data };
      write(stored);
      return view();
    },
    setKey(providerInput: unknown, keyInput: unknown): VisualProviderView[] {
      const provider = parseProvider(providerInput);
      const key = typeof keyInput === "string" ? keyInput.trim() : "";
      if (key.length < 8 || key.length > 300 || /\s/.test(key)) {
        throw new VisualError("invalid_input", "API Key 格式不对，请从控制台完整复制");
      }
      if (!options.box.available()) {
        throw new VisualError("invalid_input", "这台电脑不支持加密保存，不能保存 API Key");
      }
      const stored = read();
      const current = entry(stored, provider);
      stored[provider] = {
        ...current,
        keySealed: options.box.encrypt(key),
        keyHint: key.slice(-4),
      };
      write(stored);
      return view();
    },
    clearKey(providerInput: unknown): VisualProviderView[] {
      const provider = parseProvider(providerInput);
      const stored = read();
      const current = entry(stored, provider);
      stored[provider] = { settings: current.settings };
      write(stored);
      return view();
    },
    /** 这家的设置（不含 Key）：经团队服务器出图时用（M4-14）。 */
    settingsOf(provider: VisualProvider): VisualProviderSettings {
      return entry(read(), provider).settings;
    },
    /** 只给主进程发请求用。 */
    resolve(provider: VisualProvider): { key: string; settings: VisualProviderSettings } {
      const stored = read();
      const current = entry(stored, provider);
      if (!current.keySealed) throw new VisualError("no_key");
      let key: string;
      try {
        key = options.box.decrypt(current.keySealed);
      } catch {
        throw new VisualError("bad_key", "保存的 API Key 读不出来了，请重新填写");
      }
      return { key, settings: current.settings };
    },
  };
}

export type VisualSettings = ReturnType<typeof createVisualSettings>;
