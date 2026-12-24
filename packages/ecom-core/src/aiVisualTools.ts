// EcomPilot M4-8：给 AI 的出图工具。
// - 三个「填草稿」工具（主图、详情页、短视频）：只把设置放进「主图·详情」页面，不生成、不花钱；
//   用户在页面上传商品图、看过费用后自己点生成。
// - 一个只读的账单工具：最近出了什么图、花了多少钱（不给文件路径、不给 Key）。
import { PRODUCT_DISPLAY_NAME } from "./brand.generated.js";
import { z } from "zod";
import {
  findMotion,
  findStyle,
  type VisualJob,
  type VisualJobSummary,
  type VisualProviderView,
} from "./visual.js";
import {
  detailDraftInput,
  draftUnits,
  mainDraftInput,
  type VisualDraft,
  type VisualDraftBody,
  videoDraftInput,
} from "./visualDraft.js";

/** 出图工具用到的那部分电商工具接口（EcomToolPorts 的子集；不引用 aiTools，免得循环依赖）。 */
export interface VisualToolContext {
  listShops(): ReadonlyArray<{ shop: { id: string } }>;
  visual?: VisualToolPorts;
}

/** 和 EcomTool 同形状，由 aiTools 并进全部工具。 */
export interface VisualTool<I extends z.ZodType = z.ZodType> {
  name: string;
  title: string;
  description: string;
  input: I;
  run(ports: VisualToolContext, input: z.infer<I>): Promise<unknown> | unknown;
}

/** 主进程提供的出图接口（没有接时不提供出图工具）。 */
export interface VisualToolPorts {
  providers(): VisualProviderView[];
  ledger(): { jobs: VisualJob[]; summary: VisualJobSummary };
  /** 把草稿放到页面上（替换掉还没处理的旧草稿）。 */
  draft(body: VisualDraftBody): VisualDraft;
}

const KIND_PLACE: Record<VisualDraftBody["kind"], string> = {
  main: "主图",
  detail: "详情页长图",
  video: "短视频",
};

export const VISUAL_DRAFT_NEXT_STEP =
  `草稿已放进${PRODUCT_DISPLAY_NAME}「店铺 → 主图·详情」页面，还没有生成，也没有花钱。` +
  "请告诉用户：打开那个页面，点「填进表单」，上传商品实拍图，看过预计费用后自己点生成。" +
  "你不能替用户生成，也不要声称已经生成好了。";

/** 每家服务按单价算的预计费用；没设单价的给 null。 */
function estimates(ports: VisualToolPorts, draft: VisualDraftBody) {
  const units = draftUnits(draft);
  return ports
    .providers()
    .filter((p) => p.available && (draft.kind !== "video" || p.videoAvailable))
    .map((p) => {
      const unit = draft.kind === "video" ? p.settings.pricePerSecond : p.settings.pricePerImage;
      return {
        provider: p.label,
        hasKey: p.hasKey,
        estimatedCost: unit === null ? null : Math.round(unit * units * 100) / 100,
      };
    });
}

async function placeDraft(ports: VisualToolContext, body: VisualDraftBody) {
  if (!ports.visual) return { ok: false, message: "当前版本没有出图功能" };
  if (body.shopId && !ports.listShops().some((s) => s.shop.id === body.shopId)) {
    return { ok: false, message: "找不到这个店铺，请先用 ecom_list_shops 查看店铺 ID，或不填店铺" };
  }
  const draft = ports.visual.draft(body);
  const units = draftUnits(body);
  return {
    ok: true,
    draftId: draft.id,
    page: KIND_PLACE[body.kind],
    willGenerate:
      body.kind === "video"
        ? `${units} 秒视频`
        : `${units} 张图${body.kind === "detail" ? "（每屏一张）" : ""}`,
    estimates: estimates(ports.visual, body),
    note: "预计费用按出图设置里填的单价算；没填单价的显示 null。没填 API Key 的服务要用户先在页面上填。",
    next: VISUAL_DRAFT_NEXT_STEP,
  };
}

