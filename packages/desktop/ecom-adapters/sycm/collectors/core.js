// 生意参谋核心指标：在页面上找「访客数」「支付金额」等指标名，读紧跟在后面的数字。
// 统计时间必须是单日（如「昨天」「实时」当天）；选了 7 天、30 天等范围时不采，提示切到单日。
(async () => {
  const METRICS = {
    访客数: "visitors",
    浏览量: "pageViews",
    支付金额: "payAmount",
    支付买家数: "payBuyers",
    支付件数: "payItems",
    支付转化率: "conversionRate",
    客单价: "avgOrderValue",
  };
  const LABELS = Object.keys(METRICS);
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
  const bjDate = (offsetDays = 0) =>
    new Date(Date.now() + 8 * 3600 * 1000 + offsetDays * 86400 * 1000).toISOString().slice(0, 10);

  // 页面里出现登录框说明登录过期。
  if (document.querySelector('iframe[src*="login"], form[action*="login"]') && !/访客数/.test(text(document.body))) {
    return { reason: "auth_required", message: "生意参谋需要重新登录" };
  }

  const labelEls = () =>
    [...document.querySelectorAll("body *")].filter((el) => {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
      return LABELS.includes(own);
    });
  for (let i = 0; i < 25 && labelEls().length === 0; i += 1) await sleep(200);
  const labels = labelEls();
  if (labels.length === 0) return { reason: "no_items_found", message: "页面上没有找到核心指标" };

  // 统计日期。
  const bodyText = text(document.body);
  let date;
  const range = /(\d{4}-\d{2}-\d{2})\s*(?:~|～|至|-{1,2}|—)\s*(\d{4}-\d{2}-\d{2})/.exec(bodyText);
  if (range && range[1] !== range[2]) {
    return { reason: "page_not_matched", message: `统计时间是 ${range[1]} 到 ${range[2]}，请切到单日（如「昨天」）再采集` };
  }
  const single = /统计(?:时间|日期)\s*[:：]?\s*(\d{4}-\d{2}-\d{2})/.exec(bodyText) || range;
  if (single) date = single[1];
  else if (/实时/.test(bodyText)) date = bjDate(0);
  else return { reason: "no_items_found", message: "页面上没有找到统计日期" };

  const parseValue = (raw, key) => {
    const m = /(-?[\d,]+(?:\.\d+)?)\s*(万|亿)?\s*(%)?/.exec(raw);
    if (!m) return undefined;
    let n = Number(m[1].replace(/,/g, ""));
    if (m[2] === "万") n *= 10000;
    if (m[2] === "亿") n *= 100000000;
    if (!Number.isFinite(n)) return undefined;
    if (key === "payAmount" || key === "avgOrderValue") return Math.round(n * 100) / 100;
    if (key === "conversionRate") return Math.round(n * 10000) / 10000;
    return Math.round(n);
  };

  const data = { date };
  for (const label of labels) {
    const own = [...label.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
    const key = METRICS[own];
    if (!key || data[key] !== undefined) continue;
    // 从指标名往上找最小的、只含这一个指标名且后面有数字的容器。
    for (let el = label.parentElement, depth = 0; el && depth < 5; el = el.parentElement, depth += 1) {
      const t = text(el);
      const others = LABELS.filter((l) => l !== own && t.includes(l));
      if (others.some((l) => !own.includes(l))) break;
      const after = t.slice(t.indexOf(own) + own.length).replace(/^[^\d-]*?(?=-?\d)/, "");
      const value = parseValue(after, key);
      if (value !== undefined) {
        data[key] = value;
        break;
      }
    }
  }
  if (Object.keys(data).length <= 1) return { reason: "no_items_found", message: "找到了指标名，但读不出数值" };
  return data;
})();
