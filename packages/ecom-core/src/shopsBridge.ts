// 界面 ↔ 主进程的店铺管理通道：频道名和桥接接口只在这里定义，preload 与界面共用。
import type {
  EmployeeModelChoice,
  ModelCenterProvider,
  ModelCenterTestResult,
  ModelCenterView,
} from "./modelCenter.js";
import type { ClaudeApiProvider, ClaudeApiView, ExternalChatMode } from "./claudeApi.js";
import type { PointEntryView, VisualChannel, VisualRouteView } from "./visualTeam.js";
import type { ChatModelChoice, ChatTurnModel } from "./chatModel.js";
import type { BackupView } from "./backup.js";
import type { DailyReport } from "./report.js";
import type { AutomationSettings } from "./schedule.js";
import type { WebhookKind, WebhookTarget } from "./webhook.js";
import type { CompetitorSummary, CompetitorWatch } from "./competitors.js";
import type { EmployeeTaskId, EmployeeTaskSetting, EmployeesView } from "./employees.js";
import type { ActionRequest, AllowedItem, Promo } from "./priceGuard.js";
import type { ApprovalDecision } from "./shopActions.js";
import type { LicenseCapabilities, LicenseState } from "./license.js";
import type { CreateShopInput, Shop, ShopLoginState, UpdateShopInput } from "./shop.js";
import type {
  DetailComposeRequestInput,
  DetailComposeResult,
  DetailGenerateRequestInput,
  DetailScreenResult,
  MainImageRequestInput,
  VideoRequestInput,
  VisualJob,
  VisualJobSummary,
  VisualProvider,
  VisualProviderSettings,
  VisualProviderView,
} from "./visual.js";
import type { VisualDraft } from "./visualDraft.js";

