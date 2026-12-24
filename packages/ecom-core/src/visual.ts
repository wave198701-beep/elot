// M4 视觉素材的纯函数部分：风格预设、出图提示词、文字叠加内容和校验、生成记录（账单）、错误分类、费用估算。
// 出图请求、图片文件、加密保存的 Key 在主进程（ecom-visual）；这里不碰网络和文件。
import { z } from "zod";

// ---------- 模型服务 ----------

export const VISUAL_PROVIDERS = ["bailian", "ark"] as const;
export type VisualProvider = (typeof VISUAL_PROVIDERS)[number];

export const VISUAL_PROVIDER_LABELS: Record<VisualProvider, string> = {
  bailian: "阿里云百炼（通义万相）",
  ark: "火山方舟（豆包 Seedream）",
};

/** 每家默认用的出图模型（可在设置里改）。 */
export const VISUAL_DEFAULT_MODELS: Record<VisualProvider, string> = {
  bailian: "wan2.7-image",
  ark: "doubao-seedream-5-5-261028",
};

/** 每家默认用的图生视频模型（可在设置里改；设置里留空 = 用这个）。
 * 百炼 wan2.7-i2v（文档推荐，2–15 秒）；方舟 Seedance 2.0（4–15 秒）。2026-12 按两家文档核对。 */
export const VISUAL_VIDEO_DEFAULT_MODELS: Record<VisualProvider, string> = {
  bailian: "wan2.7-i2v",
  ark: "doubao-seedance-2-0-260128",
};

/** 各家提示词字数上限（火山方舟文档：中文最多 300 字）；没写的不限。 */
export const VISUAL_PROMPT_LIMITS: Partial<Record<VisualProvider, number>> = { ark: 300 };

/** 各家默认服务地址（界面提示用）。 */
export const VISUAL_DEFAULT_BASES: Record<VisualProvider, string> = {
  bailian: "https://dashscope.aliyuncs.com",
  ark: "https://ark.cn-beijing.volces.com",
};

/** 每家的设置：Key 另外加密保存，这里只有是否已填。单价由用户按自己账户的价格填，用来估算费用。 */
export const visualProviderSettingsSchema = z.object({
  model: z.string().trim().min(1).max(100),
  /** 百炼的业务空间地址等；空 = 默认地址。只允许 https。 */
  baseUrl: z
    .string()
    .trim()
    .max(200)
    .refine(
      (value) => value === "" || /^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(value),
      "地址要以 https:// 开头，只写域名",
    )
    .default(""),
  /** 每张图的单价（元），null = 没填，账单里显示"未设单价"。 */
  pricePerImage: z.number().min(0).max(100).nullable().default(null),
  /** 图生视频模型；空 = 用 VISUAL_VIDEO_DEFAULT_MODELS。 */
  videoModel: z.string().trim().max(100).default(""),
  /** 视频每秒单价（元），null = 没填。 */
  pricePerSecond: z.number().min(0).max(100).nullable().default(null),
});
export type VisualProviderSettings = z.infer<typeof visualProviderSettingsSchema>;

/** 界面看到的模型服务状态（不含 Key 原文）。 */
export interface VisualProviderView {
  provider: VisualProvider;
  label: string;
  hasKey: boolean;
  /** 只显示末 4 位。 */
  keyHint: string | null;
  settings: VisualProviderSettings;
  /** 这一家现在能不能用（M4-5 之前火山方舟还没接）。 */
  available: boolean;
  /** 这一家的图生视频接好了没有。 */
  videoAvailable: boolean;
  /**
   * 现在能不能用这家出图（M4-14）：本机直连时看本机有没有 Key；
   * 走团队服务器时看服务器上有没有 Key（服务器连不上时再看本机）。
   */
  ready: boolean;
}

// ---------- 风格预设 ----------

export interface MainImageStyle {
  id: string;
  label: string;
  /** 画面描述（中文），拼进提示词。 */
  scene: string;
}

