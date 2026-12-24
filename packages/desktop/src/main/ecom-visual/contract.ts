/**
 * ecom-visual 对外契约（M4 视觉素材，主进程）。
 *
 * - createVisualSettings({ dataDir, box })：每家模型服务的模型、地址、单价；API Key 用 safeStorage 加密存
 *   `<数据目录>/ecom/visual-settings.json`，view() 只给末 4 位；resolve(provider) 只给主进程发请求用。
 * - createBailianClient({ fetch })：通义万相异步任务 + 轮询（最长 5 分钟），下载结果图；错误按 ecom-core 分类，不重试。
 * - openVisualJobs(file)：账单表（一种风格一条）；启动时把上次没跑完的记为中断。
 * - createVisualService({ settings, jobs, providers, overlay, emit })：主图生成。一种风格一个请求，按顺序；
 *   叠字后按 verifyOverlay 逐字校验，不一致的图作废（overlay_mismatch）；Key 错 / 额度不够时停止后面的风格；可取消。
 * - createOverlayRenderer({ fontFile, runInPage })：在隐藏页面里用 Canvas 画字（Noto Sans SC，从系统字体目录读，
 *   找不到明确报错）；字太长缩字号，不截断；返回成品 PNG 和实际画的每段文字。
 * - 详情页（M4-6）：service.generateDetailScreens 每屏一次请求、一条账单（kind = detail_screen），画面原样存下；
 *   service.composeDetailPage 在本机用 createDetailRenderer 排版（750 宽：画面 + 标题 + 说明，说明逐字换行不截断），
 *   按 verifyDetailScreen 逐字校验，输出每屏 JPG 和拼好的长图；不调模型、不记账。只读出图目录里的画面（insideVisualDir）。
 * - 短视频（M4-7）：createBailianVideoClient / createArkVideoClient 提交图生视频任务、轮询（最长 20 分钟）、下载 mp4；
 *   service.generateVideo 一条视频一条账单（kind = video，张数字段记秒数，费用 = 每秒单价 × 计费秒数），
 *   任务一提交就把任务编号写进账单；提交后取消或超时只是不再等，费用记"未知"（服务商可能仍会计费）。
 * - AI 出图草稿（M4-8）：createVisualDrafts 在内存里放 AI 填的最新一份草稿（只是表单设置，不含图片和 Key），
 *   等界面「填进表单」或「不用了」。AI 不能调用生成，生成永远由用户在页面上点。
 * - 经团队服务器（M4-14）：createVisualRoute 记出图方式（`<数据目录>/ecom/visual-route.json`）；选了团队服务器时，
 *   Key 换成团队登录令牌、地址换成 `<服务器>/api/visual/relay/<服务商>`，服务器换上它那里的 Key 并扣团队点数；
 *   服务器连不上（/api/health，15 秒缓存）这次改用本机直连，没登录直接报错。relayErrorOf 把服务器自己的错误
 *   （点数不够、没填 Key、登录过期）的中文说明原样给用户。
 */
export type { GenerateInput, GenerateResult, VisualFetch } from "./bailian.js";
export type { VisualJobs } from "./jobs.js";
export type { VisualDrafts } from "./drafts.js";
export type { VideoClient, VideoInput, VideoResult } from "./video.js";
export type { SecretBox, VisualSettings } from "./settings.js";
export type {
  DetailRenderer,
  OverlayRenderer,
  VisualProgress,
  VisualProviderClient,
  VisualService,
} from "./service.js";
export type { RunInPage } from "./overlay.js";
export type { TeamSession, VisualRoute, VisualRouteDecision } from "./route.js";