export const ECOM_SHOPS_CHANNELS = {
  list: "ecom:shops:list",
  create: "ecom:shops:create",
  update: "ecom:shops:update",
  remove: "ecom:shops:remove",
  open: "ecom:shops:open",
  check: "ecom:shops:check",
  importPreview: "ecom:shops:import-preview",
  importCommit: "ecom:shops:import-commit",
  saveSample: "ecom:shops:save-sample",
  reportList: "ecom:shops:report-list",
  reportGenerate: "ecom:shops:report-generate",
  reportRead: "ecom:shops:report-read",
  automationGet: "ecom:shops:automation-get",
  automationSet: "ecom:shops:automation-set",
  webhookList: "ecom:shops:webhook-list",
  webhookSave: "ecom:shops:webhook-save",
  webhookRemove: "ecom:shops:webhook-remove",
  webhookTest: "ecom:shops:webhook-test",
  reportPush: "ecom:shops:report-push",
  competitorList: "ecom:shops:competitor-list",
  competitorAdd: "ecom:shops:competitor-add",
  competitorRemove: "ecom:shops:competitor-remove",
  teamStatus: "ecom:shops:team-status",
  teamConnect: "ecom:shops:team-connect",
  teamLogin: "ecom:shops:team-login",
  teamLogout: "ecom:shops:team-logout",
  teamServerShops: "ecom:shops:team-server-shops",
  teamSetMapping: "ecom:shops:team-set-mapping",
  teamUpload: "ecom:shops:team-upload",
  teamNodePair: "ecom:shops:team-node-pair",
  teamNodeSetEnabled: "ecom:shops:team-node-set-enabled",
  teamNodeUnpair: "ecom:shops:team-node-unpair",
  externalAgentsStatus: "ecom:shops:external-agents-status",
  externalAgentConnect: "ecom:shops:external-agent-connect",
  externalAgentDisconnect: "ecom:shops:external-agent-disconnect",
  externalChatStart: "ecom:shops:external-chat-start",
  externalChatSend: "ecom:shops:external-chat-send",
  externalChatInterrupt: "ecom:shops:external-chat-interrupt",
  externalChatClose: "ecom:shops:external-chat-close",
  externalChatEvent: "ecom:shops:external-chat-event",
  claudeApiView: "ecom:shops:claude-api-view",
  claudeApiSave: "ecom:shops:claude-api-save",
  claudeApiSetKey: "ecom:shops:claude-api-set-key",
  claudeApiClearKey: "ecom:shops:claude-api-clear-key",
  modelCenterView: "ecom:shops:model-center-view",
  modelCenterSave: "ecom:shops:model-center-save",
  modelCenterSetKey: "ecom:shops:model-center-set-key",
  modelCenterClearKey: "ecom:shops:model-center-clear-key",
  modelCenterTest: "ecom:shops:model-center-test",
  modelCenterEmployees: "ecom:shops:model-center-employees",
  modelCenterLinkChat: "ecom:shops:model-center-link-chat",
  problemReport: "ecom:shops:problem-report",
  backupView: "ecom:shops:backup-view",
  backupCreate: "ecom:shops:backup-create",
  backupRestore: "ecom:shops:backup-restore",
  backupFolder: "ecom:shops:backup-folder",
  visualRoute: "ecom:shops:visual-route",
  visualSetChannel: "ecom:shops:visual-set-channel",
  teamVisualSetKey: "ecom:shops:team-visual-set-key",
  teamVisualClearKey: "ecom:shops:team-visual-clear-key",
  teamVisualSetPrice: "ecom:shops:team-visual-set-price",
  teamVisualTopup: "ecom:shops:team-visual-topup",
  teamVisualLedger: "ecom:shops:team-visual-ledger",
  visualProviders: "ecom:shops:visual-providers",
  visualSaveSettings: "ecom:shops:visual-save-settings",
  visualSetKey: "ecom:shops:visual-set-key",
  visualClearKey: "ecom:shops:visual-clear-key",
  visualGenerate: "ecom:shops:visual-generate",
  visualCancel: "ecom:shops:visual-cancel",
  visualJobs: "ecom:shops:visual-jobs",
  visualReadImage: "ecom:shops:visual-read-image",
  visualShowFile: "ecom:shops:visual-show-file",
  visualProgress: "ecom:shops:visual-progress",
  visualDetailGenerate: "ecom:shops:visual-detail-generate",
  visualDetailCompose: "ecom:shops:visual-detail-compose",
  visualVideoGenerate: "ecom:shops:visual-video-generate",
  visualDraft: "ecom:shops:visual-draft",
  visualDraftTake: "ecom:shops:visual-draft-take",
  visualDraftDismiss: "ecom:shops:visual-draft-dismiss",
  employeesView: "ecom:shops:employees-view",
  employeesSetTask: "ecom:shops:employees-set-task",
  employeesSetPaused: "ecom:shops:employees-set-paused",
  employeesRunNow: "ecom:shops:employees-run-now",
  employeesSetReviewUrl: "ecom:shops:employees-set-review-url",
  employeesSetOptions: "ecom:shops:employees-set-options",
  approvalDecide: "ecom:shops:approval-decide",
  approvalCreate: "ecom:shops:approval-create",
  approvalShot: "ecom:shops:approval-shot",
  allowedItemSave: "ecom:shops:allowed-item-save",
  allowedItemRemove: "ecom:shops:allowed-item-remove",
  promoSave: "ecom:shops:promo-save",
  promoRemove: "ecom:shops:promo-remove",
  changed: "ecom:shops:changed",
} as const;

/** 列表里的一行：店铺、登录状态、店铺窗口是否开着。 */
export interface ShopListItem {
  shop: Shop;
  login: ShopLoginState;
  windowOpen: boolean;
}

/** 导入预览：认成了哪种表、列怎么对应、多少行能导入、坏行原因（最多 200 条）。确认前不写库。 */
export interface ImportPreview {
  /** 确认导入时带回来；10 分钟内有效。 */
  token: string;
  fileName: string;
  /** Excel 里实际用的工作表名；CSV 为空。 */
  sheetName: string;
  datasetLabel: string;
  columns: Array<{ header: string; field: string }>;
  /** 没用上、不会保存的列。 */
  ignored: string[];
  totalRows: number;
  goodRows: number;
  badRowCount: number;
  badRows: Array<{ line: number; message: string }>;
}

export interface ImportCommitResult {
  datasetLabel: string;
  inserted: number;
  updated: number;
  unchanged: number;
  skipped: number;
}

/** 保存的页面样本（已去掉昵称、手机号等个人信息）。 */
export interface SavedSample {
  fileName: string;
  /** 完整路径，界面显示给用户。 */
  path: string;
  url: string;
  /** 页面对应的采集规则（没有对应规则时为空）。 */
  pageLabel: string;
  /** 换掉了多少处个人信息。 */
  scrubbed: number;
}

