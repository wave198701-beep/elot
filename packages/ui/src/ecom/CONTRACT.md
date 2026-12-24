# ecom-ui

EcomPilot 放在 ui 包里的接入点（Modified by EcomPilot：新增目录）。ZCode 的界面文件只从 `@/ecom/index.js` 引用。

意图：EcomPilot 对界面的行为改动尽量收拢到这里，ZCode 原文件里只留最小的条件判断。

不变量：

- `useAccountLoginAvailability` 读宿主 `oauthService.getProviders()`，有任何启用的 provider 即为 true；读取失败按 true 处理（保持 ZCode 原行为）。
- 调用方只在结果明确为 false 时隐藏登录入口（`Root.tsx` 的 `onLogin`、左下角菜单、设置页"分享管理"）。
- `CODING_PLAN_UI_ENABLED`（M0-5）来自 `@zcode/shared` 的 `ZCODE_SERVICES_ENABLED`（构建期注入，品牌关闭 ZCode 服务时为 false）。为 false 时：升级按钮组件 `CodingPlanEntryButton` 不渲染、`openCodingPlanUpgrade` 不打开、会话额度横幅不显示且不阻止发送、套餐折扣不读取、模型设置不显示"预置"分组、用量页只留本地用量、左下角菜单没有"升级"、"没有可用模型"提示不提编程套餐。
- 单测、web 构建没有注入时按 true，保持 ZCode 原行为；`shouldShowCodingPlanQuotaBanner` / `shouldCodingPlanQuotaBlockSubmit` 可传入开关做测试。
- `DEVELOPER_SURFACES_UI_ENABLED`（M0-6）来自 `@zcode/shared` 的 `ECOM_DEVELOPER_SURFACES_ENABLED`（品牌 `developerSurfaces.enabled`，构建期注入，未注入时为 true）。为 false 时隐藏程序员界面入口。只影响界面，不读它的 Agent 工具不受影响。
- `ECOM_SUGGESTED_PROMPTS`（M0-6）由 `pnpm brand:apply` 从 `branding/suggested-prompts.json` 生成，不要手改；不为空时替换首页推荐问题。
- `useEcomProactiveSuggestionsDefault()`（M0-6）：首次读到设置且"主动任务推荐"从未设置过时写入 true；`shouldSeedEcomProactiveSuggestions` 是它的判定函数。
- `EcomStartGuide`：完成情况只看真实状态（Key、店铺登录、采集成功且有日报），不自己记进度；首页用 `compact` 一行样式，不能把输入框挤出 1366×768 的屏幕。
