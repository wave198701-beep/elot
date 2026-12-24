// EcomPilot：「Claude / Codex」对话里的回答按 Markdown 显示前的处理。
// 回答可能受工具读到的内容影响（比如采集的竞品页面），所以：
// - 不加载回答里的图片：图片地址会让软件去访问别人的服务器，可能把信息带出去。图片一律换成文字「（图片：说明）」。
// - 只有公网 https 链接能点（点了用系统浏览器打开）；http、本机、内网地址和其他协议的链接只显示文字。

const MARKDOWN_IMAGE = /!\[([^\]\n]*)\]\((?:[^()\n]|\([^()\n]*\))*\)/g;
const MARKDOWN_IMAGE_REF = /!\[([^\]\n]*)\]\[[^\]\n]*\]/g;
const HTML_IMAGE = /<img\b[^>]*>/gi;
const HTML_ALT = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i;

const CODE_PART = /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`)/;
const INLINE_LINK = /(?<!!)\[([^\]\n]*)\]\(((?:[^()\n]|\([^()\n]*\))*)\)/g;
const LINK_DEFINITION = /^ {0,3}\[[^\]\n]+\]:[ \t]*<?([^\s>]+)>?.*$/gm;
const ANGLE_LINK = /<([a-z][a-z0-9+.-]{1,31}:[^\s<>]*)>/gi;
const HTML_LINK = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
const HTML_HREF = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const BARE_LINK = /\b(?:[a-z][a-z0-9+.-]{1,31}:\/\/[^\s<>`]+|www\.[^\s<>`]+)/gi;

const label = (alt: string) => {
  const text = alt.replace(/[[\]()<>]/g, "").trim();
  return text ? `（图片：${text}）` : "（图片）";
};

function isPrivateHost(host: string): boolean {
  const name = host.toLowerCase().replace(/\.$/, "");
  if (name.startsWith("[")) return true;
  if (name === "localhost" || name.endsWith(".localhost") || name.endsWith(".local")) return true;
  if (!name.includes(".")) return true;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(name);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

/** 能交给系统浏览器打开的链接：https、公网域名或公网 IP、不带账号密码。 */
export function isOpenableChatLink(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" && !url.username && !url.password && !isPrivateHost(url.hostname)
  );
}

// 放进行内代码：渲染器不会把代码里的地址认成链接（转义字符会被它先去掉再识别，不管用）。
const unlink = (raw: string) => `\`${raw}\``;

function safeLinks(part: string): string {
  return part
    .replace(HTML_LINK, (all, attrs: string, text: string) => {
      const match = HTML_HREF.exec(attrs);
      const href = match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
      return isOpenableChatLink(href) ? all : text;
    })
    .replace(INLINE_LINK, (all, text: string, target: string) => {
      const href =
        target
          .trim()
          .replace(/^<([^>]*)>.*$/, "$1")
          .split(/\s+/)[0] ?? "";
      return isOpenableChatLink(href) ? all : text || unlink(href);
    })
    .replace(LINK_DEFINITION, (all, href: string) => (isOpenableChatLink(href) ? all : ""))
    .replace(ANGLE_LINK, (all, href: string) => (isOpenableChatLink(href) ? all : unlink(href)))
    .replace(BARE_LINK, (raw, offset: number, whole: string) => {
      // 已经保留下来的 [文字](https://…)、<https://…> 和刚放进代码里的地址不再处理。
      const before = whole[offset - 1];
      if (
        whole.slice(Math.max(0, offset - 2), offset) === "](" ||
        before === "<" ||
        before === "`"
      ) {
        return raw;
      }
      return isOpenableChatLink(raw) ? raw : unlink(raw);
    });
}

/** 把回答里的图片换成文字，不能打开的链接变成普通文字；代码里的内容不动链接。 */
export function safeChatMarkdown(text: string): string {
  const withoutImages = text
    .replace(MARKDOWN_IMAGE, (_all, alt: string) => label(alt))
    .replace(MARKDOWN_IMAGE_REF, (_all, alt: string) => label(alt))
    .replace(HTML_IMAGE, (tag) => {
      const match = HTML_ALT.exec(tag);
      return label(match?.[1] ?? match?.[2] ?? "");
    });
  return withoutImages
    .split(CODE_PART)
    .map((part, index) => (index % 2 === 1 ? part : safeLinks(part)))
    .join("");
}