export const MAIN_IMAGE_STYLES: readonly MainImageStyle[] = [
  {
    id: "white",
    label: "纯白底主图",
    scene: "纯白色背景，商品居中，柔和均匀的棚拍光，轻微自然投影，干净简洁的电商主图",
  },
  {
    id: "studio",
    label: "高级质感棚拍",
    scene: "浅灰到米色的渐变背景，高级质感的商业棚拍布光，细腻的反光和阴影，突出材质",
  },
  {
    id: "home",
    label: "居家生活场景",
    scene: "温馨明亮的居家环境，木质桌面，窗边自然光，背景适度虚化，生活气息",
  },
  {
    id: "outdoor",
    label: "户外自然场景",
    scene: "户外自然环境，阳光明媚，草地或石面，清新通透，背景虚化",
  },
  {
    id: "festive",
    label: "节日促销氛围",
    scene: "红金色调的节日促销氛围，喜庆但不杂乱，彩带和光斑点缀在背景，商品是视觉中心",
  },
  {
    id: "minimal",
    label: "极简色块",
    scene: "大面积纯色块背景（莫兰迪色），几何台面，极简构图，留出上方或下方空白",
  },
] as const;

export function findStyle(id: string): MainImageStyle | undefined {
  return MAIN_IMAGE_STYLES.find((style) => style.id === id);
}

/**
 * 主图提示词：保持商品不变，只换场景；**明确要求画面里不要有任何文字**——
 * 价格、卖点等文字由程序叠加，保证 100% 准确。
 */
export function buildMainImagePrompt(input: {
  style: MainImageStyle;
  product: string;
  extra?: string;
}): string {
  const product = input.product.trim();
  const extra = input.extra?.trim();
  return [
    `以图1中的商品${product ? `（${product}）` : ""}为主体，生成一张淘宝/天猫电商主图，正方形构图。`,
    "商品的外观、形状、颜色、材质、图案和标志必须与图1完全一致，不要改动商品本身。",
    `画面：${input.style.scene}。`,
    extra ? `补充要求：${extra}。` : "",
    "画面中不要出现任何文字、数字、字母、价格、水印或 logo；画面四周留出适当空白。",
  ]
    .filter(Boolean)
    .join("");
}

// ---------- 文字叠加 ----------

export const OVERLAY_TEMPLATES = ["none", "bottom-bar", "corner-price"] as const;
export type OverlayTemplate = (typeof OVERLAY_TEMPLATES)[number];

export const OVERLAY_TEMPLATE_LABELS: Record<OverlayTemplate, string> = {
  none: "不加文字",
  "bottom-bar": "底部横条（标题 + 卖点 + 价格）",
  "corner-price": "角标价格（价格 + 角标）",
};

const shortText = (max: number) => z.string().trim().max(max);

/** 要叠加的文字（全部由用户输入，程序原样画上去）。 */
export const overlayTextSchema = z.object({
  template: z.enum(OVERLAY_TEMPLATES).default("bottom-bar"),
  title: shortText(16).default(""),
  sellingPoints: z.array(shortText(12)).max(3).default([]),
  /** 价格原文，例如 "99" 或 "99.9"；只允许数字和一个小数点。 */
  price: z
    .string()
    .trim()
    .max(9)
    .refine(
      (value) => value === "" || /^\d{1,6}(\.\d{1,2})?$/.test(value),
      "价格只能写数字，最多两位小数",
    )
    .default(""),
  priceLabel: shortText(6).default("到手价"),
  badge: shortText(6).default(""),
});
export type OverlayText = z.infer<typeof overlayTextSchema>;

