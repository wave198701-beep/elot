// 评价管理页：给一条评价填回复（fill）、点提交（submit）、确认回复已经显示（verify）。
// 参数（__ecomAction.params）：reviewId（有就用）、content（评价原文，找这一条用）、reply（批准的回复）。
// 只点 __ecomAction.finalButtons 里写明的按钮，而且在回复框所在的区域里必须正好找到 1 个，否则停下。
// 页面结构没有在真店铺上核对过；本机假后台页面见 test/fixtures/fake-shop/。
(async () => {
  const { mode, params, finalButtons } = __ecomAction;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const squash = (s) => String(s ?? "").replace(/\s+/g, "");
  const label = (el) => squash(el.innerText ?? el.textContent ?? el.value ?? "");
  const bodyText = () => document.body?.innerText ?? document.body?.textContent ?? "";

  if (
    document.querySelector('form[action*="login"], iframe[src*="login"]') &&
    !/评价/.test(bodyText())
  ) {
    return { ok: false, needsHuman: true, message: "卖家后台需要重新登录" };
  }
  if (
    document.querySelector('iframe[src*="captcha"], [id*="nc_"][id*="wrapper"], .nc-container') ||
    /滑块|拖动.*验证|安全验证/.test(bodyText())
  ) {
    return { ok: false, needsHuman: true, message: "页面出现验证码，请在店铺窗口里自己完成" };
  }

  const snippet = squash(params.content).slice(0, 30);
  const OPENER = /^(回复|解释|回复评价|添加解释)$/;
  const findRow = () => {
    if (params.reviewId) {
      const byId = [...document.querySelectorAll("[data-id], [data-rate-id]")].find(
        (el) =>
          el.getAttribute("data-id") === params.reviewId ||
          el.getAttribute("data-rate-id") === params.reviewId,
      );
      if (byId) return byId;
    }
    if (!snippet) return null;
    // 含这段评价原文、又有「回复」按钮的最小的元素。
    const hits = [...document.querySelectorAll("body *")].filter(
      (el) =>
        squash(el.textContent).includes(snippet) &&
        [...el.querySelectorAll("button, a, [role=button]")].some((b) => OPENER.test(label(b))),
    );
    return hits.find((el) => !hits.some((other) => other !== el && el.contains(other))) ?? null;
  };
  let row = null;
  for (let i = 0; i < 25 && !(row = findRow()); i += 1) await sleep(200);
  if (!row)
    return {
      ok: false,
      needsHuman: true,
      message: "页面上找不到这条评价（可能翻页了或页面结构不一样）",
    };

  const box = () =>
    row.querySelector("textarea") ??
    document.querySelector('[role="dialog"] textarea, .next-dialog textarea, .dialog textarea');
  const scope = () => box()?.closest('form, [role="dialog"], .next-dialog, .dialog') ?? row;

  if (mode === "fill") {
    if (/(掌柜|商家|卖家)(回复|解释)[:：]/.test(row.textContent ?? "")) {
      return { ok: false, message: "这条评价已经回复过了" };
    }
    if (!box()) {
      const opener = [...row.querySelectorAll("button, a, [role=button]")].find((b) =>
        OPENER.test(label(b)),
      );
      opener?.click();
      for (let i = 0; i < 15 && !box(); i += 1) await sleep(200);
    }
    const el = box();
    if (!el) return { ok: false, message: "没有出现回复框" };
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    el.focus();
    setter.call(el, params.reply);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(300);
    return { ok: true, message: "已填好回复", readBack: { reply: box()?.value ?? "" } };
  }

  if (mode === "submit") {
    const el = box();
    if (!el) return { ok: false, message: "回复框不见了" };
    if (squash(el.value) !== squash(params.reply))
      return { ok: false, message: "回复框里的内容和批准的不一样，停下" };
    const buttons = [
      ...scope().querySelectorAll('button, a, [role=button], input[type="submit"]'),
    ].filter((b) => finalButtons.includes(label(b)));
    if (buttons.length !== 1)
      return { ok: false, message: `找到 ${buttons.length} 个提交按钮，不确定点哪个，停下` };
    if (buttons[0].disabled) return { ok: false, message: "提交按钮是灰的" };
    buttons[0].click();
    return { ok: true, message: `已点「${label(buttons[0])}」` };
  }

  // verify：回复出现在这条评价里，或页面提示成功。
  const want = squash(params.reply).slice(0, 20);
  for (let i = 0; i < 25; i += 1) {
    const current = findRow() ?? row;
    const shown =
      squash(current.textContent).includes(want) && !current.querySelector("textarea")?.value;
    if (shown || /回复成功|提交成功|发表成功/.test(bodyText()))
      return { ok: true, message: "回复已经显示在评价下面" };
    await sleep(200);
  }
  return { ok: false, message: "点了提交，但页面上没看到回复，请到后台确认" };
})();
