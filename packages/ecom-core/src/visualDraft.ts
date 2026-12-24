// EcomPilot M4-8：聊天里的 AI 帮用户「填出图草稿」。
// AI 只能把主图 / 详情页 / 短视频的设置填好，放进「主图·详情」页面；**不能生成、不花钱**。
// 商品图由用户在页面上传，费用由用户看过后自己点生成。
import { z } from "zod";
import {
  DETAIL_MAX_SECTIONS,
  DETAIL_SOURCE_IMAGE,
  DETAIL_THEMES,
  MAIN_IMAGE_STYLES,
  overlayTextSchema,
  VIDEO_MOTIONS,
  VIDEO_RESOLUTIONS,
} from "./visual.js";

const styleIds = MAIN_IMAGE_STYLES.map((s) => s.id) as [string, ...string[]];
const motionIds = VIDEO_MOTIONS.map((m) => m.id) as [string, ...string[]];
const styleHelp = MAIN_IMAGE_STYLES.map((s) => `${s.id}=${s.label}`).join("，");
const motionHelp = VIDEO_MOTIONS.map((m) => `${m.id}=${m.label}`).join("，");

const common = {
  shopId: z
    .string()
    .trim()
    .max(100)
    .optional()
    .describe("出图记在哪个店铺下（ecom_list_shops 给的 ID）；不确定就不填"),
  product: z
    .string()
    .trim()
    .max(40)
    .default("")
    .describe("商品名，帮模型理解画面里是什么，如：不锈钢保温杯"),
  note: z.string().trim().max(200).default("").describe("给用户看的一句话说明：为什么这样安排"),
};

export const mainDraftInput = z.object({
  ...common,
  styles: z
    .array(z.enum(styleIds))
    .min(1)
    .max(6)
    .describe(`要出的主图风格（可多选）：${styleHelp}`),
  perStyle: z.number().int().min(1).max(4).default(1).describe("每种风格出几张（1～4）"),
  extra: z.string().trim().max(200).default("").describe("画面补充要求，如：加一点水珠"),
  overlay: overlayTextSchema
    .optional()
    .describe(
      "叠在图上的文字，程序原样画、不让模型画。template：none 不加文字，bottom-bar 底部横条（title ≤16 字、sellingPoints 最多 3 条每条 ≤12 字、price 价格），corner-price 角标价格（price、badge ≤6 字）。价格只写数字，不要编造，用户没给价格就不要填。",
    ),
});
export type MainDraftInput = z.input<typeof mainDraftInput>;

export const detailDraftInput = z.object({
  ...common,
  theme: z.enum(DETAIL_THEMES).default("light").describe("配色：light 浅色，dark 深色"),
  sections: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(12).describe("这一屏的标题，≤12 字"),
        text: z.string().trim().max(40).default("").describe("这一屏的说明，≤40 字"),
        style: z
          .enum([...styleIds, DETAIL_SOURCE_IMAGE] as [string, ...string[]])
          .default("studio")
          .describe(
            `这一屏画面的风格：${styleHelp}，${DETAIL_SOURCE_IMAGE}=直接用商品原图（不生成、不花钱）`,
          ),
      }),
    )
    .min(1)
    .max(DETAIL_MAX_SECTIONS)
    .describe(`详情页每一屏（1～${DETAIL_MAX_SECTIONS} 屏），一个卖点一屏`),
});
export type DetailDraftInput = z.input<typeof detailDraftInput>;

export const videoDraftInput = z
  .object({
    ...common,
    motion: z.enum(motionIds).default("turntable").describe(`镜头：${motionHelp}`),
    duration: z
      .union([z.literal(5), z.literal(10), z.literal(15)])
      .default(10)
      .describe("时长（秒）：5、10 或 15"),
    resolution: z.enum(VIDEO_RESOLUTIONS).default("1080p").describe("清晰度"),
    extra: z.string().trim().max(200).default("").describe("画面要求；motion 选 free 时必填"),
  })
  .refine((v) => v.motion !== "free" || v.extra.length > 0, {
    message: "镜头选了 free（自己描述）就要写 extra 画面要求",
    path: ["extra"],
  });
export type VideoDraftInput = z.input<typeof videoDraftInput>;

export type VisualDraftBody =
  | ({ kind: "main" } & z.infer<typeof mainDraftInput>)
  | ({ kind: "detail" } & z.infer<typeof detailDraftInput>)
  | ({ kind: "video" } & z.infer<typeof videoDraftInput>);
export type VisualDraftKind = VisualDraftBody["kind"];

/** 放在页面上等用户处理的草稿。 */
export type VisualDraft = VisualDraftBody & { id: string; createdAt: string };

/** 草稿会花几次「单价」：主图是张数，详情页是要生成的屏数，视频是秒数。 */
export function draftUnits(draft: VisualDraftBody): number {
  if (draft.kind === "main") return draft.styles.length * draft.perStyle;
  if (draft.kind === "detail")
    return draft.sections.filter((s) => s.style !== DETAIL_SOURCE_IMAGE).length;
  return draft.duration;
}