/** 叠加后图上应有的每一段文字（按画的顺序）。渲染器按这个清单画，校验也按它比。 */
export function overlayLines(text: OverlayText): string[] {
  if (text.template === "none") return [];
  const lines: string[] = [];
  if (text.template === "bottom-bar" && text.title) lines.push(text.title);
  if (text.template === "bottom-bar") lines.push(...text.sellingPoints.filter(Boolean));
  if (text.price) lines.push(`${text.priceLabel}${text.priceLabel ? " " : ""}¥${text.price}`);
  if (text.badge) lines.push(text.badge);
  return lines;
}

/**
 * 逐字校验：渲染器报告实际画了哪些文字，必须和输入完全一致（顺序、内容都一样）。
 * 返回不一致的说明；空数组 = 100% 一致。
 */
export function verifyOverlay(expected: OverlayText, drawn: readonly string[]): string[] {
  const want = overlayLines(expected);
  const problems: string[] = [];
  if (want.length !== drawn.length)
    problems.push(`应画 ${want.length} 段文字，实际 ${drawn.length} 段`);
  want.forEach((line, index) => {
    if (drawn[index] !== line)
      problems.push(`第 ${index + 1} 段应为「${line}」，实际「${drawn[index] ?? ""}」`);
  });
  return problems;
}

// ---------- 生成请求 ----------

export const mainImageRequestSchema = z.object({
  shopId: z.string().trim().max(100).nullable().default(null),
  provider: z.enum(VISUAL_PROVIDERS),
  /** 实拍图：data:image/(png|jpeg|webp);base64,... ，界面读文件后传来。 */
  sourceImage: z
    .string()
    .max(20 * 1024 * 1024 * 1.4)
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, "请上传 PNG、JPG 或 WEBP 图片"),
  product: shortText(40).default(""),
  styles: z.array(z.string()).min(1, "至少选一种风格").max(6),
  /** 每种风格出几张。 */
  perStyle: z.number().int().min(1).max(4).default(1),
  extra: shortText(200).default(""),
  overlay: overlayTextSchema.prefault({ template: "none" }),
});
export type MainImageRequest = z.infer<typeof mainImageRequestSchema>;
/** 界面传来的原始请求（可省略带默认值的字段）。 */
export type MainImageRequestInput = z.input<typeof mainImageRequestSchema>;

// ---------- 详情页长图（M4-6） ----------
// 分两步：先按卖点一屏一屏出画面（每屏一次请求、一条账单，可单屏重做）；
// 再在本机把画面和文字排成 750 宽的屏、拼成长图（不调模型、不花钱，可反复拼）。

/** 淘宝 / 天猫手机详情页宽度。 */
export const DETAIL_PAGE_WIDTH = 750;
export const DETAIL_MAX_SECTIONS = 8;
export const DETAIL_THEMES = ["light", "dark"] as const;
export type DetailTheme = (typeof DETAIL_THEMES)[number];
export const DETAIL_THEME_LABELS: Record<DetailTheme, string> = {
  light: "浅色（白底黑字）",
  dark: "深色（黑底白字）",
};
/** 一屏的画面用原图，不生成。 */
export const DETAIL_SOURCE_IMAGE = "source";

const detailTextFields = {
  title: z.string().trim().min(1, "每屏都要写标题").max(12, "标题最多 12 个字"),
  text: z.string().trim().max(40, "说明最多 40 个字").default(""),
};

export const detailGenerateRequestSchema = z.object({
  shopId: z.string().trim().max(100).nullable().default(null),
  provider: z.enum(VISUAL_PROVIDERS),
  sourceImage: mainImageRequestSchema.shape.sourceImage,
  product: shortText(40).default(""),
  sections: z
    .array(
      z.object({
        /** 界面里这一屏的编号，结果按它对回去。 */
        key: z.string().trim().min(1).max(40),
        ...detailTextFields,
        style: z.string(),
      }),
    )
    .min(1, "至少要有一屏")
    .max(DETAIL_MAX_SECTIONS),
});
export type DetailGenerateRequest = z.infer<typeof detailGenerateRequestSchema>;
export type DetailGenerateRequestInput = z.input<typeof detailGenerateRequestSchema>;

