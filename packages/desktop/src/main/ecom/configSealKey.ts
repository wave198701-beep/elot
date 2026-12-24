// 对话用的 API Key（provider_config.json）的加密密钥：随机生成，用系统加密后存在 userData 里。
// 存 userData 而不是数据目录：系统加密本来就绑定这台电脑的这个用户，换数据目录时密钥不用跟着搬。
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface SealKeyBox {
  available(): boolean;
  encrypt(plain: string): string;
  decrypt(sealed: string): string;
}

const isKey = (value: string) => Buffer.from(value, "base64").length === 32;

/**
 * 取密钥，没有就生成。拿不到能长期保存的密钥时返回 null（Key 照旧明文保存），
 * 绝不返回一把没存下来的密钥，否则重启后 Key 就再也解不开。
 */
export function loadConfigSealKey(options: {
  file: string;
  box: SealKeyBox;
  now?: () => Date;
  logger: { warn(message: string): void };
}): string | null {
  const { file, box, logger } = options;
  if (!box.available()) {
    logger.warn("[ecom-seal-key] 系统加密不可用，对话 Key 不加密");
    return null;
  }
  let sealed: string | null = null;
  try {
    sealed = readFileSync(file, "utf8").trim();
  } catch (error) {
    // 文件在但读不了（被占用、没权限）：不能另造一把，这次先不加密。
    if ((error as { code?: string }).code !== "ENOENT") {
      logger.warn("[ecom-seal-key] 密钥文件读不了");
      return null;
    }
  }
  if (sealed !== null) {
    try {
      const key = box.decrypt(sealed);
      if (isKey(key)) return key;
    } catch {
      // 往下走：换了电脑或 Windows 用户。
    }
    // 旧密钥留着不删；用它加密过的 Key 会原样保留在配置里，用户重新填一次即可。
    const stamp = (options.now?.() ?? new Date()).getTime();
    try {
      renameSync(file, `${file}.unreadable-${stamp}`);
    } catch {
      logger.warn("[ecom-seal-key] 密钥解不开，也挪不走");
      return null;
    }
    logger.warn("[ecom-seal-key] 密钥解不开，已换新的；以前保存的对话 Key 需要重新填写");
  }
  try {
    const key = randomBytes(32).toString("base64");
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    writeFileSync(temp, box.encrypt(key), { encoding: "utf8", mode: 0o600 });
    renameSync(temp, file);
    // 读回来确认真的能解开再用。
    return box.decrypt(readFileSync(file, "utf8").trim()) === key ? key : null;
  } catch {
    logger.warn("[ecom-seal-key] 密钥保存失败，对话 Key 不加密");
    return null;
  }
}

/** 只在第一次需要时取一次；没取到下次再试。 */
export function createConfigSealKeyReader(load: () => string | null): () => string | null {
  let cached: string | null = null;
  return () => (cached ??= load());
}
