// EcomPilot 1.0 试用：对话 Key 落盘加密。重点是任何情况下都不能把用户的 Key 弄丢。
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProviderConfigMap, type ProviderConfigLayerSnapshot } from "@zcode/provider";
import {
  decodeProviderConfigFile,
  NodePersonalProviderConfigRepository,
} from "@zcode/provider-node";
import {
  buildZCodeToolEnvPassthroughEnv,
  ECOM_PROVIDER_CONFIG_SEAL_KEY_ENV,
  getProviderConfigSealKey,
  resetProviderConfigSealKeyForTest,
  sanitizeZCodeRuntimeEnv,
} from "@zcode/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createConfigSealKeyReader, loadConfigSealKey } from "../src/main/ecom/configSealKey.js";

const KEY = "sk-fakefakefakefakefakefake1234";
const newKey = () => randomBytes(32).toString("base64");
let dir: string;
let file: string;
const repos: NodePersonalProviderConfigRepository[] = [];

function plainFile(apiKey: string | null = KEY) {
  return {
    schemaVersion: 1,
    config: {
      providerOrder: ["p1"],
      providerConfigRules: {
        providerRules: [
          {
            providerId: "p1",
            providerName: "测试",
            config: {
              group: "standard-personal",
              access: { type: "api-key", ...(apiKey === null ? {} : { apiKey }) },
              personalModelIds: [],
              modelOrder: ["m1"],
            },
          },
        ],
      },
      modelConfigRules: { providerModelRules: [], manualProviderModelRules: [] },
    },
  };
}
/** 模拟另一个进程：换成它手里的密钥（没有就是 null）。 */
function useKey(key: string | null): void {
  resetProviderConfigSealKeyForTest();
  delete process.env[ECOM_PROVIDER_CONFIG_SEAL_KEY_ENV];
  if (key) process.env[ECOM_PROVIDER_CONFIG_SEAL_KEY_ENV] = key;
}
function repo() {
  const r = new NodePersonalProviderConfigRepository({ filePath: file, pollingIntervalMs: false });
  repos.push(r);
  return r;
}
const raw = () => readFileSync(file, "utf8");
const keyOf = (s: Pick<ProviderConfigLayerSnapshot, "providers">) =>
  (s.providers.toJSON() as unknown as Array<{ config: { access: { apiKey?: string } } }>)[0]?.config
    .access.apiKey;
const touch = (s: ProviderConfigLayerSnapshot) => ({ ...s, providerOrder: [] });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ecom-seal-"));
  file = join(dir, "provider_config.json");
});
afterEach(() => {
  for (const r of repos.splice(0)) r.dispose();
  useKey(null);
  rmSync(dir, { recursive: true, force: true });
});

