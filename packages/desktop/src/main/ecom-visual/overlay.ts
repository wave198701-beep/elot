// 文字叠加（M4-3）：在一个隐藏的浏览器页面里用 Canvas 画字。字体用 Noto Sans SC（SIL OFL，可商用），
// 从系统字体目录读（Windows 11 自带），不进仓库；找不到就明确报错，不用别的字体凑合（微软雅黑商用有授权风险）。
// 页面脚本记下每次 fillText 实际画的字，交给 ecom-core 的 verifyOverlay 逐字比对。
// 字太长时缩小字号，绝不截断或省略。
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { OverlayText } from "@ecom/core";
import { VisualError } from "./errors.js";
import type { OverlayRenderer } from "./service.js";

export const OVERLAY_FONT_FAMILY = "EcomPilotNotoSansSC";

/** 找字体：安装包资源目录（以后可能带）→ 系统字体目录。 */
export function findOverlayFont(candidates: readonly string[]): string | null {
  return candidates.find((file) => existsSync(file)) ?? null;
}

export function defaultFontCandidates(
  resourcesDir: string | null,
  windowsDir = process.env.WINDIR ?? "C:\\Windows",
): string[] {
  return [
    ...(resourcesDir ? [join(resourcesDir, "fonts", "NotoSansSC-VF.ttf")] : []),
    join(windowsDir, "Fonts", "NotoSansSC-VF.ttf"),
  ];
}

/** 页面里执行的画字脚本（浏览器环境，不用 Node）。返回 { png: dataURL, drawn: string[] }。 */
export const OVERLAY_PAGE_SCRIPT = String.raw`async (input) => {
  const family = ${JSON.stringify(OVERLAY_FONT_FAMILY)};
  if (!window.__ecomFontReady) {
    if (!input.fontBase64) return { needFont: true };
    const bytes = Uint8Array.from(atob(input.fontBase64), (c) => c.charCodeAt(0));
    const face = new FontFace(family, bytes.buffer, { weight: "100 900" });
    await face.load();
    document.fonts.add(face);
    window.__ecomFontReady = true;
  }
  const img = new Image();
  img.src = input.image;
  await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, W, H);
  const u = Math.min(W, H) / 1000;
  const drawn = [];
  const font = (size, weight) => weight + " " + Math.round(size) + "px " + family;
  // 按最大宽度缩字号（不截断）
  const fit = (text, size, weight, maxWidth) => {
    let s = size;
    ctx.font = font(s, weight);
    while (ctx.measureText(text).width > maxWidth && s > 8) { s -= 1; ctx.font = font(s, weight); }
    return s;
  };
  const write = (text, x, y, size, weight, color, align) => {
    ctx.font = font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align || "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y);
    drawn.push(text);
  };
  const round = (x, y, w, h, r, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  };
  const t = input.text;
  const priceText = t.price ? (t.priceLabel ? t.priceLabel + " " : "") + "¥" + t.price : "";
  const accent = "#ff3b1f";
  if (t.template === "bottom-bar") {
    const barH = 230 * u, top = H - barH, pad = 44 * u;
    const grad = ctx.createLinearGradient(0, top, 0, H);
    grad.addColorStop(0, "rgba(0,0,0,0.55)");
    grad.addColorStop(1, "rgba(0,0,0,0.78)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, top, W, barH);
    const priceW = priceText ? 330 * u : 0;
    const leftW = W - pad * 2 - priceW - (priceText ? 24 * u : 0);
    if (t.title) {
      const s = fit(t.title, 64 * u, 800, leftW);
      write(t.title, pad, top + 72 * u, s, 800, "#ffffff");
    }
    const points = t.sellingPoints.filter(Boolean);
    let x = pad;
    const chipY = top + (t.title ? 160 * u : barH / 2);
    for (const point of points) {
      const s = fit(point, 34 * u, 600, leftW / Math.max(points.length, 1) - 34 * u);
      ctx.font = font(s, 600);
      const w = ctx.measureText(point).width + 28 * u;
      round(x, chipY - 26 * u, w, 52 * u, 26 * u, "rgba(255,255,255,0.18)");
      write(point, x + 14 * u, chipY, s, 600, "#ffffff");
      x += w + 14 * u;
    }
    if (priceText) {
      const boxX = W - pad - priceW, boxY = top + 40 * u, boxH = barH - 80 * u;
      round(boxX, boxY, priceW, boxH, 20 * u, accent);
      const s = fit(priceText, 60 * u, 800, priceW - 32 * u);
      write(priceText, boxX + priceW / 2, boxY + boxH / 2, s, 800, "#ffffff", "center");
    }
  } else if (t.template === "corner-price" && priceText) {
    const w = 380 * u, h = 150 * u, x = W - w - 40 * u, y = 40 * u;
    round(x, y, w, h, 28 * u, accent);
    const s = fit(priceText, 64 * u, 800, w - 40 * u);
    write(priceText, x + w / 2, y + h / 2, s, 800, "#ffffff", "center");
  }
  if (t.template !== "none" && t.badge) {
    const s = fit(t.badge, 44 * u, 800, 300 * u);
    ctx.font = font(s, 800);
    const w = ctx.measureText(t.badge).width + 48 * u;
    round(40 * u, 40 * u, w, 84 * u, 18 * u, accent);
    write(t.badge, 40 * u + 24 * u, 82 * u, s, 800, "#ffffff");
  }
  return { png: canvas.toDataURL("image/png"), drawn };
}`;

export type RunInPage = (script: string, input: unknown) => Promise<unknown>;

export function createOverlayRenderer(options: {
  fontFile: () => string | null;
  runInPage: RunInPage;
}): OverlayRenderer {
  let fontBase64: string | null = null;
  return {
    async render(image: Buffer, text: OverlayText) {
      if (!fontBase64) {
        const file = options.fontFile();
        if (!file) {
          throw new VisualError(
            "invalid_input",
            "找不到 Noto Sans SC 字体，不能叠加文字。请在 Windows「设置 → 个性化 → 字体」里安装 Noto Sans SC，或选「不加文字」",
          );
        }
        fontBase64 = readFileSync(file).toString("base64");
      }
      const mime =
        image[0] === 0xff && image[1] === 0xd8
          ? "image/jpeg"
          : image.subarray(0, 4).toString("ascii") === "RIFF"
            ? "image/webp"
            : "image/png";
      const imageUrl = `data:${mime};base64,${image.toString("base64")}`;
      // 字体只在页面第一次用时传（约 24 MB），之后页面里已经有了。
      let result = (await options.runInPage(OVERLAY_PAGE_SCRIPT, {
        fontBase64: null,
        image: imageUrl,
        text,
      })) as {
        png?: unknown;
        drawn?: unknown;
        needFont?: unknown;
      } | null;
      if (result?.needFont === true) {
        result = (await options.runInPage(OVERLAY_PAGE_SCRIPT, {
          fontBase64,
          image: imageUrl,
          text,
        })) as typeof result;
      }
      const png = typeof result?.png === "string" ? result.png : "";
      const match = /^data:image\/png;base64,(.+)$/.exec(png);
      if (!match?.[1] || !Array.isArray(result?.drawn))
        throw new VisualError("server", "文字叠加失败");
      return { png: Buffer.from(match[1], "base64"), drawn: result.drawn.map(String) };
    },
  };
}
