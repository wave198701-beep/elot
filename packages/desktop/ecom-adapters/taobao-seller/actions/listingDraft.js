// 发布商品页：填标题和价格（fill）、点「保存草稿」（submit）、确认保存成功（verify）。不点「发布」。
// 参数（__ecomAction.params）：title、price。只点 __ecomAction.finalButtons 里写明的按钮，页面上必须正好 1 个。
// 页面结构没有在真店铺上核对过（真发布页要先选类目）；本机假后台页面见 test/fixtures/fake-shop/。
(async () => {
  const { mode, params, finalButtons } = __ecomAction;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const squash = (s) => String(s ?? "").replace(/\s+/g, "");
  const label = (el) => squash(el.innerText ?? el.textContent ?? el.value ?? "");
  const bodyText = () => document.body?.innerText ?? document.body?.textContent ?? "";

  if (
    document.querySelector('form[action*="login"], iframe[src*="login"]') &&
    !/宝贝|商品/.test(bodyText())
  ) {
    return { ok: false, needsHuman: true, message: "卖家后台需要重新登录" };
  }
  if (
    document.querySelector('iframe[src*="captcha"], .nc-container') ||
    /滑块|拖动.*验证|安全验证/.test(bodyText())
  ) {
    return { ok: false, needsHuman: true, message: "页面出现验证码，请在店铺窗口里自己完成" };
  }

  // 按标签文字找输入框：标签元素自己的文字匹配，再在它所在的那一格里找 input。
  const ownText = (el) =>
    squash(
      [...el.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent)
        .join(""),
    );
  const inputFor = (re, fallback) => {
    for (const el of document.querySelectorAll("label, span, div, th, td, dt")) {
      if (!re.test(ownText(el).replace(/[*：:]/g, ""))) continue;
      for (let box = el; box && box !== document.body; box = box.parentElement) {
        const input = box.querySelector(
          'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea',
        );
        if (input) return input;
      }
    }
    return document.querySelector(fallback);
  };
  const titleInput = () => inputFor(/^(宝贝标题|商品标题|标题)$/, 'input[name*="title" i]');
  const priceInput = () =>
    inputFor(/^(一口价|价格|销售价|售价)(（元）|\(元\))?$/, 'input[name*="price" i]');
  for (let i = 0; i < 25 && !titleInput(); i += 1) await sleep(200);

  if (mode === "fill") {
    const title = titleInput();
    const price = priceInput();
    if (!title)
      return {
        ok: false,
        needsHuman: true,
        message: "页面上找不到标题输入框（真发布页要先选好类目）",
      };
    if (!price) return { ok: false, needsHuman: true, message: "页面上找不到价格输入框" };
    const set = (el, value) => {
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.dispatchEvent(new Event("blur", { bubbles: true }));
    };
    set(title, params.title);
    set(price, params.price);
    await sleep(300);
    return {
      ok: true,
      message: "已填好标题和价格",
      readBack: { title: titleInput()?.value ?? "", price: priceInput()?.value ?? "" },
    };
  }

  if (mode === "submit") {
    if (squash(titleInput()?.value) !== squash(params.title))
      return { ok: false, message: "标题和批准的不一样，停下" };
    const buttons = [
      ...document.querySelectorAll(
        'button, a, [role=button], input[type="submit"], input[type="button"]',
      ),
    ].filter((b) => finalButtons.includes(label(b)));
    if (buttons.length !== 1)
      return {
        ok: false,
        message: `找到 ${buttons.length} 个「保存草稿」按钮，不确定点哪个，停下`,
      };
    if (buttons[0].disabled) return { ok: false, message: "保存草稿按钮是灰的" };
    buttons[0].click();
    return { ok: true, message: `已点「${label(buttons[0])}」` };
  }

  for (let i = 0; i < 25; i += 1) {
    if (/保存成功|已保存|草稿已保存/.test(bodyText()))
      return { ok: true, message: "页面提示草稿已保存" };
    await sleep(200);
  }
  return { ok: false, message: "点了保存草稿，但没看到保存成功的提示，请到后台草稿箱确认" };
})();
