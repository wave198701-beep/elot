// EcomPilot（ecom-shared 模块）：与官方 ZCode 隔离"主目录"。
//
// ZCode 的 Desktop、Host、Agent 有很多文件固定放在 `<主目录>/.zcode` 下（Agent 会话库
// cli/db/db.sqlite、插件缓存 cli/plugins、cli/config.json、setting.json、技能、命令、工作流……），
// 不跟随 ZCODE_DATA_BASE_DIR。逐个改路径违背"底座少改"，所以 EcomPilot 在主进程最早期把
// HOME / USERPROFILE 换成自己的目录，子进程（Host、Agent）继承，它们算出的 `~/.zcode` 就都落在
// EcomPilot（ecom-shared 模块） 目录里。
//
// 用户真实的主目录记在 ECOM_REAL_HOME_JSON 里。Agent 执行的命令（Bash 工具）和终端需要真实
// 主目录（git、ssh、npm 的配置都在那里），由 restoreEcomRealHomeEnv 还原。MCP 服务不还原：
// 官方插件的 MCP 宿主本身就是 ZCode 代码，拿到真实主目录会写进官方 ZCode 的 ~/.zcode。

export const ECOM_REAL_HOME_ENV_KEY = "ECOM_REAL_HOME_JSON" as const;

type EnvRecord = Record<string, string | undefined>;
type HomeEnvKey = "HOME" | "USERPROFILE";
const HOME_ENV_KEYS: readonly HomeEnvKey[] = ["HOME", "USERPROFILE"];

/** 记录的真实值；null 表示原来没有这个变量。 */
type RealHomeEnv = Partial<Record<HomeEnvKey, string | null>>;

function findKey(env: EnvRecord, key: string, platform: NodeJS.Platform): string | undefined {
  if (platform !== "win32") return key in env ? key : undefined;
  const lower = key.toLowerCase();
  return Object.keys(env).find((candidate) => candidate.toLowerCase() === lower);
}

function setKey(env: EnvRecord, key: string, value: string, platform: NodeJS.Platform): void {
  deleteKey(env, key, platform);
  env[key] = value;
}

function deleteKey(env: EnvRecord, key: string, platform: NodeJS.Platform): void {
  for (;;) {
    const actual = findKey(env, key, platform);
    if (actual === undefined) return;
    delete env[actual];
  }
}

/**
 * 把 env 的主目录换成 sandboxHome，并记下原值。已经隔离过（继承自父进程）时不重复做，
 * 返回 false。只在 EcomPilot 主进程入口调用一次。
 */
export function isolateEcomHomeEnv(
  env: EnvRecord,
  sandboxHome: string,
  platform: NodeJS.Platform,
): boolean {
  if (findKey(env, ECOM_REAL_HOME_ENV_KEY, platform) !== undefined) return false;
  const real: RealHomeEnv = {};
  for (const key of HOME_ENV_KEYS) {
    const actual = findKey(env, key, platform);
    real[key] = actual === undefined ? null : (env[actual] ?? null);
  }
  env[ECOM_REAL_HOME_ENV_KEY] = JSON.stringify(real);
  setKey(env, "HOME", sandboxHome, platform);
  // Windows 上 Node 的 os.homedir() 读 USERPROFILE；其他系统读 HOME。
  if (platform === "win32") setKey(env, "USERPROFILE", sandboxHome, platform);
  return true;
}

function readRealHomeEnv(sourceEnv: EnvRecord, platform: NodeJS.Platform): RealHomeEnv | null {
  const actual = findKey(sourceEnv, ECOM_REAL_HOME_ENV_KEY, platform);
  const raw = actual === undefined ? undefined : sourceEnv[actual];
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const real: RealHomeEnv = {};
    for (const key of HOME_ENV_KEYS) {
      const value = (parsed as Record<string, unknown>)[key];
      if (typeof value === "string" || value === null) real[key] = value;
    }
    return real;
  } catch {
    return null;
  }
}

/**
 * 把 targetEnv 的主目录还原成用户真实的主目录（给 Bash 工具、终端用），并删掉记录变量，
 * 不让它继续往下传。sourceEnv 里没有记录（不是 EcomPilot，或没有隔离）时什么都不做。
 */
export function restoreEcomRealHomeEnv(
  targetEnv: EnvRecord,
  sourceEnv: EnvRecord,
  platform: NodeJS.Platform,
): void {
  const real = readRealHomeEnv(sourceEnv, platform);
  deleteKey(targetEnv, ECOM_REAL_HOME_ENV_KEY, platform);
  if (!real) return;
  for (const key of HOME_ENV_KEYS) {
    if (!(key in real)) continue;
    const value = real[key];
    if (value === null || value === undefined) deleteKey(targetEnv, key, platform);
    else setKey(targetEnv, key, value, platform);
  }
}
