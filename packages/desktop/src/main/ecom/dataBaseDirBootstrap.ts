// EcomPilot：数据目录与官方 ZCode 分开。
//
// 必须是主进程入口的第一个 import：services/src/paths.ts 在模块加载时就读取
// ZCODE_DATA_BASE_DIR，晚于它设置就不生效。这里只改上层目录，`.zcode` 目录名
// 保持不变（93 个文件引用它，改名违背"底座少改"）。
//
// 规则：环境里已经设置了 ZCODE_DATA_BASE_DIR（开发脚本、测试、用户显式指定）就不动；
// 否则设为 <系统应用数据目录>/<dataBaseDirName>，例如 Windows 上的
// %APPDATA%\EcomPilot，实际数据落在 %APPDATA%\EcomPilot\.zcode\。
// 子进程（host、Agent）通过 desktopRuntimeEnv 继承这个值。
// 计算和写入 process.env 已移到 homeIsolationBootstrap.ts（必须先于主目录替换，用真实主目录计算）。
import { setDataBaseDir } from "@zcode/services/node";
import { resolveEcomDataBaseDir } from "./dataBaseDirPath.js";
import { ecomAssignedDataBaseDir } from "./homeIsolationBootstrap.js";

export { resolveEcomDataBaseDir };

if (ecomAssignedDataBaseDir) {
  // 打包器会把 services 拆成共享 chunk 并先于本模块求值，paths.ts 在加载时读取的环境变量因此是空的。
  // setDataBaseDir 的优先级最高，且在调用时生效，所以这里再显式设置一次。
  setDataBaseDir(ecomAssignedDataBaseDir);
}
