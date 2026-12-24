// EcomPilot：服务开关的副作用入口（ecom/index.ts 引入）。规则见 serviceSwitches.ts。
import { ECOM_BRAND } from "./brand.generated.js";
import { applyEcomServiceSwitches } from "./serviceSwitches.js";

applyEcomServiceSwitches(
  process.env,
  ECOM_BRAND.zcodeServicesEnabled,
  ECOM_BRAND.zcodeServicesOrigin,
);
