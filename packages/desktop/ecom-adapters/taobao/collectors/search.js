// 淘宝搜索结果：按商品链接（item.taobao.com / detail.tmall.com 的 id 参数）找商品，
// 在链接所在的卡片里读标题、价格、销量、店铺名。只读当前页，不翻页、不点击。
(async () => {
  const MAX_ITEMS = 100;
  const ITEM_HOST = /(^|\.)(item\.taobao\.com|detail\.tmall\.com|detail\.tmall\.hk)$/;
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

  const itemIdOf = (anchor) => {
    try {
      const url = new URL(anchor.getAttribute("href") || "", location.href);
      if (!ITEM_HOST.test(url.hostname)) return null;
      const id = url.searchParams.get("id");
      return id && /^\d{5,20}$/.test(id) ? id : null;
    } catch {
      return null;
    }
  };
  const itemAnchors = () => [...document.querySelectorAll("a[href]")].filter((a) => itemIdOf(a));

  // 页面是异步渲染的：最多等 5 秒商品出现。
  for (let i = 0; i < 25 && itemAnchors().length === 0; i += 1) await sleep(200);
  const anchors = itemAnchors();
  if (anchors.length === 0) {
    return { reason: "no_items_found", message: "页面上没有找到商品链接" };
  }

  const parsePrice = (value) => {
    const m = /[¥￥]\s*(\d+)\s*(?:(\.)\s*(\d{1,2}))?/.exec(value);
    if (!m) return undefined;
    const n = Number(`${m[1]}${m[3] ? `.${m[3]}` : ""}`);
    return Number.isFinite(n) ? n : undefined;
  };
  const parseSales = (value) => {
    const m =
      /(\d+(?:\.\d+)?)\s*(万)?\s*\+?\s*人(?:付款|收货|购买)/.exec(value) ||
      /(?:已售|月销|销量)\s*(\d+(?:\.\d+)?)\s*(万)?\s*\+?/.exec(value);
    if (!m) return {};
    const min = Math.floor(Number(m[1]) * (m[2] ? 10000 : 1));
    return { salesText: m[0].replace(/\s+/g, "").slice(0, 40), salesMin: Number.isFinite(min) ? min : undefined };
  };

  // 商品卡片：从链接往上找，最大的、里面所有商品链接都指向同一个商品的祖先元素。
  const cardOf = (anchor, id) => {
    let card = anchor;
    for (let el = anchor.parentElement, depth = 0; el && depth < 10; el = el.parentElement, depth += 1) {
      const ids = new Set([...el.querySelectorAll("a[href]")].map(itemIdOf).filter(Boolean));
      if (ids.size > 1 || !ids.has(id)) break;
      card = el;
    }
    return card;
  };
  const titleOf = (card, anchor) => {
    const byClass = card.querySelector('[class*="title" i]');
    const candidates = [anchor.getAttribute("title"), text(byClass), text(anchor)];
    for (const c of candidates) {
      const t = (c || "").replace(/\s+/g, " ").trim();
      if (t.length >= 4 && !/^[¥￥]/.test(t)) return t.slice(0, 500);
    }
    return undefined;
  };
  const shopOf = (card) => {
    const el = card.querySelector('[class*="shopName" i], [class*="shop-name" i], [class*="ShopInfo" i] a, a[href*="store.taobao.com"], a[href*="shop"]');
    const t = text(el);
    return t && t.length <= 60 ? t : undefined;
  };

  const date = bjDate();
  const keyword = (new URL(location.href).searchParams.get("q") || "").trim().slice(0, 100) || undefined;
  const items = [];
  const seen = new Set();
  for (const anchor of anchors) {
    const itemId = itemIdOf(anchor);
    if (!itemId || seen.has(itemId)) continue;
    const card = cardOf(anchor, itemId);
    const title = titleOf(card, anchor);
    if (!title) continue;
    seen.add(itemId);
    const cardText = text(card);
    items.push({
      date,
      itemId,
      title,
      price: parsePrice(cardText),
      ...parseSales(cardText),
      shopName: shopOf(card),
      rank: items.length + 1,
      keyword,
      from: "search",
    });
    if (items.length >= MAX_ITEMS) break;
  }
  if (items.length === 0) return { reason: "no_items_found", message: "找到了商品链接，但读不出标题" };
  return { keyword, items };
})();