export const detailComposeRequestSchema = z
  .object({
    shopId: z.string().trim().max(100).nullable().default(null),
    theme: z.enum(DETAIL_THEMES).default("light"),
    /** 用原图的屏要用到。 */
    sourceImage: mainImageRequestSchema.shape.sourceImage.nullable().default(null),
    sections: z
      .array(
        z.object({
          ...detailTextFields,
          /** 出图目录里的画面文件，或 DETAIL_SOURCE_IMAGE。 */
          image: z.string().min(1, "这一屏还没有画面"),
        }),
      )
      .min(1, "至少要有一屏")
      .max(DETAIL_MAX_SECTIONS),
  })
  .refine(
    (value) =>
      value.sourceImage !== null || value.sections.every((s) => s.image !== DETAIL_SOURCE_IMAGE),
    { message: "用原图的屏需要先上传商品实拍图", path: ["sourceImage"] },
  );
export type DetailComposeRequest = z.infer<typeof detailComposeRequestSchema>;
export type DetailComposeRequestInput = z.input<typeof detailComposeRequestSchema>;

/** 一屏画面的生成结果：成功时 image 是出图目录里的文件。 */
export interface DetailScreenResult {
  key: string;
  jobId: string;
  image: string | null;
  errorMessage: string | null;
}

export interface DetailComposeResult {
  folder: string;
  /** 每屏一张（750 宽 JPG），可逐张上传到详情页。 */
  screens: string[];
  /** 拼好的长图。 */
  long: string;
  height: number;
}

/** 一屏画面的提示词：突出这个卖点，画面里不出现任何文字。 */
export function buildDetailScreenPrompt(input: {
  style: MainImageStyle;
  product: string;
  title: string;
  text: string;
}): string {
  const product = input.product.trim();
  const point = [input.title.trim(), input.text.trim()].filter(Boolean).join("：");
  return [
    `以图1中的商品${product ? `（${product}）` : ""}为主体，生成一张电商详情页配图，正方形构图。`,
    "商品的外观、形状、颜色、材质、图案和标志必须与图1完全一致，不要改动商品本身。",
    `画面：${input.style.scene}。`,
    `画面要直观表现这个卖点：${point}。`,
    "画面中不要出现任何文字、数字、字母、价格、水印或 logo。",
  ].join("");
}

/** 一屏实际画的文字（标题一段，说明按行拆开）和输入逐字比对。 */
export function verifyDetailScreen(
  expected: { title: string; text: string },
  drawn: readonly string[],
): string[] {
  const problems: string[] = [];
  const [title, ...lines] = drawn;
  if (title !== expected.title.trim())
    problems.push(`标题应为「${expected.title.trim()}」，实际「${title ?? ""}」`);
  const text = lines.join("");
  if (text !== expected.text.trim())
    problems.push(`说明应为「${expected.text.trim()}」，实际「${text}」`);
  return problems;
}

// ---------- 短视频（M4-7） ----------
// 一张商品图做首帧，生成一段短视频（异步任务，通常 1～5 分钟）。一条视频 = 一条账单，按秒计费。

export const VIDEO_DURATIONS = [5, 10, 15] as const;
export const VIDEO_RESOLUTIONS = ["720p", "1080p"] as const;
export type VideoResolution = (typeof VIDEO_RESOLUTIONS)[number];

export interface VideoMotion {
  id: string;
  label: string;
  /** 写进提示词的镜头和动作描述。 */
  motion: string;
}

