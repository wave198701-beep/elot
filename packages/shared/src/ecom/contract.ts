/**
 * ecom-shared 模块契约。
 * - isolateEcomHomeEnv：EcomPilot 主进程把 HOME（Windows 另加 USERPROFILE）换成自己的数据目录，真实值记进 ECOM_REAL_HOME_JSON。
 * - restoreEcomRealHomeEnv：给用户工具（Bash、终端）的子进程环境还原真实主目录；没有记录时什么都不做。
 */
export type EcomHomeEnvRestorer = (
  targetEnv: NodeJS.ProcessEnv,
  sourceEnv: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
) => void;