/** 已保存的日报（列表里的一项）。 */
export interface ReportListItem {
  date: string;
  generatedAt: string;
  shopCount: number;
  alertCount: { alert: number; warn: number };
}

/** 团队服务器上的授权（M3-9，桌面端用服务器公钥离线校验后得出）。 */
export interface TeamLicenseView {
  state: LicenseState;
  stateLabel: string;
  planLabel: string | null;
  daysLeft: number;
  expiresAt: string | null;
  capabilities: LicenseCapabilities;
  limits: { seats: number; maxShops: number; maxNodes: number } | null;
}

/** 这台电脑作为采集节点的状态（M3-9b）。 */
export interface TeamNodeView {
  paired: boolean;
  name: string | null;
  enabled: boolean;
  /** 现在持有租约的店（只有这些店由这台电脑采集和回传）。 */
  heldShops: Array<{ localShopId: string; serverShopName: string; remainingMs: number }>;
}

/** 本机的外部 AI 程序（M4-0a）：官方 Claude Code、Codex，由用户自己安装和登录。 */
export const EXTERNAL_AGENT_IDS = ["claude", "codex"] as const;
export type ExternalAgentId = (typeof EXTERNAL_AGENT_IDS)[number];

/** 外部 AI 的状态。EcomPilot 只调用官方程序，不读取、不保存它们的登录凭证。 */
export interface ExternalAgentStatus {
  agent: ExternalAgentId;
  label: string;
  installed: boolean;
  version: string | null;
  /** null：查不出来。 */
  loggedIn: boolean | null;
  /** 电商工具是否已登记进它的用户级 MCP 配置（并指向本机这份 EcomPilot）。 */
  connected: boolean;
}

/**
 * 外部 AI 对话的事件（M4-0b），主进程推给界面：
 * - delta：回答的文字片段；tool：调用了哪个电商工具；done：这一轮答完（status 说明结果）；
 * - error：出错（会话可能已结束，ended 为 true 时要重新开始）。
 */
export type ExternalChatEvent =
  | { sessionId: string; kind: "delta"; text: string }
  | { sessionId: string; kind: "tool"; tool: string }
  | {
      sessionId: string;
      kind: "done";
      status: "completed" | "interrupted" | "failed";
      message?: string;
    }
  | { sessionId: string; kind: "error"; message: string; ended: boolean };

/** 团队服务器连接状态（M3-9）。 */
export interface TeamServerStatus {
  serverUrl: string | null;
  loggedIn: boolean;
  user: { username: string; displayName: string; role: string } | null;
  teamName: string | null;
  license: TeamLicenseView;
  node: TeamNodeView;
  /** 系统加密可用才能保存登录。 */
  encryptionAvailable: boolean;
  /** 本机每个店对应的服务器店铺和最近一次回传。 */
  shops: Array<{
    localShopId: string;
    localName: string;
    serverShopId: string | null;
    serverShopName: string | null;
    lastUpload: { at: string; sent: number; ok: boolean; message: string } | null;
  }>;
}

export interface ServerShopOption {
  id: string;
  name: string;
  platform: string;
}

/** 单个导入文件上限 20 MB。 */
export const MAX_IMPORT_FILE_BYTES = 20 * 1024 * 1024;

/** 主进程返回给界面的结果：失败时只给中文说明，界面照抄显示。 */
export type ShopsBridgeResult<T> = { ok: true; value: T } | { ok: false; message: string };