const mainDraftTool: VisualTool<typeof mainDraftInput> = {
  name: "ecom_visual_draft_main",
  title: "填主图草稿",
  description:
    "按对话帮用户填好主图的风格、张数、补充要求和叠字，放进「主图·详情」页面等用户确认。不会生成、不花钱；商品图由用户上传。叠字里的价格、卖点只能用用户给的，不要编造。",
  input: mainDraftInput,
  run: (ports, input) => placeDraft(ports, { kind: "main", ...input }),
};

const detailDraftTool: VisualTool<typeof detailDraftInput> = {
  name: "ecom_visual_draft_detail",
  title: "填详情页草稿",
  description:
    "按对话帮用户把详情页分成几屏（一个卖点一屏），写好每屏标题和说明、选好画面风格，放进「主图·详情」页面等用户确认。不会生成、不花钱。卖点只能用用户给的或商品明显具备的，不要编造功效和数据。",
  input: detailDraftInput,
  run: (ports, input) => placeDraft(ports, { kind: "detail", ...input }),
};

const videoDraftTool: VisualTool<typeof videoDraftInput> = {
  name: "ecom_visual_draft_video",
  title: "填短视频草稿",
  description:
    "按对话帮用户选好商品短视频的镜头、时长、清晰度和画面要求，放进「主图·详情」页面等用户确认。不会生成、不花钱。视频按秒计费，生成通常要 1～5 分钟。",
  input: videoDraftInput,
  run: (ports, input) => placeDraft(ports, { kind: "video", ...input }),
};

const ledgerInput = z.object({
  limit: z.number().int().min(1).max(50).default(20).describe("最近几条（1～50）"),
});

const KIND_LABEL: Record<VisualJob["kind"], string> = {
  main_image: "主图",
  detail_screen: "详情页画面",
  video: "短视频",
};

const ledgerTool: VisualTool<typeof ledgerInput> = {
  name: "ecom_visual_ledger",
  title: "查看出图账单",
  description:
    "查看最近的出图记录（主图、详情页画面、短视频）和费用汇总。费用是按用户填的单价估算的；记为 null 的是没设单价或服务商可能仍在计费（要到控制台核对）。",
  input: ledgerInput,
  run(ports, input) {
    if (!ports.visual) return { ok: false, message: "当前版本没有出图功能" };
    const { jobs, summary } = ports.visual.ledger();
    return {
      ok: true,
      summary: {
        runs: summary.jobs,
        images: summary.images,
        videoSeconds: summary.videoSeconds,
        knownCost: summary.cost,
        unpricedImages: summary.unpricedImages,
        unpricedSeconds: summary.unpricedSeconds,
        failed: summary.failed,
      },
      recent: jobs.slice(0, input.limit).map((job) => ({
        time: job.createdAt,
        kind: KIND_LABEL[job.kind],
        style:
          job.kind === "video"
            ? (findMotion(job.style)?.label ?? job.style)
            : (findStyle(job.style)?.label ?? job.style),
        provider: job.provider,
        model: job.model,
        amount: job.kind === "video" ? `${job.produced} 秒` : `${job.produced}/${job.requested} 张`,
        estimatedCost: job.estimatedCost,
        status: job.status,
        error: job.errorMessage,
      })),
      rule: "费用是估算，以服务商控制台为准。",
    };
  },
};

/** 出图相关的工具；没有接出图时为空。 */
export function visualTools(ports: Pick<VisualToolContext, "visual">): VisualTool[] {
  if (!ports.visual) return [];
  return [
    mainDraftTool as unknown as VisualTool,
    detailDraftTool as unknown as VisualTool,
    videoDraftTool as unknown as VisualTool,
    ledgerTool as unknown as VisualTool,
  ];
}
