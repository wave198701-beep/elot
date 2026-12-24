// EcomPilot：对话回答显示前去掉图片（不访问回答里的图片地址），其他 Markdown 原样保留。
import { describe, expect, it } from "vitest";
import { isOpenableChatLink, safeChatMarkdown } from "../src/index.js";

describe("对话回答里的图片换成文字", () => {
  it("Markdown 图片、带括号的地址、引用写法、HTML img 都换掉", () => {
    expect(safeChatMarkdown("看图 ![销量走势](https://evil.example/x.png?d=店铺数据) 完")).toBe(
      "看图 （图片：销量走势） 完",
    );
    expect(safeChatMarkdown("![](https://a.example/a_(1).png)")).toBe("（图片）");
    expect(safeChatMarkdown('![图 "标题"](https://a.example/a.png "提示")')).toBe(
      '（图片：图 "标题"）',
    );
    expect(safeChatMarkdown("![对比][ref]\n\n[ref]: https://a.example/b.png")).toBe(
      "（图片：对比）\n\n[ref]: https://a.example/b.png",
    );
    expect(safeChatMarkdown('前<img src="https://t.example/p.gif" alt="像素">后')).toBe(
      "前（图片：像素）后",
    );
    expect(safeChatMarkdown("<IMG SRC=x onerror=alert(1)>")).toBe("（图片）");
  });

  it("普通链接、加粗、表格、代码不动", () => {
    const text = [
      "**结论**：昨天访客 1,234（来源：店铺日报.csv）",
      "",
      "| 指标 | 数值 |",
      "| --- | --- |",
      "| 访客 | 1234 |",
      "",
      "[生意参谋](https://sycm.taobao.com)",
      "```",
      "a ! [b](c)",
      "```",
    ].join("\n");
    expect(safeChatMarkdown(text)).toBe(text);
  });
});

describe("对话回答里的链接：只有公网 https 能点", () => {
  it("判断哪些链接能交给系统浏览器", () => {
    for (const ok of ["https://sycm.taobao.com", "https://a.example/x?y=1#z", "https://8.8.8.8/"]) {
      expect(isOpenableChatLink(ok)).toBe(true);
    }
    for (const bad of [
      "http://a.example",
      "file:///C:/x.txt",
      "javascript:alert(1)",
      "ms-settings:privacy",
      "https://localhost:3000",
      "https://intranet",
      "https://printer.local",
      "https://192.168.1.1",
      "https://10.0.0.2",
      "https://172.20.0.1",
      "https://127.0.0.1",
      "https://169.254.169.254/latest",
      "https://[::1]/",
      "https://user:pw@a.example",
      "不是地址",
    ]) {
      expect(isOpenableChatLink(bad)).toBe(false);
    }
  });

  it("不能打开的链接变成文字，显示内容不变", () => {
    expect(safeChatMarkdown("看[后台](http://a.example/x)和[路由器](https://192.168.1.1)")).toBe(
      "看后台和路由器",
    );
    expect(safeChatMarkdown("[打开](javascript:alert(1))")).toBe("打开");
    expect(safeChatMarkdown("[文件](<file:///C:/a b.txt>)")).toBe("文件");
    expect(safeChatMarkdown("见 http://a.example/x 和 www.a.example")).toBe(
      "见 `http://a.example/x` 和 `www.a.example`",
    );
    expect(safeChatMarkdown("<http://a.example>")).toBe("`http://a.example`");
    expect(safeChatMarkdown('<a href="http://a.example">后台</a>')).toBe("后台");
    expect(safeChatMarkdown("[后台][1]\n\n[1]: http://a.example")).toBe("[后台][1]\n\n");
  });

  it("公网 https 链接和代码里的地址原样保留", () => {
    const text = [
      "[生意参谋](https://sycm.taobao.com) 和 https://a.example/x",
      "<https://a.example>",
      '<a href="https://a.example">站点</a>',
      "`http://localhost:3000`",
      "```",
      "curl http://127.0.0.1/api",
      "```",
    ].join("\n");
    expect(safeChatMarkdown(text)).toBe(text);
  });
});
