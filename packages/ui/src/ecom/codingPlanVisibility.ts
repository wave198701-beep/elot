// EcomPilot（ecom-ui 模块）：智谱 Coding Plan 套餐、额度、购买、支付界面的总开关。
// 来自构建期注入的 ZCODE_SERVICES_ENABLED（branding/brand.json 的 zcodeServices.enabled）。
// false 时：升级按钮、升级弹窗、首页横幅的"升级"、会话额度横幅、套餐折扣、模型设置里的智谱套餐分组、
// 用量页的套餐标签都不显示，也不发起相关请求。代码全部保留，M4 做自有点数计费时改造复用。
import { ZCODE_SERVICES_ENABLED } from "@zcode/shared";

export const CODING_PLAN_UI_ENABLED: boolean = ZCODE_SERVICES_ENABLED;

/** 会话额度横幅是否可以显示：套餐界面关闭时一律不显示。 */
export function shouldShowCodingPlanQuotaBanner(
  bannerVisible: boolean,
  codingPlanUiEnabled: boolean = CODING_PLAN_UI_ENABLED,
): boolean {
  return codingPlanUiEnabled && bannerVisible;
}

/**
 * 额度相关状态是否阻止发送：套餐界面关闭时永远不阻止。
 * （ZCode 当前所有额度横幅的 blocksSubmit 都是 false，这里是双保险。）
 */
export function shouldCodingPlanQuotaBlockSubmit(
  blocksSubmit: boolean,
  codingPlanUiEnabled: boolean = CODING_PLAN_UI_ENABLED,
): boolean {
  return codingPlanUiEnabled && blocksSubmit;
}
