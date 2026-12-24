// 适配器清单（manifest.json）：站点、页面类型、匹配规则、采集项、建议问题。
// 采集脚本路径必须在适配器目录的 collectors/ 下，防止路径逃逸。
import { z } from "zod";
import { adapterIdSchema, resourceIdSchema, semverSchema } from "./provenance.js";
import { platformSchema } from "./platform.js";

/** 主机匹配：`*.taobao.com` 匹配 taobao.com 及其所有子域；不带 * 的只匹配完全相同的主机。 */
export const hostPatternSchema = z
  .string()
  .regex(/^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/, "主机写法应为 example.com 或 *.example.com");

const regexSourceSchema = z.string().refine(
  (source) => {
    try {
      new RegExp(source);
      return true;
    } catch {
      return false;
    }
  },
  { message: "不是合法的正则表达式" },
);

export const collectorPathSchema = z
  .string()
  .regex(
    /^collectors\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.js$/,
    "采集脚本必须放在 collectors/ 下，且以 .js 结尾",
  );

export const adapterResourceSchema = z.object({
  id: resourceIdSchema,
  label: z.string().min(1).max(40),
  collector: collectorPathSchema,
  /** 结果用哪个数据 schema 校验（在适配器代码里注册）。 */
  schema: z.string().regex(/^[A-Z][A-Za-z0-9]{1,79}$/, "schema 名用大驼峰，如 TaobaoSearchList"),
});

export const adapterSuggestionSchema = z.object({
  label: z.string().min(1).max(40),
  prompt: z.string().min(1).max(1000),
  /** 需要先采集完成的资源 ID。 */
  needs: z.array(resourceIdSchema).default([]),
});

export const adapterPageSchema = z
  .object({
    type: resourceIdSchema,
    label: z.string().min(1).max(40),
    match: z.object({
      hosts: z.array(hostPatternSchema).min(1),
      /** 路径正则（匹配 pathname）；不写表示该主机下所有路径。 */
      paths: z.array(regexSourceSchema).default([]),
      priority: z.number().int().min(0).max(1000).default(0),
    }),
    /** 这个页面需要登录才能采集（如生意参谋）。 */
    authRequired: z.boolean().default(false),
    resources: z.array(adapterResourceSchema).min(1),
    suggestions: z.array(adapterSuggestionSchema).default([]),
  })
  .superRefine((page, ctx) => {
    const ids = new Set<string>();
    for (const resource of page.resources) {
      if (ids.has(resource.id)) {
        ctx.addIssue({
          code: "custom",
          message: `资源 ID 重复：${resource.id}`,
          path: ["resources"],
        });
      }
      ids.add(resource.id);
    }
    for (const suggestion of page.suggestions) {
      for (const need of suggestion.needs) {
        if (!ids.has(need)) {
          ctx.addIssue({
            code: "custom",
            message: `建议问题"${suggestion.label}"需要的资源 ${need} 不存在`,
            path: ["suggestions"],
          });
        }
      }
    }
  });

export const adapterManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: adapterIdSchema,
    version: semverSchema,
    name: z.string().min(1).max(40),
    platform: platformSchema,
    pages: z.array(adapterPageSchema).min(1),
    /** 同站请求最小间隔和每日配额；间隔不得低于 2 秒。 */
    rateLimit: z
      .object({
        minIntervalMs: z.number().int().min(2000).default(2000),
        dailyQuota: z.number().int().min(1).max(100_000).default(500),
      })
      .default({ minIntervalMs: 2000, dailyQuota: 500 }),
  })
  .superRefine((manifest, ctx) => {
    const types = new Set<string>();
    for (const page of manifest.pages) {
      if (types.has(page.type)) {
        ctx.addIssue({ code: "custom", message: `页面类型重复：${page.type}`, path: ["pages"] });
      }
      types.add(page.type);
    }
  });

export type AdapterManifest = z.infer<typeof adapterManifestSchema>;
export type AdapterPage = z.infer<typeof adapterPageSchema>;

export function hostMatches(pattern: string, host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  const p = pattern.toLowerCase();
  if (p.startsWith("*.")) {
    const base = p.slice(2);
    return h === base || h.endsWith(`.${base}`);
  }
  return h === p;
}

export interface PageClassification {
  adapterId: string;
  adapterVersion: string;
  pageType: string;
  label: string;
  authRequired: boolean;
  resources: AdapterPage["resources"];
  suggestions: AdapterPage["suggestions"];
}

/** 判断地址属于哪个适配器的哪类页面：主机匹配且路径匹配，取优先级最高的；同优先级取先出现的。只认 http/https。 */
export function classifyPage(
  manifests: readonly AdapterManifest[],
  url: string,
): PageClassification | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  let best: { manifest: AdapterManifest; page: AdapterPage } | null = null;
  for (const manifest of manifests) {
    for (const page of manifest.pages) {
      if (!page.match.hosts.some((pattern) => hostMatches(pattern, parsed.hostname))) continue;
      const pathOk =
        page.match.paths.length === 0 ||
        page.match.paths.some((source) => new RegExp(source).test(parsed.pathname));
      if (!pathOk) continue;
      if (!best || page.match.priority > best.page.match.priority) best = { manifest, page };
    }
  }
  if (!best) return null;
  return {
    adapterId: best.manifest.id,
    adapterVersion: best.manifest.version,
    pageType: best.page.type,
    label: best.page.label,
    authRequired: best.page.authRequired,
    resources: best.page.resources,
    suggestions: best.page.suggestions,
  };
}
