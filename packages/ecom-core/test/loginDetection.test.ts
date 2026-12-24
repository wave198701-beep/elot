// EcomPilot M1-4：登录状态判定（只看地址）。
import { describe, expect, it } from "vitest";
import { classifyLoginUrl, nextLoginState, type ShopLoginState } from "../src/index.js";

const AT = "2026-12-14T10:00:00.000Z";
const base: ShopLoginState = {
  shopId: "shop_aaaaaaaaaa",
  status: "unknown",
  checkedAt: null,
  lastLoginAt: null,
  detail: "",
};

describe("classifyLoginUrl", () => {
  it("淘宝/天猫：登录页、千牛后台、其他网站", () => {
    expect(
      classifyLoginUrl(
        "taobao",
        "https://loginmyseller.taobao.com/?from=taobaoindex&redirect_url=https%3A%2F%2Fmyseller.taobao.com%2F",
      ),
    ).toBe("login_page");
    expect(classifyLoginUrl("tmall", "https://login.taobao.com/member/login.jhtml")).toBe(
      "login_page",
    );
    expect(classifyLoginUrl("taobao", "https://myseller.taobao.com/home.htm")).toBe(
      "logged_in_page",
    );
    expect(classifyLoginUrl("taobao", "https://sycm.taobao.com/portal/home.htm")).toBe(
      "logged_in_page",
    );
    expect(classifyLoginUrl("taobao", "https://www.taobao.com/")).toBe("unknown");
  });

  it("拼多多/抖店按路径区分登录页，京东按主机", () => {
    expect(classifyLoginUrl("pinduoduo", "https://mms.pinduoduo.com/login/?redirectUrl=x")).toBe(
      "login_page",
    );
    expect(classifyLoginUrl("pinduoduo", "https://mms.pinduoduo.com/home/")).toBe("logged_in_page");
    expect(classifyLoginUrl("douyin", "https://fxg.jinritemai.com/login/common")).toBe(
      "login_page",
    );
    expect(classifyLoginUrl("douyin", "https://fxg.jinritemai.com/ffa/mshop/homepage/index")).toBe(
      "logged_in_page",
    );
    expect(classifyLoginUrl("jd", "https://passport.shop.jd.com/login/index.action")).toBe(
      "login_page",
    );
    expect(classifyLoginUrl("jd", "https://shop.jd.com/jdm/home")).toBe("logged_in_page");
  });

  it("实测（2026-12-14，未登录）：后台主机上的登录页不能当成已登录；公开介绍页不算后台", () => {
    expect(
      classifyLoginUrl(
        "taobao",
        "https://sycm.taobao.com/custom/login.htm?_target=http://sycm.taobao.com/",
      ),
    ).toBe("login_page");
    expect(classifyLoginUrl("tmall", "https://sycm.taobao.com/custom/LOGIN.htm")).toBe(
      "login_page",
    );
    expect(classifyLoginUrl("taobao", "https://work.taobao.com/")).toBe("unknown");
    expect(classifyLoginUrl("taobao", "https://qn.taobao.com/")).toBe("unknown");
    expect(classifyLoginUrl("taobao", "chrome-error://chromewebdata/")).toBe("unknown");
  });

  it("冒充主机、非网页协议、坏地址、其他平台都看不出来", () => {
    expect(classifyLoginUrl("taobao", "https://myseller.taobao.com.evil.com/")).toBe("unknown");
    expect(classifyLoginUrl("taobao", "https://evilmyseller.taobao.com/")).toBe("unknown");
    expect(classifyLoginUrl("taobao", "about:blank")).toBe("unknown");
    expect(classifyLoginUrl("taobao", "not a url")).toBe("unknown");
    expect(classifyLoginUrl("other", "https://myseller.taobao.com/")).toBe("unknown");
  });
});

describe("nextLoginState", () => {
  it("第一次停在登录页 → 未登录；登录后 → 已登录并记时间", () => {
    const out = nextLoginState(base, "taobao", "https://loginmyseller.taobao.com/", AT);
    expect(out).toMatchObject({ status: "logged_out", checkedAt: AT });
    const inNow = nextLoginState(out!, "taobao", "https://myseller.taobao.com/", AT);
    expect(inNow).toMatchObject({ status: "logged_in", lastLoginAt: AT, detail: "" });
  });

  it("已登录后被跳到登录页 → 登录已过期（之后再停在登录页不重复变化）", () => {
    const loggedIn = { ...base, status: "logged_in" as const, lastLoginAt: AT };
    const expired = nextLoginState(loggedIn, "taobao", "https://login.taobao.com/", AT);
    expect(expired).toMatchObject({ status: "expired", detail: "跳转到了登录页", lastLoginAt: AT });
    expect(nextLoginState(expired!, "taobao", "https://login.taobao.com/", AT)).toBeNull();
  });

  it("状态没变或看不出来时返回 null（不写库）", () => {
    const loggedIn = { ...base, status: "logged_in" as const };
    expect(nextLoginState(loggedIn, "taobao", "https://myseller.taobao.com/x", AT)).toBeNull();
    expect(nextLoginState(base, "taobao", "https://www.baidu.com/", AT)).toBeNull();
  });
});
