// EcomPilot 新增：provider_config.json 里的 API Key 落盘前加密，读出来再解开。
// 密钥由 Desktop Main 用系统加密保存，经启动环境交给 Host 和 Agent；没有密钥的进程照旧读写明文文件，
// 遇到解不开的密文原样保留，绝不清空或覆盖。
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getProviderConfigSealKey } from "@zcode/shared";

const SEALED_PREFIX = "ecom-sealed:v1:";

function parseKey(encoded: string | undefined): Buffer | null {
  if (!encoded) return null;
  const key = Buffer.from(encoded, "base64");
  return key.length === 32 ? key : null;
}

function currentKey(): Buffer | null {
  return parseKey(getProviderConfigSealKey());
}

function open(value: string, key: Buffer): string | null {
  const [iv, tag, bytes] = value
    .slice(SEALED_PREFIX.length)
    .split(".")
    .map((part) => Buffer.from(part, "base64url"));
  if (!iv || !tag || !bytes || iv.length !== 12 || tag.length !== 16) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(bytes), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

function seal(value: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const bytes = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return (
    SEALED_PREFIX +
    [iv, cipher.getAuthTag(), bytes].map((part) => part.toString("base64url")).join(".")
  );
}

const isRecord = (input: unknown): input is Record<string, unknown> =>
  typeof input === "object" && input !== null && !Array.isArray(input);

/** 只改每条供应商规则的 access.apiKey，其他内容和键顺序都不动。 */
function mapApiKeys(file: unknown, change: (apiKey: string) => string): unknown {
  if (!isRecord(file) || !isRecord(file.config)) return file;
  const holder = file.config.providerConfigRules;
  if (!isRecord(holder) || !Array.isArray(holder.providerRules)) return file;
  const providerRules = holder.providerRules.map((rule: unknown) => {
    if (!isRecord(rule) || !isRecord(rule.config) || !isRecord(rule.config.access)) return rule;
    const { access } = rule.config;
    if (typeof access.apiKey !== "string" || access.apiKey === "") return rule;
    return {
      ...rule,
      config: { ...rule.config, access: { ...access, apiKey: change(access.apiKey) } },
    };
  });
  return {
    ...file,
    config: { ...file.config, providerConfigRules: { ...holder, providerRules } },
  };
}

export function unsealProviderConfigFile(file: unknown): unknown {
  const key = currentKey();
  if (!key) return file;
  return mapApiKeys(file, (value) =>
    value.startsWith(SEALED_PREFIX) ? (open(value, key) ?? value) : value,
  );
}

export function sealProviderConfigFile(file: unknown): unknown {
  const key = currentKey();
  if (!key) return file;
  return mapApiKeys(file, (value) => (value.startsWith(SEALED_PREFIX) ? value : seal(value, key)));
}

/** 本进程能加密，而文件里还有明文 Key：需要重写一次。 */
export function hasUnsealedProviderKeys(file: unknown): boolean {
  if (!currentKey()) return false;
  let found = false;
  mapApiKeys(file, (value) => {
    if (!value.startsWith(SEALED_PREFIX)) found = true;
    return value;
  });
  return found;
}
