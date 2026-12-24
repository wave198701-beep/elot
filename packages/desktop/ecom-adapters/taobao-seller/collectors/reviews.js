// 卖家后台评价管理：按「好评 / 中评 / 差评」标记找出每一条评价，读评价原文、评价结果、商品和日期。
// 买家昵称、头像、追评图片一律不读（类名带 nick / buyer / user / avatar 的元素整块跳过）。
// 页面结构没有在真店铺上核对过：认不出时返回 no_items_found，请把评价页地址换成你店里评价管理页的地址再试。
(async () => {
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);
  const PRIVATE = /nick|buyer|user|avatar|head-?img/i;
  const RATING = /^(好评|中评|差评)$/;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const bjDate = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const isPrivate = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      if (PRIVATE.test(typeof e.className === "string" ? e.className : "")) return true;
    }
    return false;
  };
  const ownText = (el) =>
    [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent)
      .join("")
      .replace(/\s+/g, " ")
      .trim();
  const text = (el) => {
    const parts = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (SKIP.has(node.parentElement?.tagName ?? "") || isPrivate(node.parentElement)) continue;
      parts.push(node.nodeValue);
    }
    return parts.join(" ").replace(/\s+/g, " ").trim();
  };

  if (
    document.querySelector('iframe[src*="login"], form[action*="login"]') &&
    !/评价/.test(document.body.innerText)
  ) {
    return { reason: "auth_required", message: "卖家后台需要重新登录" };
  }
  const markers = () =>
    [...document.querySelectorAll("body *")].filter((el) => RATING.test(ownText(el)));
  for (let i = 0; i < 30 && markers().length === 0; i += 1) await sleep(200);
  const found = markers();
  if (found.length === 0) {
    return {
      reason: "no_items_found",
      message: "页面上没有找到好评 / 中评 / 差评标记，可能不是评价管理页",
    };
  }

  // 每个标记往上找：最大的、只含这一个标记的祖先就是这一条评价。
  const rows = new Set();
  for (const marker of found) {
    let row = marker;
    for (let e = marker.parentElement; e && e !== document.body; e = e.parentElement) {
      if (found.filter((m) => e.contains(m)).length > 1) break;
      row = e;
    }
    rows.add(row);
  }

  const DATE = /(20\d{2})[-./年](\d{1,2})[-./月](\d{1,2})/;
  const CHROME = /^(好评|中评|差评|回复|解释|追评|举报|查看|详情|商品|宝贝|评价|\d.*)$/;
  const items = [];
  for (const row of rows) {
    const rating = ownText(
      [...row.querySelectorAll("*")].find((el) => RATING.test(ownText(el))) ?? row,
    );
    const link = row.querySelector('a[href*="item.htm"], a[href*="id="]');
    const idMatch = link ? /[?&]id=(\d{5,20})/.exec(link.getAttribute("href") ?? "") : null;
    const itemTitle = link && !isPrivate(link) ? text(link).slice(0, 100) : "";
    const all = text(row);
    const d = DATE.exec(all);
    const date = d ? `${d[1]}-${d[2].padStart(2, "0")}-${d[3].padStart(2, "0")}` : bjDate();
    // 评价原文：行里最长的一段自己的文字（去掉按钮、日期、商品标题、买家信息）。
    let content = "";
    for (const el of row.querySelectorAll("*")) {
      if (isPrivate(el) || (link && link.contains(el))) continue;
      const t = ownText(el);
      if (t.length < 2 || CHROME.test(t) || DATE.test(t)) continue;
      if (t.length > content.length) content = t;
    }
    if (!content) continue;
    const reviewId = row.getAttribute("data-id") || row.getAttribute("data-rate-id") || undefined;
    items.push({
      date,
      content: content.slice(0, 500),
      rating,
      ...(idMatch ? { itemId: idMatch[1] } : {}),
      ...(itemTitle ? { itemTitle } : {}),
      ...(reviewId && /^[\w-]{1,60}$/.test(reviewId) ? { reviewId } : {}),
    });
    if (items.length >= 100) break;
  }
  if (items.length === 0)
    return { reason: "no_items_found", message: "找到了评价标记，但读不出评价原文" };
  return { items };
})();
