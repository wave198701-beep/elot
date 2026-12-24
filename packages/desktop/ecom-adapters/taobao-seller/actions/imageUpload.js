// 商品编辑页：把一张图放进主图区的空图片位（不覆盖原图）。
// fill：找到主图区和第一个空的图片位，给它的文件框打上 data-ecom-upload 标记（主进程把文件放进去）；主图位都满了就停下。
// check：等这个图片位出现图片，读回多了几张。submit：点提交修改。verify：确认修改成功。
// 参数（__ecomAction.params）：itemId。页面结构没有在真店铺上核对过；本机假后台见 test/fixtures/fake-shop/。
(async () => {
  const { mode, params, finalButtons } = __ecomAction;
  const MARK = "data-ecom-upload";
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
  // 主图区：标签是「宝贝图片 / 主图 / 商品图片」，往上找到含文件框的那一块。
  const area = () => {
    for (const el of document.querySelectorAll("label, span, div, th, td, dt, h3, h4")) {
      if (!/^(宝贝图片|主图|商品主图|商品图片)$/.test(ownText(el).replace(/[*：:]/g, ""))) continue;
      for (let box = el; box && box !== document.body; box = box.parentElement) {
        if (box.querySelector('input[type="file"]')) return box;
      }
    }
    return null;
  };
  for (let i = 0; i < 25 && !area(); i += 1) await sleep(200);
  if (!location.href.includes(params.itemId) && !squash(bodyText()).includes(params.itemId)) {
    return { ok: false, needsHuman: true, message: "页面上看不到这个商品编号，可能打开的不是这个商品" };
  }
  const box = area();
  if (!box) return { ok: false, needsHuman: true, message: "页面上找不到主图区" };
  const images = () => box.querySelectorAll("img").length;

  if (mode === "fill") {
    // 图片位：直接含文件框的元素；空的 = 里面没有图片。
    const slots = [...box.querySelectorAll('input[type="file"]')].map((input) => input.parentElement);
    const empty = slots.find((slot) => slot && !slot.querySelector("img"));
    if (!empty) return { ok: false, message: "主图位都满了，没有空位，没有覆盖原图" };
    const input = empty.querySelector('input[type="file"]');
    document.querySelectorAll(`[${MARK}]`).forEach((el) => el.removeAttribute(MARK));
    input.setAttribute(MARK, "1");
    input.setAttribute("data-ecom-before", String(images()));
    return { ok: true, message: `找到空图片位（现在有 ${images()} 张图）` };
  }

  if (mode === "check") {
    const input = document.querySelector(`[${MARK}]`);
    const before = Number(input?.getAttribute("data-ecom-before") ?? NaN);
    if (!Number.isFinite(before)) return { ok: false, message: "找不到刚才标记的图片位" };
    for (let i = 0; i < 50 && images() <= before; i += 1) await sleep(200);
    if (/上传失败|格式不支持|图片过大|尺寸不符/.test(bodyText())) return { ok: false, message: "页面提示图片没传上" };
    return { ok: true, message: `现在有 ${images()} 张图`, readBack: { added: String(images() - before) } };
  }

  if (mode === "submit") {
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
  return { ok: false, message: "点了提交，但没看到修改成功的提示，请到后台确认图片" };
})();