describe("provider_config.json 加密", () => {
  it("老的明文文件读一次就改成密文，读出来的 Key 不变", async () => {
    writeFileSync(file, JSON.stringify(plainFile()));
    useKey(newKey());
    expect(keyOf(await repo().read())).toBe(KEY);
    expect(raw()).not.toContain(KEY);
    expect(raw()).toContain("ecom-sealed:v1:");
    expect(keyOf(decodeProviderConfigFile(JSON.parse(raw())))).toBe(KEY);
  });

  it("已加密的文件再读不重写，两个进程看到的版本号一样", async () => {
    writeFileSync(file, JSON.stringify(plainFile()));
    useKey(newKey());
    const first = await repo().read();
    const saved = raw();
    const second = await repo().read();
    expect(raw()).toBe(saved);
    expect(second.revision).toBe(first.revision);
  });

  it("保存后仍是密文；没填 Key 的不受影响", async () => {
    writeFileSync(file, JSON.stringify(plainFile()));
    useKey(newKey());
    await repo().update(touch);
    expect(raw()).not.toContain(KEY);
    expect(keyOf(await repo().read())).toBe(KEY);
    writeFileSync(file, JSON.stringify(plainFile(null)));
    expect(keyOf(await repo().read())).toBeUndefined();
    expect(raw()).not.toContain("ecom-sealed");
  });

  it("没有密钥或密钥不对的进程改别的设置，不会弄丢已加密的 Key", async () => {
    const key = newKey();
    writeFileSync(file, JSON.stringify(plainFile()));
    useKey(key);
    await repo().read();
    for (const other of [null, newKey(), "不是密钥"]) {
      useKey(other);
      await repo().update(touch);
      expect(raw()).toContain("ecom-sealed:v1:");
      useKey(key);
      expect(keyOf(await repo().read())).toBe(KEY);
    }
  });

  it("没有密钥时和以前一样存明文；清空供应商也能存", async () => {
    writeFileSync(file, JSON.stringify(plainFile()));
    expect(keyOf(await repo().read())).toBe(KEY);
    expect(raw()).toContain(KEY);
    useKey(newKey());
    await repo().update((s) => ({ ...s, providers: ProviderConfigMap.empty() }));
    expect(raw()).not.toContain("ecom-sealed");
  });

  it("密钥不留在环境变量里，也不会经工具环境传给命令行", () => {
    const key = newKey();
    useKey(key);
    expect(buildZCodeToolEnvPassthroughEnv(process.env)).not.toHaveProperty(
      ECOM_PROVIDER_CONFIG_SEAL_KEY_ENV,
    );
    expect(JSON.stringify(buildZCodeToolEnvPassthroughEnv(process.env))).not.toContain(key);
    expect(sanitizeZCodeRuntimeEnv(process.env)).not.toHaveProperty(
      ECOM_PROVIDER_CONFIG_SEAL_KEY_ENV,
    );
    expect(getProviderConfigSealKey()).toBe(key);
    expect(process.env[ECOM_PROVIDER_CONFIG_SEAL_KEY_ENV]).toBeUndefined();
    expect(getProviderConfigSealKey()).toBe(key);
  });
});

describe("密钥文件", () => {
  const logger = { warn: vi.fn() };
  const box = (secret: string, available = true) => ({
    available: () => available,
    encrypt: (plain: string) => `${secret}|${Buffer.from(plain).toString("base64")}`,
    decrypt: (sealed: string) => {
      const [who, body] = sealed.split("|");
      if (who !== secret) throw new Error("不是这个用户加密的");
      return Buffer.from(body ?? "", "base64").toString();
    },
  });
  const load = (b: ReturnType<typeof box>) =>
    loadConfigSealKey({ file: join(dir, "key"), box: b, logger });

  it("第一次生成，以后读回同一把；文件里没有明文", () => {
    const key = load(box("甲"));
    expect(Buffer.from(key!, "base64")).toHaveLength(32);
    expect(load(box("甲"))).toBe(key);
    expect(readFileSync(join(dir, "key"), "utf8")).not.toContain(key!);
  });
  it("换了电脑解不开：旧文件留着，换一把新的", () => {
    const key = load(box("甲"));
    const next = load(box("乙"));
    expect(next).not.toBe(key);
    expect(load(box("乙"))).toBe(next);
    expect(readdirSync(dir).some((n) => n.startsWith("key.unreadable-"))).toBe(true);
  });
  it("系统加密不可用、文件读不了、存不下时不加密，也不另造密钥", () => {
    expect(load(box("甲", false))).toBeNull();
    expect(existsSync(join(dir, "key"))).toBe(false);
    // 用文件夹冒充密钥文件：读取报错但不是「不存在」。
    expect(loadConfigSealKey({ file: dir, box: box("甲"), logger })).toBeNull();
  });
  it("没取到时下次再试，取到后不再重复取", () => {
    const load2 = vi.fn<() => string | null>().mockReturnValueOnce(null).mockReturnValue("k");
    const read = createConfigSealKeyReader(load2);
    expect([read(), read(), read()]).toEqual([null, "k", "k"]);
    expect(load2).toHaveBeenCalledTimes(2);
  });
});
