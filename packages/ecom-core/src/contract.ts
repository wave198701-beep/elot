/**
 * ecom-core 对外契约。调用方只需知道这些；数据形状一律从 index.ts 导出的 zod schema 推导，不要另写平行的 interface。
 *
 * - shopPartitionKey(shopId)：店铺浏览器分区名 `persist:ecom-shop-<id>`。纯函数；ID 不合格时抛错。
 * - classifyPage(manifests, url)：地址属于哪个适配器的哪类页面；只认 http/https；匹配不到返回 null。纯函数。
 * - validateCollected(schema, raw)：采集脚本原始返回值 → 通过校验的数据，或原因码 + 字段问题。纯函数；
 *   失败结果里没有 data 字段，调用方不得把失败当成空数据入库。
 * - describeProvenance(provenance)：给人看的一行来源说明。纯函数。
 * - createCollectRuntime(ports, options)：一次采集请求 → 成功（数据、溯源、要入库的记录）或失败（原因码）。
 *   负责重复请求、店铺忙、页面地址/版本变化、页面匹配、登录、缓存、限速与配额、超时、取消、结果校验；
 *   窗口、脚本读取与执行由 ports 注入。不写数据库，调用方把结果交给 ecom-store.recordCollect。
 * - createRateLimiter()：按键限速（最小间隔）和每日配额（北京时间换天）；不能采时不占额度。
 * - analyzeTable(rows)：表格行 → 认出表格种类（店铺每日指标/商品/订单）和列，逐行转换校验；坏行带行号和原因，
 *   文件内重复只留第一行；只保留数据集里列出的字段。decodeTableText / parseCsv 负责字节和 CSV。纯函数。
 * - IMPORT_DATASET_SCHEMAS：可导入数据集的 schema 白名单，交给 ecom-store 的 datasets 选项。
 * - 授权（M3-8）：licensePayloadSchema、splitLicenseToken（拆授权码、校验载荷格式，签名由调用方用公钥验）、
 *   licenseState（有效 / 宽限期 / 过期 / 无效）、licenseCapabilities（过期后只读：能看数据，不采集、不回传、不定时）。
 */
export type { AdapterManifest, PageClassification } from "./adapterManifest.js";
export type {
  CollectFailure,
  CollectRequest,
  CollectResult,
  CollectSuccess,
  ValidationIssue,
} from "./collect.js";
export type { ShopId } from "./ids.js";
export type { Platform } from "./platform.js";
export type { FileProvenance, PageProvenance, Provenance } from "./provenance.js";
export type { ReasonCode } from "./reasons.js";
export type {
  CreateShopInput,
  LoginStatus,
  Shop,
  ShopLoginState,
  UpdateShopInput,
} from "./shop.js";
export type {
  EcomShopsBridge,
  ImportCommitResult,
  ImportPreview,
  ShopListItem,
  ShopsBridgeResult,
} from "./shopsBridge.js";
export type { LoginPageKind } from "./loginDetection.js";
export type { CollectedValidation } from "./validate.js";
export type {
  CollectOutcome,
  CollectRecord,
  CollectRuntime,
  CollectRuntimePorts,
  CollectSchemaBinding,
  CollectorSource,
  ShopPageState,
} from "./collectRuntime.js";
export type { RateDecision, RateLimit, RateLimiter } from "./rateLimiter.js";
export type { ImportDataset, ImportField, ImportFieldType } from "./importDatasets.js";
export type {
  BadRow,
  Cell,
  TableAnalysis,
  TableAnalysisResult,
  TableDetection,
} from "./tableImport.js";
// 给 AI 的电商工具（M1-7）：ecom_list_shops、ecom_query_records（白名单数据集，每行带 source）、
// ecom_collect（只在接了采集时出现）。runEcomTool 先按 zod 校验入参，不合格返回中文说明。
export type {
  AiCollectOutcome,
  AiDatasetInfo,
  AiRecordSummary,
  AiStoredRecord,
  EcomTool,
  EcomToolPorts,
} from "./aiTools.js";
// 采集来的数据（M1-8）：市场商品数据集、数据库数据集白名单（ECOM_DATASET_SCHEMAS）、
// 适配器 schema 名 → 数据 schema/数据集/拆分规则（ADAPTER_SCHEMA_BINDINGS）。
export type { ScrubCounts, ScrubResult } from "./sampleScrub.js";
// 指标口径表（M2-1）：METRICS 是唯一的指标定义来源；dailyMetricValue / periodMetricValue 从按天汇总算值，
// 比率类多天用合计分子 ÷ 合计分母。AI 工具 ecom_metrics 只按这里的口径算。
export type { DailyTotals, MetricDefinition, MetricDirection, MetricUnit } from "./metrics.js";
// 异常检测（M2-2）：detectAnomaly 按指标阈值（METRIC_THRESHOLDS）和前一天、上周同日比；缺数据标 missing，样本太小标 low_base。
export type { AnomalyFinding, AnomalyLevel, AnomalyThreshold, Comparison } from "./anomaly.js";
// 规则告警（M2-3）：evaluateAlerts 是纯函数；同一天同一店铺同一对象只出一条（key），推送据此去重。
export type { Alert, AlertRuleId, AlertSettings, AlertShopInput } from "./alerts.js";
// 日报（M2-4）：buildDailyReport 只按规则算数字（不经过 AI），renderReportMarkdown 转成保存、推送用的 Markdown。
export type { DailyReport, ReportShop, ReportShopInput, ReportSummaryRow } from "./report.js";
// 定时与补跑（M2-5）：dueReportDates 只算该生成哪些日期（北京时间到点、最多补 7 天、已有的跳过）。
export type { AutomationSettings, ScheduleSettings } from "./schedule.js";
// 飞书 / 钉钉推送（M2-6）：WebhookTarget 只含打码后的地址；地址原文和签名密钥只在主进程里加密保存。
export type { WebhookKind, WebhookTarget } from "./webhook.js";
// 竞品监控（M2-7）：只记关注的商品 ID，价格销量来自店铺窗口里采集的市场商品，不自己抓网页。
export type { CompetitorObservation, CompetitorSummary, CompetitorWatch } from "./competitors.js";
// 视觉素材（M4）：风格预设和主图提示词（要求画面不出任何文字）、要叠加的文字和逐字校验（overlayLines / verifyOverlay）、
// 错误分类、账单（一种风格一条，按单价 × 实际返回张数估算）。出图请求、图片文件、加密的 Key 在主进程 ecom-visual。
export type {
  MainImageRequest,
  MainImageStyle,
  OverlayText,
  VisualErrorCode,
  VisualJob,
  VisualProvider,
  VisualProviderSettings,
  VisualProviderView,
} from "./visual.js";
