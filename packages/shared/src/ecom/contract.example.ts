/**
 * ecom-shared 标准调用示例：给用户工具的子进程准备环境时还原真实主目录。
 */
import { restoreEcomRealHomeEnv } from "./index.js";

export function exampleUserToolEnv(processEnv: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const childEnv = { ...processEnv };
  // 先拷贝再还原，不要改 process.env 本身：EcomPilot 自己的进程必须继续使用隔离后的主目录。
  restoreEcomRealHomeEnv(childEnv, processEnv, process.platform);
  return childEnv;
}
