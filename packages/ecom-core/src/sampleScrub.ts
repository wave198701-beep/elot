// 页面样本去个人信息（M1-8）：保存店铺页面做离线测试前，把昵称、手机号、邮箱、身份证号、
// 登录令牌换成占位符。纯文本处理，不解析页面；宁可多换，不可漏换。
export interface ScrubCounts {
  nickname: number;
  phone: number;
  email: number;
  idNumber: number;
  token: number;
  password: number;
}

export interface ScrubResult {
  html: string;
  counts: ScrubCounts;
}

/** 样本文件上限：10 MB。 */
export const MAX_SAMPLE_BYTES = 10 * 1024 * 1024;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 令牌类参数名：值换成占位符（HTML 属性、JSON、URL 参数里都算）。 */
const TOKEN_NAMES = [
  "_tb_token_",
  "_m_h5_tk",
  "_m_h5_tk_enc",
  "csrf",
  "csrfToken",
  "_csrf",
  "token",
  "accessToken",
  "access_token",
  "sessionid",
  "cookie2",
  "sgcookie",
  "unb",
  "uc1",
  "uc3",
  "uc4",
  "lid",
  "tracknick",
  "_nk_",
  "lgc",
  "sn",
  "cna",
  "isg",
  "tfstk",
  "x5sec",
];

function countReplace(
  text: string,
  pattern: RegExp,
  replacer: string | ((...args: string[]) => string),
) {
  let count = 0;
  const out = text.replace(pattern, (...args: unknown[]) => {
    count += 1;
    return typeof replacer === "string" ? replacer : replacer(...(args as string[]));
  });
  return { out, count };
}

/** 从 Cookie 值里还原昵称（淘宝的 tracknick、_nk_、lgc 用 \uXXXX 或 URL 编码）。 */
export function decodeNicknameCookie(value: string): string {
  let text = value.trim().replace(/^"|"$/g, "");
  try {
    text = decodeURIComponent(text);
  } catch {
    // 不是 URL 编码就原样。
  }
  text = text.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  return text.trim();
}

export function scrubSampleHtml(html: string, nicknames: readonly string[] = []): ScrubResult {
  const counts: ScrubCounts = {
    nickname: 0,
    phone: 0,
    email: 0,
    idNumber: 0,
    token: 0,
    password: 0,
  };
  let text = html;

  // 1. 昵称：原文、URL 编码、\u 编码三种写法都换掉；太短的（1 个字）不换，避免误伤。
  const names = [...new Set(nicknames.map((n) => n.trim()).filter((n) => n.length >= 2))];
  for (const name of names) {
    const variants = new Set([
      name,
      encodeURIComponent(name),
      [...name]
        .map((ch) =>
          ch.charCodeAt(0) > 0x7f ? `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}` : ch,
        )
        .join(""),
    ]);
    for (const variant of variants) {
      const r = countReplace(text, new RegExp(escapeRegExp(variant), "gi"), "[昵称]");
      text = r.out;
      counts.nickname += r.count;
    }
  }

  // 2. 密码框的值。
  {
    const r = countReplace(
      text,
      /(<input\b[^>]*type\s*=\s*["']?password["']?[^>]*\bvalue\s*=\s*)(["'])[^"']*\2/gi,
      (_m, head, quote) => `${head}${quote}${quote}`,
    );
    text = r.out;
    counts.password += r.count;
  }

  // 3. 令牌：name="x" value="..."、"x":"..."、x=...（URL 参数或 Cookie 串）。
  const names2 = TOKEN_NAMES.map(escapeRegExp).join("|");
  for (const pattern of [
    new RegExp(`(name\\s*=\\s*["'](?:${names2})["'][^>]*?\\bvalue\\s*=\\s*)(["'])[^"']*\\2`, "gi"),
    new RegExp(`(["'](?:${names2})["']\\s*:\\s*)(["'])[^"']*\\2`, "gi"),
  ]) {
    const r = countReplace(text, pattern, (_m, head, quote) => `${head}${quote}[令牌]${quote}`);
    text = r.out;
    counts.token += r.count;
  }
  {
    const r = countReplace(
      text,
      new RegExp(`([?&;\\s](?:${names2})=)[^&;"'\\s<]+`, "g"),
      (_m, head) => `${head}[令牌]`,
    );
    text = r.out;
    counts.token += r.count;
  }

  // 4. 邮箱。
  {
    const r = countReplace(
      text,
      /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g,
      "[邮箱]",
    );
    text = r.out;
    counts.email += r.count;
  }

  // 5. 身份证号（先于手机号，避免被拆开）。
  {
    const r = countReplace(
      text,
      /(?<![0-9A-Za-z])[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?![0-9A-Za-z])/g,
      "[身份证号]",
    );
    text = r.out;
    counts.idNumber += r.count;
  }

  // 6. 手机号：11 位、可带 +86 和空格/短横线；已打码的（138****1234）也换掉。
  {
    const r = countReplace(
      text,
      /(?<![0-9A-Za-z])(?:\+?86[\s-]?)?1[3-9]\d(?:[\s-]?(?:\d{4}|\*{4})[\s-]?\d{4})(?![0-9A-Za-z])/g,
      "[手机号]",
    );
    text = r.out;
    counts.phone += r.count;
  }

  return { html: text, counts };
}
