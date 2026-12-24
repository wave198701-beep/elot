// 商品编辑页：改一口价（fill，读回改前、改后）、点提交修改（submit）、确认修改成功（verify）。
// 参数（__ecomAction.params）：itemId、price（批准的新价格）。
// 页面上要能看到这个商品编号（防止打开的是别的商品）；有多个规格价格的商品不改（一口价改了规格价不会跟着变）。
// 只点 __ecomAction.finalButtons 里写明的按钮，而且页面上必须正好 1 个。页面结构没有在真店铺上核对过；本机假后台见 test/fixtures/fake-shop/。
(async () => {
  const { mode, params, finalButtons } = __ecomAction;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const squash = (s) => String(s ?? "").replace(/\s+/g, "");
  const label = (el) => squash(el.innerText ?? el.textContent ?? el.value ?? "");
  const bodyText = () => document.body?.innerText ?? document.body?.textContent ?? "";

  if (document.querySelector('form[action*="login"], iframe[src*="login"]') && !/宝贝|商品/.test(bodyText())) {
    return { ok: false, needsHuman: true, message: "卖家后台需要重新登录" };
  }
  if (document.querySelector('iframe[src*="captcha"], .nc-container') || /滑块|拖动.*验证|安全验证/.test(bodyText())) {
    return { ok: false, needsHuman: true, message: "页面出现验证码，请在店铺窗口里自己完成" };
  }

  const ownText = (el) =>
    squash([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(""));
  const priceInputs = () => {
    const found = [];
    for (const el of document.querySelectorAll("label, span, div, th, td, dt")) {
      if (!/^(一口价|价格|销售价|售价)(（元）|\(元\))?$/.test(ownText(el).replace(/[*：:]/g, ""))) continue;
      for (let box = el; box && box !== document.body; box = box.parentElement) {
        const input = box.querySelector('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])');
        if (input) {
          if (!found.includes(input)) found.push(input);
          break;
        }
      }
    }
    return found;
  };
  for (let i = 0; i < 25 && priceInputs().length === 0; i += 1) await sleep(200);
  if (!location.href.includes(params.itemId) && !squash(bodyText()).includes(params.itemId)) {
    return { ok: false, needsHuman: true, message: "页面上看不到这个商品编号，可能打开的不是这个商品" };
  }
  const inputs = priceInputs();
  if (inputs.length === 0) return { ok: false, needsHuman: true, message: "页面上找不到价格输入框" };
  if (inputs.length > 1) return { ok: false, needsHuman: true, message: "这个商品有多个价格（规格价），先不支持自动改" };
  const price = inputs[0];

  if (mode === "fill") {
    const before = price.value;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(price, params.price);
    price.dispatchEvent(new Event("input", { bubbles: true }));
    price.dispatchEvent(new Event("change", { bubbles: true }));
    price.dispatchEvent(new Event("blur", { bubbles: true }));
    await sleep(300);
    return { ok: true, message: `价格 ${before} → ${price.value}`, readBack: { price: price.value, before } };
  }

  if (mode === "submit") {
    if (squash(price.value) !== squash(params.price)) return { ok: false, message: "价格框里的数和批准的不一样，停下" };
    const buttons = [...document.querySelectorAll('button, a, [role=button], input[type="submit"], input[type="button"]')].filter((b) =>
      finalButtons.includes(label(b)),
    );
    if (buttons.length !== 1) return { ok: false, message: `找到 ${buttons.length} 个提交按钮，不确定点哪个，停下` };
    if (buttons[0].disabled) return { ok: false, message: "提交按钮是灰的" };
    buttons[0].click();
    return { ok: true, message: `已点「${label(buttons[0])}」` };
  }

  for (let i = 0; i < 25; i += 1) {
    if (/修改成功|提交成功|保存成功|发布成功/.test(bodyText())) return { ok: true, message: "页面提示修改成功" };
    await sleep(200);
  }
  return { ok: false, message: "点了提交，但没看到修改成功的提示，请到后台确认价格" };
})();