export const VIDEO_MOTIONS: readonly VideoMotion[] = [
  {
    id: "turntable",
    label: "360° 旋转展示",
    motion: "商品在干净的背景前缓慢匀速旋转一周，镜头固定，光线柔和，完整展示商品各个角度",
  },
  {
    id: "push-in",
    label: "推近看细节",
    motion: "镜头从商品全貌缓慢推近，依次扫过材质、做工和关键细节，最后停在商品正面",
  },
  {
    id: "lifestyle",
    label: "生活场景",
    motion: "商品放在真实自然的生活场景中，镜头缓慢平移，人物手部自然地拿起并使用商品",
  },
  {
    id: "free",
    label: "自己描述",
    motion: "",
  },
];

export function findMotion(id: string): VideoMotion | undefined {
  return VIDEO_MOTIONS.find((motion) => motion.id === id);
}

export const videoRequestSchema = z
  .object({
    shopId: z.string().trim().max(100).nullable().default(null),
    provider: z.enum(VISUAL_PROVIDERS),
    sourceImage: mainImageRequestSchema.shape.sourceImage,
    product: shortText(40).default(""),
    motion: z.string().default("turntable"),
    extra: shortText(200).default(""),
    duration: z
      .number()
      .int()
      .refine(
        (v) => (VIDEO_DURATIONS as readonly number[]).includes(v),
        "时长只能选 5、10 或 15 秒",
      )
      .default(10),
    resolution: z.enum(VIDEO_RESOLUTIONS).default("1080p"),
  })
  .refine((value) => value.motion !== "free" || value.extra.length > 0, {
    message: "选了「自己描述」就要写画面要求",
    path: ["extra"],
  });
export type VideoRequest = z.infer<typeof videoRequestSchema>;
export type VideoRequestInput = z.input<typeof videoRequestSchema>;

/** 视频提示词：商品和首帧一致，画面里不出现字幕和文字。 */
export function buildVideoPrompt(input: {
  motion: VideoMotion;
  product: string;
  extra?: string;
}): string {
  const product = input.product.trim();
  const extra = input.extra?.trim();
  return [
    `以首帧图片中的商品${product ? `（${product}）` : ""}为主体，生成一段电商商品展示短视频。`,
    "商品的外观、形状、颜色、材质、图案和标志必须始终与首帧完全一致，不要变形，不要换成别的商品。",
    input.motion.motion ? `画面：${input.motion.motion}。` : "",
    extra ? `${input.motion.motion ? "补充要求" : "画面"}：${extra}。` : "",
    "画面中不要出现字幕、文字、数字、价格、水印或 logo；运镜平稳，不要闪烁。",
  ]
    .filter(Boolean)
    .join("");
}

/** 费用估算：每秒单价 × 计费秒数。 */
export function estimateVideoCost(pricePerSecond: number | null, seconds: number): number | null {
  if (pricePerSecond === null) return null;
  return Math.round(pricePerSecond * seconds * 100) / 100;
}

// ---------- 错误 ----------

export const VISUAL_ERROR_CODES = [
  "no_key",
  "bad_key",
  "quota",
  "moderation",
  "invalid_input",
  "timeout",
  "network",
  "server",
  "cancelled",
  "overlay_mismatch",
] as const;
export type VisualErrorCode = (typeof VISUAL_ERROR_CODES)[number];

export const VISUAL_ERROR_MESSAGES: Record<VisualErrorCode, string> = {
  no_key: "还没填 API Key，请先在「出图设置」里填写",
  bad_key: "API Key 不对或已失效，请检查后重新填写",
  quota: "账户余额或额度不足，或请求太频繁，请到模型服务控制台查看",
  moderation: "图片或描述没通过内容审核，请换一张图或改一下描述",
  invalid_input: "参数不符合要求（图片格式、尺寸或描述），请检查",
  timeout: "等待超时，模型服务没有按时返回结果",
  network: "连不上模型服务，请检查网络",
  server: "模型服务出错了，请稍后再试",
  cancelled: "已取消",
  overlay_mismatch: "叠加的文字和输入不一致，已作废",
};

