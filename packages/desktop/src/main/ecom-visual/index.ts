// ecom-visual 入口：视觉素材（M4）主进程部分。规则和类型在 ecom-core/visual.ts。
export { ARK_DEFAULT_BASE, ARK_PROMPT_MAX, createArkClient } from "./ark.js";
export { BAILIAN_DEFAULT_BASE, createBailianClient } from "./bailian.js";
export type { GenerateInput, GenerateResult, VisualFetch } from "./bailian.js";
export { createVisualDrafts } from "./drafts.js";
export type { VisualDrafts } from "./drafts.js";
export { relayErrorOf, VisualError } from "./errors.js";
export { createVisualRoute, visualRoutePath } from "./route.js";
export type { TeamSession, VisualRoute, VisualRouteDecision } from "./route.js";
export { openVisualJobs, visualDbPath } from "./jobs.js";
export type { VisualJobs } from "./jobs.js";
export {
  AVAILABLE_PROVIDERS,
  createVisualSettings,
  VIDEO_PROVIDERS,
  visualSettingsPath,
} from "./settings.js";
export type { SecretBox, VisualSettings } from "./settings.js";
export { createVisualService, insideVisualDir, localTime, MAIN_IMAGE_SIZE } from "./service.js";
export type {
  DetailRenderer,
  OverlayRenderer,
  VisualProgress,
  VisualProviderClient,
  VisualService,
} from "./service.js";
export {
  createOverlayRenderer,
  defaultFontCandidates,
  findOverlayFont,
  OVERLAY_FONT_FAMILY,
  OVERLAY_PAGE_SCRIPT,
} from "./overlay.js";
export type { RunInPage } from "./overlay.js";
export {
  ARK_VIDEO_DEFAULT_BASE,
  BAILIAN_VIDEO_DEFAULT_BASE,
  bailianLegacyVideoModel,
  createArkVideoClient,
  createBailianVideoClient,
  SUBMITTED_STOP_MESSAGE,
} from "./video.js";
export type { VideoClient, VideoInput, VideoResult } from "./video.js";
export { createDetailRenderer, DETAIL_SCREEN_SCRIPT, DETAIL_STITCH_SCRIPT } from "./detail.js";
