// EcomPilot：主进程最早执行的隔离步骤（ecom/index.ts 的第一个 import；不依赖 services）。
//
// 1. 数据目录：没有显式 ZCODE_DATA_BASE_DIR 时设为 <系统应用数据目录>/EcomPilot（用真实主目录计算）。
// 2. 主目录：HOME / USERPROFILE 换成数据目录，子进程继承。ZCode 写死在 `~/.zcode` 的文件
//    （Agent 会话库、插件缓存、cli 配置、setting.json……）因此全部落进 EcomPilot 自己的 `.zcode`，
//    不再和本机的官方 ZCode 共用。Bash 工具和终端会还原真实主目录（@zcode/shared 的 ecom/homeIsolation.ts）。
// 3. Electron 应用名：没有显式 ZCODE_DESKTOP_APPLICATION_NAME 时用品牌显示名，单实例锁因此与官方 ZCode 分开；
//    userData 目录单独固定为改名前的 %APPDATA%\EcomPilot（2026-12-19 改名「波动数字电商」后数据和登录不搬家）。
// 4. 默认身份：首次启动时把品牌默认指令写进隔离主目录的 .zcode/AGENTS.md（"个性化"指令），已存在不覆盖。
import { homedir } from "node:os";
import { join } from "node:path";
import { app } from "electron";
import { isolateEcomHomeEnv, ZCODE_PRODUCT_FLAVOR } from "@zcode/shared";
import { resolveEcomApplicationName, resolveEcomUserDataName } from "./applicationName.js";
import { resolveEcomDataBaseDir } from "./dataBaseDirPath.js";
import { seedEcomDefaultInstructions } from "./defaultInstructions.js";

/** 本模块设置的数据目录；为 null 表示沿用了环境里已有的值。dataBaseDirBootstrap 据此调用 setDataBaseDir。 */
export let ecomAssignedDataBaseDir: string | null = null;

const realHome = homedir();
ecomAssignedDataBaseDir = resolveEcomDataBaseDir(process.env, process.platform, realHome);
if (ecomAssignedDataBaseDir) process.env.ZCODE_DATA_BASE_DIR = ecomAssignedDataBaseDir;

// Chromium 的系统目录（appData、home、文档等）在第一次查询时计算并缓存，Windows 上会读 USERPROFILE。
// 换主目录之前先按真实环境查一遍，否则之后 app.getPath("appData") 直接失败。
const electronApp = app as unknown as { getPath?: (name: string) => string } | undefined;
for (const name of ["home", "appData", "temp", "desktop", "documents", "downloads"]) {
  try {
    electronApp?.getPath?.(name);
  } catch {
    // 个别目录在某些系统上不存在，不影响其他目录。
  }
}

const dataBaseDir = process.env.ZCODE_DATA_BASE_DIR?.trim();
if (dataBaseDir) {
  isolateEcomHomeEnv(process.env, dataBaseDir, process.platform);
  // 4. 默认身份（M0-6）：只在主目录已隔离时写入，不碰真实主目录。
  seedEcomDefaultInstructions(process.env.HOME ?? process.env.USERPROFILE);
}

if (!process.env.ZCODE_DESKTOP_APPLICATION_NAME?.trim()) {
  const isPackaged = (app as unknown as { isPackaged?: boolean } | undefined)?.isPackaged === true;
  process.env.ZCODE_DESKTOP_APPLICATION_NAME = resolveEcomApplicationName(
    isPackaged,
    ZCODE_PRODUCT_FLAVOR,
  );
  let appData: string | undefined;
  try {
    appData = electronApp?.getPath?.("appData");
  } catch {
    appData = undefined;
  }
  if (
    appData &&
    !process.env.ZCODE_DESKTOP_USER_DATA_DIR?.trim() &&
    !process.env.ZCODE_DESKTOP_USE_ELECTRON_DEFAULT_USER_DATA?.trim()
  ) {
    process.env.ZCODE_DESKTOP_USER_DATA_DIR = join(
      appData,
      resolveEcomUserDataName(isPackaged, ZCODE_PRODUCT_FLAVOR),
    );
  }
}
