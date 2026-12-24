// EcomPilot：放在 ui 包里的接入点。
export { useAccountLoginAvailability } from "./useAccountLoginAvailability.js";
export {
  CODING_PLAN_UI_ENABLED,
  shouldCodingPlanQuotaBlockSubmit,
  shouldShowCodingPlanQuotaBanner,
} from "./codingPlanVisibility.js";
export type { AccountLoginAvailability } from "./contract.js";
export { DEVELOPER_SURFACES_UI_ENABLED } from "./developerSurfaces.js";
export { officialPluginText } from "./officialPluginText.js";
export { ECOM_SUGGESTED_PROMPTS } from "./suggestedPrompts.generated.js";
export {
  shouldSeedEcomProactiveSuggestions,
  useEcomProactiveSuggestionsDefault,
} from "./useEcomProactiveSuggestionsDefault.js";
export { EcomBrandMark, EcomBrandWordmark } from "./EcomBrandMark.js";
export { EcomWorkbench } from "./EcomWorkbench.js";
export { ECOM_WORKBENCH } from "./workbench.generated.js";
export type { EcomWorkbenchItem } from "./workbenchTypes.js";
export { ECOM_SHOPS_MAIN_VIEW, EcomShopsNavButton } from "./EcomShopsNavButton.js";
export { EcomShopsPage } from "./EcomShopsPage.js";
export { ecomShopsText } from "./shopsText.js";
export { openEcomModelCenter } from "./ecomSection.js";
