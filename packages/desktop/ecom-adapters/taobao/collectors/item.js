// 淘宝/天猫商品详情：商品 ID 来自地址的 id 参数；标题、价格、销量、店铺名按页面上的文字和常见类名通用地找。
(async () => {
  const bjDate = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  // 逐个文字节点用空格拼起来：相邻元素的文字（如价格「129」「.90」和销量「1万+人付款」）不会粘在一起。
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);
  const text = (el) => {
    if (!el) return "";
    const parts = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!SKIP.has(node.parentElement?.tagName ?? "")) parts.push(node.nodeValue);
    }
    return parts.join(" ").replace(/\s+/g, " ").trim();
  };
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const itemId = new URL(location.href).searchParams.get("id");
  if (!itemId || !/^\d{5,20}$/.test(itemId)) {
    return { reason: "page_not_matched", message: "地址里没有商品 ID" };
  }
  const titleEl = () =>
    document.querySelector('[class*="mainTitle" i], [class*="ItemTitle" i], [class*="tb-main-title" i], h1');
  for (let i = 0; i < 25 && !text(titleEl()); i += 1) await sleep(200);

  const cleanDocTitle = (t) =>
    t.replace(/\s*[-–—_|]\s*(淘宝网|tmall\.com天猫|天猫\s*Tmall\.com|天猫|淘宝).*$/i, "").trim();
  const title = (text(titleEl()) || cleanDocTitle(document.title || "")).slice(0, 500);
  if (title.length < 2) return { reason: "no_items_found", message: "页面上没有找到商品标题" };

  const parsePrice = (value) => {
    const m = /[¥￥]?\s*(\d+)\s*(?:(\.)\s*(\d{1,2}))?/.exec(value);
    if (!m) return undefined;
    const n = Number(`${m[1]}${m[3] ? `.${m[3]}` : ""}`);
    return Number.isFinite(n) ? n : undefined;
  };
  // 价格：优先「券后/到手」高亮价，其次第一个带价格类名的元素。
  const priceEls = [
    ...document.querySelectorAll('[class*="highlightPrice" i] [class*="text" i], [class*="highlightPrice" i]'),
    ...document.querySelectorAll('[class*="priceText" i], [class*="tm-price" i], [class*="tb-rmb-num" i], [class*="price" i]'),
  ];
  let price;
  for (const el of priceEls) {
    const t = text(el);
    if (!/\d/.test(t) || t.length > 40) continue;
    price = parsePrice(t);
    if (price !== undefined) break;
  }

  const body = text(document.body);
  const salesMatch = /(?:已售|月销量?|销量)\s*(\d+(?:\.\d+)?)\s*(万)?\s*\+?/.exec(body);
  const salesText = salesMatch ? salesMatch[0].replace(/\s+/g, "").slice(0, 40) : undefined;
  const salesMin = salesMatch ? Math.floor(Number(salesMatch[1]) * (salesMatch[2] ? 10000 : 1)) : undefined;

  const shopEl = document.querySelector('[class*="shopName" i], [class*="ShopHeader" i] [class*="name" i], .tb-shop-name, .slogo-shopname');
  const shopName = text(shopEl).slice(0, 60) || undefined;

  return {
    date: bjDate(),
    itemId,
    title,
    price,
    salesText,
    salesMin: Number.isFinite(salesMin) ? salesMin : undefined,
    shopName,
    from: "detail",
  };
})();
