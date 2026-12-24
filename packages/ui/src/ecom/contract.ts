/**
 * ecom-ui 模块契约。
 * - useAccountLoginAvailability：宿主是否启用了任何账号登录方式。
 *   true = 有；false = 没有（EcomPilot 关闭智谱登录时），界面应隐藏登录入口；null = 还没读到。
 */
export type AccountLoginAvailability = boolean | null;
