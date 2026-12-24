// 电商平台。店铺属于哪个平台，决定登录状态检测和可用的适配器。
import { z } from "zod";

export const PLATFORMS = ["taobao", "tmall", "pinduoduo", "douyin", "jd", "other"] as const;

export const platformSchema = z.enum(PLATFORMS);
export type Platform = z.infer<typeof platformSchema>;

export const PLATFORM_LABELS: Record<Platform, string> = {
  taobao: "淘宝",
  tmall: "天猫",
  pinduoduo: "拼多多",
  douyin: "抖店",
  jd: "京东",
  other: "其他",
};

/**
 * 打开店铺窗口时的起始页（卖家后台首页）。只是起点，登录与跳转都由人在窗口里完成。
 * 这些地址未在真实账号上逐一验证；平台改版时改这里。
 */
export const PLATFORM_HOME_URLS: Record<Platform, string> = {
  taobao: "https://myseller.taobao.com/",
  tmall: "https://myseller.taobao.com/",
  pinduoduo: "https://mms.pinduoduo.com/",
  douyin: "https://fxg.jinritemai.com/",
  jd: "https://shop.jd.com/",
  other: "about:blank",
};
