#!/usr/bin/env node
// EcomPilot：把 branding/brand.json 应用到仓库。可重复运行（幂等）。
//   node branding/scripts/apply-brand.mjs          写入
//   node branding/scripts/apply-brand.mjs --check  只检查，有待改内容时退出码 1
//
// 做三件事：
// 1. 生成两个品牌常量文件（构建脚本用 .mjs，主进程用 .ts），不要手改它们；
// 2. 同步 packages/desktop/package.json 的 productName / description / author（开发态窗口名来自这里）；
// 3. 把界面文案（packages/ui/src/i18n/locales/*.ts）字符串值里的 "ZCode" 换成产品名。
//    只改字符串值，不改键名、标识符、URL、环境变量（ZCODE_*）、协议名（zcode-sandbox 等，均为小写或连写，不受影响）。
//    合并 ZCode 新版本时，文案文件直接采用上游版本，再运行一次本脚本即可。
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const checkOnly = process.argv.includes("--check");
const brand = JSON.parse(readFileSync(join(root, "branding/brand.json"), "utf8"));

// 文案文件和标题文件总是从 upstream 分支（ZCode 原样）的版本重新生成，
// 这样改产品名、合并上游新版本都只需重跑本脚本。因此这些文件**不要手改**。
// ECOM_UPSTREAM_REF 只给"模拟同步演练"用：指向临时的模拟上游分支，不用改 upstream 分支本身。
const upstreamRef = process.env.ECOM_UPSTREAM_REF?.trim() || "upstream";
function upstreamText(path) {
  try {
    return execFileSync("git", ["show", `${upstreamRef}:${path}`], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    throw new Error(
      `读取 ${upstreamRef}:${path} 失败：本地需要有 upstream 分支（准备方法见根目录 README.md）`,
    );
  }
}

const pending = [];
function sync(path, next, { format = false } = {}) {
  // 换了名字的上游文件用仓库自己的 oxfmt 重新排版（行宽会变），保证 pnpm fmt:check 和 brand:check 一致。
  if (format) next = formatSource(path, next);
  const abs = join(root, path);
  let current = null;
  try {
    current = readFileSync(abs, "utf8");
  } catch {
    current = null;
  }
  // 换行符不算差异（工作区可能是 CRLF，git 里是 LF）；写入时沿用文件原来的换行符。
  const lf = (t) => t.replace(/\r\n/g, "\n");
  if (current !== null && lf(current) === lf(next)) return false;
  pending.push(path);
  const eol = current?.includes("\r\n") ? "\r\n" : "\n";
  if (!checkOnly) writeFileSync(abs, lf(next).replace(/\n/g, eol), "utf8");
  return true;
}

// ---- 1. 品牌常量 ----
const displayName = brand.displayName ?? brand.productName;
const constants = {
  /** 用户看得到的软件名（窗口、快捷方式、托盘、界面文字）。 */
  displayName,
  previewDisplayName: `${displayName} ${brand.previewSuffix}`,
  /** 安装目录、exe、安装包文件名。 */
  productName: brand.productName,
  productNameZh: brand.productNameZh,
  previewProductName: `${brand.productName} ${brand.previewSuffix}`,
  appId: brand.appId,
  previewAppId: `${brand.appId}.${brand.previewSuffix.toLowerCase()}`,
  windowsAumidDev: brand.windowsAumidDev,
  deepLinkScheme: brand.deepLinkScheme,
  linuxExecutableName: brand.linuxExecutableName,
  previewLinuxExecutableName: `${brand.linuxExecutableName}-${brand.previewSuffix.toLowerCase()}`,
  dataBaseDirName: brand.dataBaseDirName,
  /** Electron userData 目录名（改名前是 productName，固定下来保证改名后数据和登录还在）。 */
  appDataName: brand.dataBaseDirName,
  previewAppDataName: `${brand.dataBaseDirName} ${brand.previewSuffix}`,
  installManifestName: brand.installManifestName,
  homepage: brand.homepage,
  author: brand.author,
  maintainerEmail: brand.maintainerEmail,
  zcodeServicesOrigin: brand.zcodeServicesOrigin,
  zcodeServicesEnabled: brand.zcodeServices?.enabled === true,
  developerSurfacesEnabled: brand.developerSurfaces?.enabled !== false,
};
const header = "// 由 branding/scripts/apply-brand.mjs 根据 branding/brand.json 生成，不要手改。\n";
const body = JSON.stringify(constants, null, 2);
sync(
  "packages/desktop/scripts/ecom-brand.generated.mjs",
  `${header}export const ECOM_BRAND = Object.freeze(${body});\n`,
);
sync(
  "packages/desktop/scripts/ecom-brand.generated.d.mts",
  `${header}export declare const ECOM_BRAND: Readonly<${tsType(constants)}>;\n`,
);
sync(
  "packages/desktop/src/main/ecom/brand.generated.ts",
  `${header}export const ECOM_BRAND = Object.freeze(${body} as const);\n`,
);
// 电商模块（推送消息、AI 提示词、界面说明）里出现的软件名。
sync(
  "packages/ecom-core/src/brand.generated.ts",
  `${header}export const PRODUCT_DISPLAY_NAME = ${JSON.stringify(displayName)};\n`,
);

function tsType(obj) {
  return `{ ${Object.keys(obj)
    .map((k) => `${k}: ${typeof obj[k] === "boolean" ? "boolean" : "string"};`)
    .join(" ")} }`;
}

// ---- 1b. 推荐问题与默认指令（M0-6） ----
{
  const prompts = JSON.parse(readFileSync(join(root, "branding/suggested-prompts.json"), "utf8"));
  const items = (prompts.items ?? []).map(({ id, label, prompt }) => ({ id, label, prompt }));
  sync(
    "packages/ui/src/ecom/suggestedPrompts.generated.ts",
    `${header}import type { DraftSuggestedPromptItem } from "@/v4/draftSuggestedPromptItems.js";\n\n` +
      `export const ECOM_SUGGESTED_PROMPTS: readonly DraftSuggestedPromptItem[] = ${JSON.stringify(items, null, 2)};\n`,
  );
  const workbench = JSON.parse(readFileSync(join(root, "branding/ecom-workbench.json"), "utf8"));
  const wb = {
    title: workbench.title,
    subtitle: workbench.subtitle,
    groups: workbench.groups.map(({ id, icon, title, items }) => ({
      id,
      icon,
      title,
      items: items.map(({ id: itemId, label, hint, prompt }) => ({
        id: itemId,
        label,
        hint,
        prompt,
      })),
    })),
  };
  sync(
    "packages/ui/src/ecom/workbench.generated.ts",
    `${header}import type { EcomWorkbench } from "./workbenchTypes.js";\n\n` +
      `export const ECOM_WORKBENCH: EcomWorkbench = ${JSON.stringify(wb, null, 2)};\n`,
  );
  const instructions = readFileSync(join(root, "branding/default-instructions.md"), "utf8").replace(
    /\r\n/g,
    "\n",
  );
  sync(
    "packages/desktop/src/main/ecom/defaultInstructions.generated.ts",
    `${header}export const ECOM_DEFAULT_INSTRUCTIONS = ${JSON.stringify(instructions)};\n`,
  );
}

// ---- 1c. 界面里的应用 logo：BDZD 波形标（brand.json 的 mark），与应用图标同源 ----
{
  const m = brand.mark;
  const svg = (small) =>
    `<!-- 由 branding/scripts/apply-brand.mjs 生成，不要手改。BDZD 波形标，EcomPilot 用橙色波线区分。 -->\n` +
    `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">\n` +
    `  <rect ${small ? 'width="64" height="64"' : 'x="0.5" y="0.5" width="63" height="63" stroke="' + m.tileBorder + '"'} rx="${m.tileRadius}" fill="${m.tile}"/>\n` +
    `  <path d="${small ? m.smallWavePath : m.wavePath}" stroke="${m.wave}" stroke-width="${small ? m.smallWaveStroke : m.waveStroke}" stroke-linecap="round"/>\n` +
    `  <circle cx="${(small ? m.smallDot : m.dot)[0]}" cy="${(small ? m.smallDot : m.dot)[1]}" r="${(small ? m.smallDot : m.dot)[2]}" fill="${m.dotColor}"/>\n` +
    `</svg>\n`;
  // 界面里 logo 多在 16～24 像素，用小尺寸版（线更粗、点更大），与设计套件规则一致。
  sync("packages/ui/src/assets/ecom-app-logo.generated.svg", svg(true));
  sync(
    "packages/ui/src/ecom/brandMark.generated.ts",
    `// 由 branding/scripts/apply-brand.mjs 根据 branding/brand.json 生成，不要手改。\n` +
      `export const ECOM_BRAND_MARK = ${JSON.stringify(
        {
          baseName: m.baseName,
          productName: displayName,
          tile: m.tile,
          tileBorder: m.tileBorder,
          wave: m.wave,
          dotColor: m.dotColor,
          tileRadius: m.tileRadius,
          wavePath: m.wavePath,
          waveStroke: m.waveStroke,
          dot: m.dot,
          smallWavePath: m.smallWavePath,
          smallWaveStroke: m.smallWaveStroke,
          smallDot: m.smallDot,
        },
        null,
        2,
      )} as const;\n`,
  );
}

// ---- 2. desktop package.json ----
{
  const path = "packages/desktop/package.json";
  const text = readFileSync(join(root, path), "utf8");
  const next = text
    .replace(/("productName":\s*)"[^"]*"/, `$1${JSON.stringify(brand.productName)}`)
    .replace(/("description":\s*)"[^"]*"/, `$1${JSON.stringify(brand.description)}`)
    .replace(/("author":\s*)"[^"]*"/, `$1${JSON.stringify(brand.author)}`);
  sync(path, next);
}

/** 只替换字符串值里的 "ZCode"；后面跟冒号的是键，原样跳过（必须整体匹配掉，否则引号配对会错位）。 */
const CJK = /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/;
function replaceNameInStrings(text, name) {
  let count = 0;
  const next = text.replace(
    /(["'`])((?:\\.|(?!\1)[^\\\n])*)\1(\s*:)?/g,
    (whole, quote, inner, colon) => {
      if (colon) return whole;
      const replaced = inner.replace(
        /( ?)(?<![A-Za-z0-9_.\-/])ZCode(?![A-Za-z0-9_-])( ?)/g,
        (_m, before, after, offset, all) => {
          count += 1;
          // 中文名紧挨着中文时不留空格（「关于 ZCode」→「关于波动数字电商」）。
          const prev = all[offset - 1] ?? "";
          const nextChar = all[offset + _m.length] ?? "";
          const keepBefore = before && !(CJK.test(name) && CJK.test(prev));
          const keepAfter = after && !(CJK.test(name) && CJK.test(nextChar));
          return `${keepBefore ? " " : ""}${name}${keepAfter ? " " : ""}`;
        },
      );
      return replaced === inner ? whole : `${quote}${replaced}${quote}`;
    },
  );
  return { next, count };
}

// ---- 3. 界面文案 ----
const localeDir = "packages/ui/src/i18n/locales";
const report = [];
for (const file of readdirSync(join(root, localeDir))
  .filter((f) => f.endsWith(".ts"))
  .sort()) {
  const path = `${localeDir}/${file}`;
  const text = upstreamText(path);
  // 所有语言都显示同一个软件名（不另起英文名）。
  const { next, count } = replaceNameInStrings(text, displayName);
  // 语言文件上游本来就没按 oxfmt 排版，只换名字、不重新排版，免得改动一大片。
  sync(path, next);
  const remaining = (next.match(/ZCode/g) ?? []).length;
  report.push({ file, replaced: count, remaining });
}

// ---- 3b. 主进程里用户看得到的文字：托盘提示和菜单、标题栏菜单、重启提示、关于窗口、文件打开确认框 ----
// 这些文件 EcomPilot 没有别的改动，整份从 upstream 重新生成，只换字符串值里的 "ZCode"。
for (const path of [
  "packages/shared/src/desktopMenu.ts",
  "packages/desktop/src/main/desktopCommandHandlers.ts",
  "packages/desktop/src/main/file-open-apps/executableOpenGuard.ts",
  "packages/desktop/src/main/about.ts",
]) {
  sync(path, replaceNameInStrings(upstreamText(path), displayName).next, { format: true });
}
// 文件夹右键菜单：换菜单上的字；注册表键名也用自己的，否则会和同机的官方 ZCode 互相覆盖（1.0-A，M0 第 2 项）。
{
  const path = "packages/desktop/src/main/desktopWindowsOpenFolderContextMenu.ts";
  const text = upstreamText(path)
    .replace('"ZCode.OpenInZCode"', '"EcomPilot.OpenFolder"')
    .replace('"zh-CN": "在ZCode中打开"', `"zh-CN": ${JSON.stringify(`在${displayName}中打开`)}`)
    .replace('"en-US": "Open in ZCode"', `"en-US": ${JSON.stringify(`Open in ${displayName}`)}`);
  sync(path, text);
}

// ---- 4. 用户看得到的窗口和对话框标题（逐个列出，精确匹配，不做全局替换）----
const visibleTitles = [
  [
    "packages/desktop/src/renderer/index.html",
    /<title>ZCode<\/title>/g,
    `<title>${displayName}</title>`,
  ],
  ["packages/web/index.html", /<title>ZCode<\/title>/g, `<title>${displayName}</title>`],
];
for (const [path, pattern, replacement] of visibleTitles) {
  const text = upstreamText(path);
  sync(path, text.replace(pattern, replacement));
}

// ---- 5. ZCode 服务端点：默认指向不可解析的 .invalid 地址 ----
// 漏网的请求会立刻失败并留下日志，不会发往智谱。ZCODE_BASE_URL / ZCODE_ENDPOINT_ORIGIN 环境变量仍可覆盖。
{
  const path = "packages/shared/src/zcodeEndpoint.ts";
  const origin = brand.zcodeServicesOrigin;
  const wsOrigin = origin.replace(/^http/, "ws");
  let text = upstreamText(path);
  for (const [name, value] of [
    ["DEFAULT_ZCODE_ENDPOINT_ORIGIN", origin],
    ["TEST_ZCODE_ENDPOINT_ORIGIN", origin],
    ["DEFAULT_WEB_REMOTE_CONTROL_RELAY_WS_URL", `${wsOrigin}/api/v1/remote/ws2`],
  ]) {
    const re = new RegExp(`(export const ${name} = )"[^"]*";`);
    if (!re.test(text)) throw new Error(`${path} 里找不到 ${name}，上游可能改了结构`);
    text = text.replace(re, `$1${JSON.stringify(value)};`);
  }
  sync(
    path,
    `// Modified by EcomPilot: 默认端点由 branding/brand.json 生成（pnpm brand:apply），不要手改\n${text}`,
  );
}

// ---- 6. 内置模型目录：去掉智谱账号与 Coding Plan 相关条目 ----
const catalogReport = buildProviderCatalog();
function buildProviderCatalog() {
  const path = "config/provider/zcode-builtin.json";
  const rules = brand.providerCatalog;
  const data = JSON.parse(upstreamText(path));
  const cfg = data.config;
  const removedTemplates = new Set(rules.removeTemplateIds);
  const isRemovedProvider = (id) => rules.removeProviderIdPrefixes.some((p) => id.startsWith(p));
  const siteRe = new RegExp(rules.removeSiteBaseUrlPatterns.join("|"), "i");
  const before = {};
  const count = () =>
    Object.fromEntries(
      Object.entries(cfg).flatMap(([sec, v]) =>
        Object.entries(v).map(([k, arr]) => [`${sec}.${k}`, arr.length]),
      ),
    );
  Object.assign(before, count());
  const pc = cfg.providerConfigRules;
  const mc = cfg.modelConfigRules;
  pc.templateRules = pc.templateRules.filter((t) => !removedTemplates.has(t.templateId));
  for (const template of pc.templateRules) {
    const name = rules.renameTemplates?.[template.templateId];
    if (name) template.templateNameMap = name;
  }
  pc.providerRules = pc.providerRules.filter((p) => !isRemovedProvider(p.providerId));
  mc.templateModelRules = mc.templateModelRules.filter((r) => !removedTemplates.has(r.templateId));
  mc.builtinProviderModelRules = mc.builtinProviderModelRules.filter(
    (r) => !isRemovedProvider(r.providerId),
  );
  mc.providerSiteRules = mc.providerSiteRules.filter((r) => !siteRe.test(r.baseUrlMatch ?? ""));
  const after = count();
  const raw = JSON.stringify(data, null, 2) + "\n";
  const formatted = formatJson(path, raw);
  sync(path, formatted);
  const leftovers = [
    ...formatted.matchAll(/https?:\/\/[^"\s]*(?:bigmodel\.cn|z\.ai|zhipu)[^"\s]*/gi),
  ].map((m) => m[0]);
  return { before, after, leftovers: [...new Set(leftovers)] };
}

function formatSource(path, raw) {
  const ext = path.slice(path.lastIndexOf("."));
  const tmpDir = mkdtempSync(join(tmpdir(), "ecom-brand-"));
  const tmp = join(tmpDir, `x${ext}`);
  try {
    writeFileSync(tmp, raw, "utf8");
    const bin = join(root, "node_modules", "oxfmt", "bin", "oxfmt");
    execFileSync(process.execPath, [bin, "--config", join(root, ".oxfmtrc.json"), tmp], {
      stdio: "ignore",
    });
    return readFileSync(tmp, "utf8");
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

// 用仓库自己的 oxfmt 排版，保证 pnpm fmt:check 通过。
function formatJson(path, raw) {
  const tmpDir = mkdtempSync(join(tmpdir(), "ecom-brand-"));
  const tmp = join(tmpDir, "x.json");
  try {
    writeFileSync(tmp, raw, "utf8");
    const bin = join(root, "node_modules", "oxfmt", "bin", "oxfmt");
    execFileSync(process.execPath, [bin, "--config", join(root, ".oxfmtrc.json"), tmp], {
      stdio: "ignore",
    });
    return readFileSync(tmp, "utf8");
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

console.log(`[brand] ${checkOnly ? "检查" : "应用"} ${brand.productName}`);
console.log("  模型目录（删除前 → 删除后）：");
for (const [k, v] of Object.entries(catalogReport.before))
  console.log(`    ${k}: ${v} → ${catalogReport.after[k]}`);
console.log(
  `  模型目录中仍含智谱域名的链接：${catalogReport.leftovers.length ? "\n    " + catalogReport.leftovers.join("\n    ") : "无"}`,
);
for (const r of report) console.log(`  ${r.file}: 替换 ${r.replaced}，剩余 ZCode ${r.remaining}`);
console.log(
  pending.length
    ? `  ${checkOnly ? "待更新" : "已更新"}：\n    ${pending.map((p) => relative(".", join(root, p))).join("\n    ")}`
    : "  无变化",
);
if (checkOnly && pending.length) process.exit(1);
