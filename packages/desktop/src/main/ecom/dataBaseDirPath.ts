// EcomPilot：数据目录的纯计算（不依赖 services，可以最早被 import）。
import { join } from "node:path";
import { ECOM_BRAND } from "./brand.generated.js";

export function resolveEcomDataBaseDir(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  home: string,
): string | null {
  if (env.ZCODE_DATA_BASE_DIR?.trim()) return null;
  const appData =
    platform === "win32"
      ? env.APPDATA?.trim() || join(home, "AppData", "Roaming")
      : platform === "darwin"
        ? join(home, "Library", "Application Support")
        : env.XDG_CONFIG_HOME?.trim() || join(home, ".config");
  return join(appData, ECOM_BRAND.dataBaseDirName);
}
