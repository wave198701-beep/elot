// EcomPilot：放在 @zcode/shared 里的接入点，由 shared/src/index.ts 整体导出。
export { ECOM_REAL_HOME_ENV_KEY, isolateEcomHomeEnv, restoreEcomRealHomeEnv } from "./homeIsolation.js";
export type { EcomHomeEnvRestorer } from "./contract.js";