/** preload 以 `window.ecomShops` 暴露的接口。 */
export interface EcomShopsBridge {
  list(): Promise<ShopsBridgeResult<ShopListItem[]>>;
  create(input: CreateShopInput): Promise<ShopsBridgeResult<Shop>>;
  update(input: UpdateShopInput): Promise<ShopsBridgeResult<Shop>>;
  /** 删除店铺：关闭它的窗口、清掉它的登录数据；已采集的数据保留。 */
  remove(shopId: string): Promise<ShopsBridgeResult<null>>;
  /** 打开（或聚焦）店铺窗口。 */
  open(shopId: string): Promise<ShopsBridgeResult<null>>;
  /** 检查登录：窗口开着看当前地址，没开就在后台打开起始页看是否跳到登录页。同一店铺 30 秒内只能查一次。 */
  check(shopId: string): Promise<ShopsBridgeResult<ShopLoginState>>;
  /** 导入表格第一步：解析并预览，不写库。支持 .csv 和 .xlsx，最大 20 MB。 */
  importPreview(
    shopId: string,
    fileName: string,
    bytes: Uint8Array,
  ): Promise<ShopsBridgeResult<ImportPreview>>;
  /** 导入表格第二步：把预览里能导入的行写进这个店铺的数据（按去重键新增或更新）。 */
  importCommit(token: string): Promise<ShopsBridgeResult<ImportCommitResult>>;
  /** 把店铺窗口当前页面存成离线测试样本（去掉昵称、手机号、邮箱、身份证号、登录令牌），保存后在文件夹里选中它。 */
  saveSample(shopId: string): Promise<ShopsBridgeResult<SavedSample>>;
  /** 已保存的日报，新的在前。 */
  reportList(): Promise<ShopsBridgeResult<ReportListItem[]>>;
  /** 生成并保存某天（YYYY-MM-DD）的日报，同一天再生成会覆盖。 */
  reportGenerate(date: string): Promise<ShopsBridgeResult<DailyReport>>;
  /** 读取已保存的日报。 */
  reportRead(
    date: string,
  ): Promise<ShopsBridgeResult<{ report: DailyReport; markdown: string; path: string }>>;
  /** 自动化设置：定时生成日报、告警阈值（M2-5）。 */
  automationGet(): Promise<ShopsBridgeResult<AutomationSettings>>;
  /** 改一部分自动化设置，返回改后的全部设置。 */
  automationSet(patch: {
    schedule?: Partial<AutomationSettings["schedule"]>;
    alerts?: Partial<AutomationSettings["alerts"]>;
  }): Promise<ShopsBridgeResult<AutomationSettings>>;
  /** 飞书 / 钉钉推送目标（M2-6），地址已打码。 */
  webhookList(): Promise<ShopsBridgeResult<WebhookTarget[]>>;
  /** 新建或修改推送目标；修改时 url、secret 不填表示不变，secret 为空字符串表示去掉签名。 */
  webhookSave(input: {
    id?: string;
    kind: WebhookKind;
    name: string;
    enabled: boolean;
    url?: string;
    secret?: string;
  }): Promise<ShopsBridgeResult<WebhookTarget>>;
  webhookRemove(id: string): Promise<ShopsBridgeResult<null>>;
  /** 发一条测试消息。 */
  webhookTest(id: string): Promise<ShopsBridgeResult<{ ok: boolean; message: string }>>;
  /** 把某天的日报推到所有打开的目标（手动推送，同一天也会重推）。 */
  reportPush(
    date: string,
  ): Promise<ShopsBridgeResult<Array<{ id: string; name: string; ok: boolean; message: string }>>>;
  /** 关注的竞品和最近 30 天的变化（M2-7），按店铺分组。 */
  competitorList(): Promise<
    ShopsBridgeResult<Array<{ shopId: string; shop: string; items: CompetitorSummary[] }>>
  >;
  /** 关注竞品：item 可以是商品 ID 或淘宝/天猫商品链接。 */
  competitorAdd(input: {
    shopId: string;
    item: string;
    label: string;
  }): Promise<ShopsBridgeResult<CompetitorWatch>>;
  competitorRemove(shopId: string, itemId: string): Promise<ShopsBridgeResult<null>>;
  /** 团队服务器（M3-9）：连接状态、授权（离线校验）、店铺对应和回传情况。 */
  teamStatus(): Promise<ShopsBridgeResult<TeamServerStatus>>;
  /** 连接（或换）服务器地址；换地址会清掉登录和店铺对应关系。 */
  teamConnect(serverUrl: string): Promise<ShopsBridgeResult<TeamServerStatus>>;
  /** 登录：密码只用来换登录令牌，不保存。 */
  teamLogin(username: string, password: string): Promise<ShopsBridgeResult<TeamServerStatus>>;
  teamLogout(): Promise<ShopsBridgeResult<TeamServerStatus>>;
  /** 服务器上自己能看的店铺（用来选对应关系）。 */
  teamServerShops(): Promise<ShopsBridgeResult<ServerShopOption[]>>;
  /** 本机店铺对应到服务器店铺；serverShopId 为 null 取消。 */
  teamSetMapping(
    localShopId: string,
    serverShopId: string | null,
  ): Promise<ShopsBridgeResult<TeamServerStatus>>;
  /** 把一个店的新数据回传到服务器。 */
  teamUpload(localShopId: string): Promise<ShopsBridgeResult<{ sent: number; done: boolean }>>;
  /** 用配对码把这台电脑登记为采集节点（M3-9b）。 */
  teamNodePair(code: string): Promise<ShopsBridgeResult<TeamServerStatus>>;
  /** 暂停或恢复节点；暂停时交还租约。 */
  teamNodeSetEnabled(enabled: boolean): Promise<ShopsBridgeResult<TeamServerStatus>>;
  /** 取消节点身份。 */
  teamNodeUnpair(): Promise<ShopsBridgeResult<TeamServerStatus>>;
  /** 本机 Claude Code、Codex 的安装、登录、接入情况（M4-0a）。 */
  externalAgentsStatus(): Promise<ShopsBridgeResult<ExternalAgentStatus[]>>;
  /** 用官方命令把电商工具登记进它的用户级 MCP 配置。 */
  externalAgentConnect(agent: ExternalAgentId): Promise<ShopsBridgeResult<ExternalAgentStatus>>;
  /** 用官方命令移除登记。 */
  externalAgentDisconnect(agent: ExternalAgentId): Promise<ShopsBridgeResult<ExternalAgentStatus>>;
  /**
   * 开一个外部 AI 对话（M4-0b）：启动本机官方程序，自动带上电商工具。
   * mode 默认 subscription（会员订阅）；"api" 只给 Claude Code，用「API Key」里选好的服务商（M4-11）。
   */
  externalChatStart(
    agent: ExternalAgentId,
    mode?: ExternalChatMode,
  ): Promise<ShopsBridgeResult<{ sessionId: string; model: string | null; via: string }>>;
  /** 发一条消息；回答经 onExternalChatEvent 推回来。上一条没答完时会被拒绝。 */
  /**
   * M4-16：choice 为 auto 时按这条消息的内容挑档位（快速 / 均衡 / 深度），也可以手动指定；
   * 返回这条消息实际用的档位和模型。
   */
  externalChatSend(
    sessionId: string,
    text: string,
    choice?: ChatModelChoice,
  ): Promise<ShopsBridgeResult<ChatTurnModel>>;
  /** 停止当前这一轮回答。 */
  externalChatInterrupt(sessionId: string): Promise<ShopsBridgeResult<null>>;
  /** 结束对话（关掉官方程序）。 */
  externalChatClose(sessionId: string): Promise<ShopsBridgeResult<null>>;
  onExternalChatEvent(listener: (event: ExternalChatEvent) => void): () => void;
  /** Claude 的 API Key 接入（M4-11）：服务商、模型、地址；Key 只显示末 4 位。 */
  claudeApiView(): Promise<ShopsBridgeResult<ClaudeApiView>>;
  /** 保存某家的模型、地址，并设为「用 API Key 对话」时用的那家。 */
  claudeApiSave(
    provider: ClaudeApiProvider,
    patch: { model?: string; baseUrl?: string },
  ): Promise<ShopsBridgeResult<ClaudeApiView>>;
  /** 加密保存 Key（主进程用系统加密）。 */
  claudeApiSetKey(
    provider: ClaudeApiProvider,
    key: string,
  ): Promise<ShopsBridgeResult<ClaudeApiView>>;
  claudeApiClearKey(provider: ClaudeApiProvider): Promise<ShopsBridgeResult<ClaudeApiView>>;
  /** 模型中心（1.0-F）：每家的模型、Key 末 4 位，以及数字员工用哪家。 */
  modelCenterView(): Promise<ShopsBridgeResult<ModelCenterView>>;
  modelCenterSave(
    provider: ModelCenterProvider,
    patch: { model?: string; quickModel?: string; baseUrl?: string },
  ): Promise<ShopsBridgeResult<ModelCenterView>>;
  modelCenterSetKey(
    provider: ModelCenterProvider,
    key: string,
  ): Promise<ShopsBridgeResult<ModelCenterView>>;
  modelCenterClearKey(provider: ModelCenterProvider): Promise<ShopsBridgeResult<ModelCenterView>>;
  /** 用保存好的 Key 给两个模型各发一句话（会产生极少量费用）。 */
  modelCenterTest(provider: ModelCenterProvider): Promise<ShopsBridgeResult<ModelCenterTestResult>>;
  modelCenterEmployees(choice: EmployeeModelChoice): Promise<ShopsBridgeResult<ModelCenterView>>;
  /** 记下模型中心在主对话里建的供应商，清除 Key 时一起删。 */
  /** 导出问题报告到「下载」文件夹，返回完整路径；不上传。 */
  problemReport(note: string, withSamples: boolean): Promise<ShopsBridgeResult<string>>;
  /** 店铺数据备份（1.0 试用）。 */
  backupView(): Promise<ShopsBridgeResult<BackupView>>;
  backupCreate(): Promise<ShopsBridgeResult<BackupView>>;
  /** 选一份备份，下次打开软件时恢复；null 取消。 */
  backupRestore(id: string | null): Promise<ShopsBridgeResult<BackupView>>;
  /** 在资源管理器里打开备份文件夹。 */
  backupFolder(): Promise<ShopsBridgeResult<null>>;
  modelCenterLinkChat(
    provider: ModelCenterProvider,
    chatProviderId: string | null,
  ): Promise<ShopsBridgeResult<ModelCenterView>>;
  /** 出图走本机直连还是团队服务器（M4-14），以及团队的出图账户（Key 末 4 位、单价、点数余额）。 */
  visualRoute(): Promise<ShopsBridgeResult<VisualRouteView>>;
  visualSetChannel(channel: VisualChannel): Promise<ShopsBridgeResult<VisualRouteView>>;
  /** 老板、管理员：在团队服务器上填、清除模型服务的 Key（服务器加密保存）。 */
  teamVisualSetKey(
    provider: VisualProvider,
    key: string,
  ): Promise<ShopsBridgeResult<VisualRouteView>>;
  teamVisualClearKey(provider: VisualProvider): Promise<ShopsBridgeResult<VisualRouteView>>;
  /** 老板、管理员：每张、每秒扣几点（M4-15）。 */
  teamVisualSetPrice(
    provider: VisualProvider,
    patch: { pointsPerImage?: number; pointsPerSecond?: number },
  ): Promise<ShopsBridgeResult<VisualRouteView>>;
  /** 老板：给团队加点数（只记一笔，不接支付）。 */
  teamVisualTopup(points: number, note: string): Promise<ShopsBridgeResult<VisualRouteView>>;
  /** 团队点数流水（最近 100 条）。 */
  teamVisualLedger(): Promise<ShopsBridgeResult<PointEntryView[]>>;
  /** 出图设置（M4）：每家模型服务的模型、地址、单价，Key 只显示末 4 位。 */
  visualProviders(): Promise<ShopsBridgeResult<VisualProviderView[]>>;
  visualSaveSettings(
    provider: VisualProvider,
    patch: Partial<VisualProviderSettings>,
  ): Promise<ShopsBridgeResult<VisualProviderView[]>>;
  /** 保存 API Key（加密存本机）。 */
  visualSetKey(
    provider: VisualProvider,
    key: string,
  ): Promise<ShopsBridgeResult<VisualProviderView[]>>;
  visualClearKey(provider: VisualProvider): Promise<ShopsBridgeResult<VisualProviderView[]>>;
  /** 生成主图；进度经 onVisualProgress 推回来，全部完成后返回。 */
  visualGenerate(
    request: MainImageRequestInput,
  ): Promise<ShopsBridgeResult<{ batchId: string; jobs: VisualJob[] }>>;
  visualCancel(batchId: string): Promise<ShopsBridgeResult<boolean>>;
  /** 详情页（M4-6）：按卖点一屏一屏出画面，每屏一条账单；进度同样经 onVisualProgress 推回来。 */
  visualDetailGenerate(
    request: DetailGenerateRequestInput,
  ): Promise<
    ShopsBridgeResult<{ batchId: string; jobs: VisualJob[]; screens: DetailScreenResult[] }>
  >;
  /** 短视频（M4-7）：一张图做首帧生成短视频，通常要 1～5 分钟；进度经 onVisualProgress 推回来。 */
  visualVideoGenerate(
    request: VideoRequestInput,
  ): Promise<ShopsBridgeResult<{ batchId: string; jobs: VisualJob[] }>>;
  /** AI 填的出图草稿（M4-8）：取当前还没处理的一份（没有为 null），之后的新草稿经 onVisualDraft 推来。 */
  visualDraftTake(): Promise<ShopsBridgeResult<VisualDraft | null>>;
  /** 草稿处理掉了（填进表单或不用了）。 */
  visualDraftDismiss(id: string): Promise<ShopsBridgeResult<boolean>>;
  onVisualDraft(listener: (draft: VisualDraft) => void): () => void;
  /** 在本机把各屏画面和文字排版、拼成长图（不调模型、不花钱）。 */
  visualDetailCompose(
    request: DetailComposeRequestInput,
  ): Promise<ShopsBridgeResult<DetailComposeResult>>;
  /** 账单：最近的生成记录和汇总。 */
  visualJobs(): Promise<ShopsBridgeResult<{ jobs: VisualJob[]; summary: VisualJobSummary }>>;
  /** 读一张生成的图或视频（只限出图目录），返回 data URL 给界面预览。 */
  visualReadImage(file: string): Promise<ShopsBridgeResult<string>>;
  /** 在文件夹里显示这张图。 */
  visualShowFile(file: string): Promise<ShopsBridgeResult<null>>;
  onVisualProgress(
    listener: (progress: {
      batchId: string;
      kind: "job" | "done";
      job?: VisualJob;
      jobs?: VisualJob[];
      /** 详情页：这条进度属于哪一屏（M4-13）。 */
      screenKey?: string;
    }) => void,
  ): () => void;
  /** 数字员工（M5-1）：岗位、任务开关、最近的执行记录。 */
  employeesView(): Promise<ShopsBridgeResult<EmployeesView>>;
  /** 任务上岗 / 停用、试用期 / 转正。 */
  employeesSetTask(
    taskId: EmployeeTaskId,
    patch: Partial<EmployeeTaskSetting>,
  ): Promise<ShopsBridgeResult<EmployeesView>>;
  /** 一键全部暂停 / 恢复。 */
  employeesSetPaused(paused: boolean): Promise<ShopsBridgeResult<EmployeesView>>;
  /** 马上执行一次（在后台跑，结果在执行记录里看）。 */
  employeesRunNow(taskId: EmployeeTaskId): Promise<ShopsBridgeResult<EmployeesView>>;
  /** 换评价管理页的地址（M5-2，只允许淘宝 / 天猫的 https 地址）。 */
  employeesSetReviewUrl(url: string): Promise<ShopsBridgeResult<EmployeesView>>;
  /** 改发布页地址、店铺语气（M5-3）。 */
  employeesSetOptions(patch: {
    publishUrl?: string;
    replyTone?: string;
    itemEditUrl?: string;
  }): Promise<ShopsBridgeResult<EmployeesView>>;
  /** 填改价单 / 传图单（M5-4），查过护栏后放进审批收件箱。 */
  approvalCreate(request: ActionRequest): Promise<ShopsBridgeResult<EmployeesView>>;
  /** 审批单的截图（data URL）。 */
  approvalShot(id: string, name: string): Promise<ShopsBridgeResult<string>>;
  /** 可动商品清单：加或改（同店同商品编号算一个）、删。 */
  allowedItemSave(item: AllowedItem): Promise<ShopsBridgeResult<EmployeesView>>;
  allowedItemRemove(shopId: string, itemId: string): Promise<ShopsBridgeResult<EmployeesView>>;
  /** 活动日历：加或改、删。 */
  promoSave(promo: Promo): Promise<ShopsBridgeResult<EmployeesView>>;
  promoRemove(id: string): Promise<ShopsBridgeResult<EmployeesView>>;
  /** 审批收件箱：批准（可选标题、改回复）或拒绝（M5-3）。批准后马上排队执行。 */
  approvalDecide(decision: ApprovalDecision): Promise<ShopsBridgeResult<EmployeesView>>;
  /** 店铺或窗口状态变化时回调，返回取消订阅函数。 */
  onChanged(listener: () => void): () => void;
}
