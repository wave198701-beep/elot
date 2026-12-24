// 登录状态判定：只看店铺窗口当前停在哪个地址，不读账号、不读 Cookie 内容、不碰登录表单。
// 规则按平台写在这里；地址未经真实账号逐一验证，平台改版时改这里并补测试。
import type { Platform } from "./platform.js";
import type { ShopLoginState } from "./shop.js";

export type LoginPageKind = "login_page" | "logged_in_page" | "unknown";

interface LoginRule {
  /** 这些主机上的任何页面都是登录页。 */
  loginHosts: readonly string[];
  /** 卖家后台主机：路径里不含 login 时说明已登录进后台；含 login（如 /login、/custom/login.htm）仍是登录页。 */
  backendHosts: readonly string[];
}

/** 后台主机上的登录页：路径里出现 login（大小写不限）。实测：未登录打开生意参谋会停在 sycm.taobao.com/custom/login.htm。 */
const LOGIN_PATH = /login/i;

const TAOBAO_RULE: LoginRule = {
  loginHosts: [
    "login.taobao.com",
    "loginmyseller.taobao.com",
    "havanalogin.taobao.com",
    "login.tmall.com",
  ],
  // 只放未登录时一定会跳走的后台主机。work.taobao.com 是公开介绍页（登录页上「关于千牛」的链接），不能算。
  backendHosts: ["myseller.taobao.com", "sycm.taobao.com"],
};

export const LOGIN_RULES: Record<Platform, LoginRule> = {
  taobao: TAOBAO_RULE,
  tmall: TAOBAO_RULE,
  pinduoduo: { loginHosts: [], backendHosts: ["mms.pinduoduo.com"] },
  douyin: { loginHosts: [], backendHosts: ["fxg.jinritemai.com"] },
  jd: { loginHosts: ["passport.jd.com", "passport.shop.jd.com"], backendHosts: ["shop.jd.com"] },
  other: { loginHosts: [], backendHosts: [] },
};

/** 地址是登录页、已登录的后台页，还是看不出来（其他网站、空白页、非网页协议）。 */
export function classifyLoginUrl(platform: Platform, url: string): LoginPageKind {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "unknown";
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "unknown";
  const host = parsed.hostname.toLowerCase();
  const rule = LOGIN_RULES[platform];
  if (rule.loginHosts.includes(host)) return "login_page";
  if (rule.backendHosts.includes(host)) {
    return LOGIN_PATH.test(parsed.pathname) ? "login_page" : "logged_in_page";
  }
  return "unknown";
}

/**
 * 根据一次观察（窗口停在某个地址）算出新的登录状态；状态没变时返回 null（不写库）。
 * - 登录页：之前是已登录 → 登录已过期（需要提醒）；否则 → 未登录。
 * - 后台页：已登录，记下时间。
 * - 看不出来：不改。
 */
export function nextLoginState(
  previous: ShopLoginState,
  platform: Platform,
  url: string,
  at: string,
): ShopLoginState | null {
  const kind = classifyLoginUrl(platform, url);
  if (kind === "unknown") return null;
  if (kind === "logged_in_page") {
    if (previous.status === "logged_in") return null;
    return { ...previous, status: "logged_in", checkedAt: at, lastLoginAt: at, detail: "" };
  }
  const status =
    previous.status === "logged_in" || previous.status === "expired" ? "expired" : "logged_out";
  if (previous.status === status) return null;
  return {
    ...previous,
    status,
    checkedAt: at,
    detail: status === "expired" ? "跳转到了登录页" : "停在登录页，等待登录",
  };
}
