// 详情页排版（M4-6）：在叠字用的同一个隐藏页面里用 Canvas 画。一屏 = 上面 750×750 的画面 + 下面的文字区
// （短横条、标题、说明）；说明按宽度逐字换行，绝不截断。页面返回实际画的每段文字，主进程逐字比对。
// 字体与叠字相同（Noto Sans SC），页面里已经装过就不再传。
import { readFileSync } from "node:fs";
import { DETAIL_PAGE_WIDTH, type DetailTheme } from "@ecom/core";
import { VisualError } from "./errors.js";
import { OVERLAY_FONT_FAMILY, type RunInPage } from "./overlay.js";
import type { DetailRenderer } from "./service.js";

export const DETAIL_SCREEN_SCRIPT = String.raw`async (input) => {
  const family = ${JSON.stringify(OVERLAY_FONT_FAMILY)};
  if (!window.__ecomFontReady) {
    if (!input.fontBase64) return { needFont: true };
    const bytes = Uint8Array.from(atob(input.fontBase64), (c) => c.charCodeAt(0));
    const face = new FontFace(family, bytes.buffer, { weight: "100 900" });
    await face.load();
    document.fonts.add(face);
    window.__ecomFontReady = true;
  }
  const W = input.width, pad = 56;
  const themes = {
    light: { bg: "#ffffff", title: "#1a1a1a", text: "#555555" },
    dark: { bg: "#151515", title: "#ffffff", text: "#bdbdbd" },
  };
  const theme = themes[input.theme] || themes.light;
  const img = new Image();
  img.src = input.image;
  await img.decode();
  const probe = document.createElement("canvas").getContext("2d");
  const font = (size, weight) => weight + " " + size + "px " + family;
  const maxW = W - pad * 2;
  // 标题太长就缩字号（不截断）
  let titleSize = 44;
  probe.font = font(titleSize, 800);
  while (probe.measureText(input.title).width > maxW && titleSize > 20) { titleSize -= 1; probe.font = font(titleSize, 800); }
  // 说明逐字换行；行首不放标点
  const lines = [];
  const noStart = "，。、！？；：）》」』”’,.!?;:)";
  probe.font = font(28, 400);
  let line = "";
  for (const ch of Array.from(input.text)) {
    if (line && probe.measureText(line + ch).width > maxW && !noStart.includes(ch)) { lines.push(line); line = ch; }
    else line += ch;
  }
  if (line) lines.push(line);
  const lineH = 44;
  const panel = pad + 6 + 28 + titleSize + (lines.length ? 22 + lines.length * lineH : 0) + pad;
  const H = W + panel;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);
  // 画面：居中裁成正方形
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, W, W);
  const drawn = [];
  let y = W + pad;
  ctx.fillStyle = "#ff3b1f";
  ctx.fillRect(pad, y, 48, 6);
  y += 6 + 28;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.font = font(titleSize, 800);
  ctx.fillStyle = theme.title;
  ctx.fillText(input.title, pad, y);
  drawn.push(input.title);
  y += titleSize + 22;
  ctx.font = font(28, 400);
  ctx.fillStyle = theme.text;
  for (const l of lines) { ctx.fillText(l, pad, y + 6); drawn.push(l); y += lineH; }
  return { jpeg: canvas.toDataURL("image/jpeg", 0.92), drawn, height: H };
}`;

export const DETAIL_STITCH_SCRIPT = String.raw`async (input) => {
  const imgs = [];
  for (const src of input.screens) { const img = new Image(); img.src = src; await img.decode(); imgs.push(img); }
  const W = input.width;
  const H = imgs.reduce((sum, img) => sum + Math.round(img.naturalHeight * W / img.naturalWidth), 0);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  let y = 0;
  for (const img of imgs) { const h = Math.round(img.naturalHeight * W / img.naturalWidth); ctx.drawImage(img, 0, y, W, h); y += h; }
  return { jpeg: canvas.toDataURL("image/jpeg", 0.9), height: H };
}`;

function mimeOf(image: Buffer): string {
  if (image[0] === 0xff && image[1] === 0xd8) return "image/jpeg";
  if (image.subarray(0, 4).toString("ascii") === "RIFF") return "image/webp";
  return "image/png";
}

function jpegOf(value: unknown): Buffer {
  const match = typeof value === "string" ? /^data:image\/jpeg;base64,(.+)$/.exec(value) : null;
  if (!match?.[1]) throw new VisualError("server", "详情页排版失败");
  return Buffer.from(match[1], "base64");
}

export function createDetailRenderer(options: {
  fontFile: () => string | null;
  runInPage: RunInPage;
}): DetailRenderer {
  let fontBase64: string | null = null;
  const font = (): string => {
    if (fontBase64) return fontBase64;
    const file = options.fontFile();
    if (!file) {
      throw new VisualError(
        "invalid_input",
        "找不到 Noto Sans SC 字体，不能排版详情页。请在 Windows「设置 → 个性化 → 字体」里安装 Noto Sans SC",
      );
    }
    fontBase64 = readFileSync(file).toString("base64");
    return fontBase64;
  };
  return {
    async screen(image, text, theme: DetailTheme) {
      const fontData = font();
      const input = {
        fontBase64: null as string | null,
        width: DETAIL_PAGE_WIDTH,
        theme,
        title: text.title.trim(),
        text: text.text.trim(),
        image: `data:${mimeOf(image)};base64,${image.toString("base64")}`,
      };
      type Out = { jpeg?: unknown; drawn?: unknown; height?: unknown; needFont?: unknown } | null;
      let result = (await options.runInPage(DETAIL_SCREEN_SCRIPT, input)) as Out;
      if (result?.needFont === true) {
        result = (await options.runInPage(DETAIL_SCREEN_SCRIPT, {
          ...input,
          fontBase64: fontData,
        })) as Out;
      }
      if (!Array.isArray(result?.drawn)) throw new VisualError("server", "详情页排版失败");
      return {
        jpeg: jpegOf(result.jpeg),
        drawn: result.drawn.map(String),
        height: Number(result.height) || 0,
      };
    },
    async stitch(screens) {
      const result = (await options.runInPage(DETAIL_STITCH_SCRIPT, {
        width: DETAIL_PAGE_WIDTH,
        screens: screens.map((jpeg) => `data:image/jpeg;base64,${jpeg.toString("base64")}`),
      })) as { jpeg?: unknown; height?: unknown } | null;
      return { jpeg: jpegOf(result?.jpeg), height: Number(result?.height) || 0 };
    },
  };
}