/** 按 HTTP 状态和服务返回的错误码分类（两家的码不同，这里统一）。 */
export function classifyVisualError(
  status: number | null,
  code: string | null | undefined,
): VisualErrorCode {
  const c = (code ?? "").toLowerCase();
  if (
    c.includes("datainspection") ||
    c.includes("sensitive") ||
    c.includes("moderation") ||
    c.includes("risk")
  ) {
    return "moderation";
  }
  // 欠费（方舟等返回 403 + Overdue 一类的码）算额度问题，不算 Key 错。
  if (c.includes("overdue") || c.includes("arrearage")) return "quota";
  if (
    status === 401 ||
    status === 403 ||
    c.includes("apikey") ||
    c.includes("authentication") ||
    c.includes("unauthorized")
  ) {
    return "bad_key";
  }
  if (
    status === 429 ||
    c.includes("throttl") ||
    c.includes("quota") ||
    c.includes("arrearage") ||
    c.includes("ratelimit") ||
    c.includes("insufficient")
  ) {
    return "quota";
  }
  if (status === 400 || c.includes("invalidparameter") || c.includes("invalid"))
    return "invalid_input";
  if (status === null) return "network";
  return "server";
}

// ---------- 账单 ----------

export const VISUAL_JOB_STATUSES = ["running", "succeeded", "partial", "failed"] as const;
/** main_image：一种风格的主图；detail_screen：详情页的一屏画面；video：一条短视频（张数字段记秒数）。 */
export const VISUAL_JOB_KINDS = ["main_image", "detail_screen", "video"] as const;
export type VisualJobKind = (typeof VISUAL_JOB_KINDS)[number];
export type VisualJobStatus = (typeof VISUAL_JOB_STATUSES)[number];

/** 一次生成（一种风格一行）= 账单里的一条。 */
export interface VisualJob {
  id: string;
  createdAt: string;
  finishedAt: string | null;
  shopId: string | null;
  kind: VisualJobKind;
  provider: VisualProvider;
  model: string;
  style: string;
  requested: number;
  /** 模型服务实际返回的张数（计费张数）。 */
  produced: number;
  status: VisualJobStatus;
  errorCode: VisualErrorCode | null;
  errorMessage: string | null;
  /** 估算费用（元）；没填单价时为 null。 */
  estimatedCost: number | null;
  /** 生成的图片文件（叠字后的成品）。 */
  outputs: string[];
  /** 服务商返回的请求编号，方便到控制台对账。 */
  requestId: string | null;
}

/** 费用估算：单价 × 实际返回张数，保留两位小数。失败的请求服务商不收费，记 0。 */
export function estimateVisualCost(pricePerImage: number | null, produced: number): number | null {
  if (pricePerImage === null) return null;
  return Math.round(pricePerImage * produced * 100) / 100;
}

export interface VisualJobSummary {
  jobs: number;
  images: number;
  cost: number;
  unpricedImages: number;
  failed: number;
  /** 视频按秒计（不算进张数）。 */
  videoSeconds: number;
  unpricedSeconds: number;
}

/** 账单汇总：张数、视频秒数、已知费用合计、未设单价的张数和秒数。 */
export function summarizeVisualJobs(jobs: readonly VisualJob[]): VisualJobSummary {
  let images = 0;
  let videoSeconds = 0;
  let cost = 0;
  let unpricedImages = 0;
  let unpricedSeconds = 0;
  let failed = 0;
  for (const job of jobs) {
    const video = job.kind === "video";
    if (video) videoSeconds += job.produced;
    else images += job.produced;
    if (job.estimatedCost === null) {
      if (video) unpricedSeconds += job.produced;
      else unpricedImages += job.produced;
    } else cost += job.estimatedCost;
    if (job.status === "failed") failed += 1;
  }
  return {
    jobs: jobs.length,
    images,
    cost: Math.round(cost * 100) / 100,
    unpricedImages,
    failed,
    videoSeconds,
    unpricedSeconds,
  };
}
