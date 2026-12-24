// 主进程入口：注册店铺管理的 IPC，按当前数据目录打开本地数据库。
import {
  app,
  BrowserWindow,
  ipcMain,
  net,
  Notification,
  safeStorage,
  shell,
  type WebContents,
} from "electron";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import {
  ADAPTER_SCHEMA_BINDINGS,
  type AdapterManifest,
  ECOM_DATASET_SCHEMAS,
  computeCompetitors,
  ECOM_SHOPS_CHANNELS,
  parseCompetitorItemId,
  type ShopsBridgeResult,
} from "@ecom/core";
import { createImportService, ImportError } from "../ecom-import/index.js";
import {
  createEcomStore,
  type EcomStore,
  EcomStoreError,
  openEcomDatabase,
} from "../ecom-store/index.js";
import { loadAdapterManifests } from "../ecom-collect/index.js";
import {
  claudeChatEnv,
  createClaudeApiSettings,
  createCliRunner,
  createExternalAgents,
  createExternalChat,
  spawnCli,
  ExternalAgentError,
  loadOrCreateToken,
  pipePathFor,
  realHomeEnv,
} from "../ecom-ai/index.js";
import { createEcomToolPorts, startEcomAiTools } from "./aiWiring.js";
import { registerClaudeApiIpc } from "./claudeApiIpc.js";
import {
  createArkClient,
  createArkVideoClient,
  createDetailRenderer,
  createBailianClient,
  createBailianVideoClient,
  createOverlayRenderer,
  createVisualDrafts,
  createVisualService,
  createVisualSettings,
  defaultFontCandidates,
  findOverlayFont,
  insideVisualDir,
  openVisualJobs,
  VisualError,
  type VisualJobs,
  visualDbPath,
} from "../ecom-visual/index.js";
import { summarizeVisualJobs } from "@ecom/core";
import { createElectronShopWindows } from "./electronShopWindows.js";
import { AutomationError, createAutomationConfig } from "./automationConfig.js";
import { createReportService, ReportError } from "./reportService.js";
import { createReportScheduler } from "./scheduler.js";
import { applyPendingRestore, createBackupService, registerBackupIpc } from "./backup.js";
import {
  claudeUsesPlanEndpoint,
  createModelCenter,
  describeModels,
  registerModelCenterIpc,
} from "./modelCenter.js";
import { registerEmployees } from "./employeeIpc.js";
import {
  type ProblemReportPorts,
  registerProblemReportIpc,
  withErrorText,
} from "./problemReport.js";
import { CompetitorError, createCompetitorStore } from "./competitorStore.js";
import { createSampleSaver, registerSampleIpc } from "./sampleSaver.js";
import { createShopsService } from "./service.js";
import { createTeamServerClient, TeamServerError } from "./teamServer.js";
import { createTeamVisual, registerTeamVisualIpc } from "./teamVisual.js";
import { registerWebhookIpc } from "./webhookIpc.js";
import { createWebhookService } from "./webhooks.js";

export function registerEcomShops(input: {
  /** 当前数据目录（用户可在设置里改，所以每次取）。 */
  getDataDir: () => string;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void };
  /** 问题报告用：软件日志目录、版本信息、脱敏规则。 */
  support: Pick<ProblemReportPorts, "logDir" | "about" | "redact">;
}): void {
  const options = { ...input, logger: withErrorText(input.logger) };
  // 选好了要恢复的备份：必须在打开数据库、读任何设置之前换上去。
  applyPendingRestore(resolve(options.getDataDir()), new Date(), options.logger);
  let opened: { dir: string; db: DatabaseSync; store: EcomStore } | null = null;
  // 只通知调用过 list 的界面窗口，不往店铺页面里发消息。
  const subscribers = new Set<WebContents>();

  function getStore(): EcomStore {
    const dir = resolve(options.getDataDir());
    if (opened?.dir !== dir) {
      opened?.db.close();
      const db = openEcomDatabase(dir);
      // 数据集白名单：M1-6 起登记可导入的表格种类（采集适配器的数据集在 M1-8 加入）。
      opened = {
        dir,
        db,
        store: createEcomStore(db, { datasets: ECOM_DATASET_SCHEMAS, randomId: randomUUID }),
      };
    }
    return opened.store;
  }

  function notifyChanged(): void {
    for (const contents of subscribers) {
      if (contents.isDestroyed()) subscribers.delete(contents);
      else contents.send(ECOM_SHOPS_CHANNELS.changed);
    }
  }

  // 窗口层先建、服务层后建：地址稳定的回调在服务建好后才会触发。
  let observe: ((shopId: string, url: string) => void) | null = null;
  const windows = createElectronShopWindows({
    onChanged: notifyChanged,
    onSettledUrl: (shopId, url) => observe?.(shopId, url),
    logger: options.logger,
  });
  const service = createShopsService({
    getStore,
    windows,
    onChanged: notifyChanged,
    onExpired: (shop) => {
      // 登录过期只提醒；重新登录由人在店铺窗口里完成。
      if (!Notification.isSupported()) return;
      const note = new Notification({
        title: `「${shop.name}」登录已过期`,
        body: "点这里打开店铺窗口重新登录（可扫码）。",
      });
      note.on("click", () => void service.open(shop.id));
      note.show();
    },
    logger: options.logger,
  });
  observe = (shopId, url) => service.observe(shopId, url);

  ipcMain.handle(ECOM_SHOPS_CHANNELS.list, (event) => {
    if (!subscribers.has(event.sender)) {
      subscribers.add(event.sender);
      event.sender.once("destroyed", () => subscribers.delete(event.sender));
    }
    return service.list();
  });
  ipcMain.handle(ECOM_SHOPS_CHANNELS.create, (_event, input: unknown) => service.create(input));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.update, (_event, input: unknown) => service.update(input));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.remove, (_event, shopId: unknown) => service.remove(shopId));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.open, (_event, shopId: unknown) => service.open(shopId));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.check, (_event, shopId: unknown) => service.check(shopId));

  // 表格导入：先预览、再确认。错误只给中文说明。
  const imports = createImportService({ getStore, randomId: randomUUID });
  async function guardImport<T>(
    action: string,
    work: () => Promise<T> | T,
  ): Promise<ShopsBridgeResult<T>> {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      if (error instanceof ImportError || error instanceof EcomStoreError) {
        return { ok: false, message: error.message };
      }
      options.logger.warn(`[ecom-shops] import ${action} failed`, error);
      return { ok: false, message: "导入失败，请重试" };
    }
  }
  ipcMain.handle(
    ECOM_SHOPS_CHANNELS.importPreview,
    (_event, shopId: unknown, fileName: unknown, bytes: unknown) =>
      guardImport("preview", () => imports.preview(shopId, fileName, bytes)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.importCommit, (_event, token: unknown) =>
    guardImport("commit", () => imports.commit(token)),
  );

  const adaptersDir = app.isPackaged
    ? join(process.resourcesPath, "ecom-adapters")
    : join(app.getAppPath(), "ecom-adapters");

  // 页面样本（M1-8）：存当前页面做离线测试，存前去掉个人信息，存完在文件夹里选中。
  let manifestsCache: Promise<readonly AdapterManifest[]> | null = null;
  const samples = createSampleSaver({
    dataDir: () => resolve(options.getDataDir()),
    manifests: () =>
      (manifestsCache ??= loadAdapterManifests(adaptersDir).then((loaded) => loaded.manifests)),
    capturePage: (shopId) => windows.capturePage(shopId),
    shopExists: (shopId) => getStore().getShop(shopId) !== null,
    now: () => new Date(),
  });
  registerSampleIpc({
    ipcMain,
    samples,
    show: (path) => shell.showItemInFolder(path),
    logger: options.logger,
  });

  // 自动化设置（M2-5）：定时生成日报、告警阈值。
  const automation = createAutomationConfig({ dataDir: () => resolve(options.getDataDir()) });
  const alertSettings = () => automation.alertSettingsSync();
  // 竞品关注列表（M2-7）。
  const competitors = createCompetitorStore({
    dataDir: () => resolve(options.getDataDir()),
    now: () => new Date(),
  });
  const basePorts = () =>
    createEcomToolPorts(
      {
        getStore,
        windows,
        schemas: ADAPTER_SCHEMA_BINDINGS,
        adaptersDir,
        alertSettings,
        competitors,
        collectGate: (shopId) => team.collectBlockReason(shopId),
      },
      [],
    );

  // 日报（M2-4）：按日期生成并保存到 <数据目录>/ecom/reports。
  const reports = createReportService({
    dataDir: () => resolve(options.getDataDir()),
    ports: basePorts,
  });
  async function guardReport<T>(work: () => Promise<T>): Promise<ShopsBridgeResult<T>> {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      if (error instanceof ReportError) return { ok: false, message: error.message };
      options.logger.warn("[ecom-shops] report failed", error);
      return { ok: false, message: "日报生成失败，请重试" };
    }
  }
  ipcMain.handle(ECOM_SHOPS_CHANNELS.reportList, () => guardReport(() => reports.list()));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.reportGenerate, (_event, date: unknown) =>
    guardReport(() => reports.generate(date)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.reportRead, (_event, date: unknown) =>
    guardReport(() => reports.read(date)),
  );

  ipcMain.handle(ECOM_SHOPS_CHANNELS.automationGet, () => guardReport(() => automation.get()));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.automationSet, async (_event, patch: unknown) => {
    try {
      const value = await automation.update(patch);
      void scheduler.tick();
      return { ok: true, value } as const;
    } catch (error) {
      if (error instanceof AutomationError) return { ok: false, message: error.message } as const;
      options.logger.warn("[ecom-shops] save automation failed", error);
      return { ok: false, message: "保存设置失败，请重试" } as const;
    }
  });

  // 飞书 / 钉钉推送（M2-6）：地址和密钥用系统加密保存，界面和日志只出现打码后的地址。
  const webhooks = createWebhookService({
    dataDir: () => resolve(options.getDataDir()),
    box: {
      available: () => safeStorage.isEncryptionAvailable(),
      encrypt: (plain) => safeStorage.encryptString(plain).toString("base64"),
      decrypt: (sealed) => safeStorage.decryptString(Buffer.from(sealed, "base64")),
    },
    fetch: (url, init) => net.fetch(url, init),
    now: () => new Date(),
    randomId: () => randomUUID(),
  });
  registerWebhookIpc({ ipcMain, webhooks, reports, logger: options.logger });

  // 竞品（M2-7）。
  async function guardCompetitor<T>(work: () => Promise<T>): Promise<ShopsBridgeResult<T>> {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      if (error instanceof CompetitorError) return { ok: false, message: error.message };
      options.logger.warn("[ecom-shops] competitor failed", error);
      return { ok: false, message: "竞品操作失败，请重试" };
    }
  }
  ipcMain.handle(ECOM_SHOPS_CHANNELS.competitorList, () =>
    guardCompetitor(() => computeCompetitors(basePorts())),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.competitorAdd, (_event, input: unknown) =>
    guardCompetitor(async () => {
      const value = (input ?? {}) as { shopId?: unknown; item?: unknown; label?: unknown };
      if (typeof value.shopId !== "string" || !getStore().getShop(value.shopId)) {
        throw new CompetitorError("请先选择店铺");
      }
      const itemId = parseCompetitorItemId(typeof value.item === "string" ? value.item : "");
      if (itemId === null)
        throw new CompetitorError("认不出商品 ID，请填淘宝/天猫商品链接或数字 ID");
      const label = typeof value.label === "string" ? value.label.trim() : "";
      return competitors.add({ shopId: value.shopId, itemId, label });
    }),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.competitorRemove, (_event, shopId: unknown, itemId: unknown) =>
    guardCompetitor(async () => {
      if (typeof shopId !== "string" || typeof itemId !== "string")
        throw new CompetitorError("参数不对");
      if (!(await competitors.remove(shopId, itemId)))
        throw new CompetitorError("这个商品不在关注列表里");
      return null;
    }),
  );

  // 团队服务器（M3-9）：登录令牌用系统加密保存，密码不保存；授权用服务器公钥离线校验。
  const secretBox = {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (plain: string) => safeStorage.encryptString(plain).toString("base64"),
    decrypt: (sealed: string) => safeStorage.decryptString(Buffer.from(sealed, "base64")),
  };
  const team = createTeamServerClient({
    dataDir: () => resolve(options.getDataDir()),
    box: secretBox,
    fetch: (url, init) => net.fetch(url, init),
    now: () => new Date(),
    records: getStore,
    appVersion: app.getVersion(),
  });
  async function guardTeam<T>(work: () => Promise<T>): Promise<ShopsBridgeResult<T>> {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      if (error instanceof TeamServerError) return { ok: false, message: error.message };
      // 不把错误对象写进日志：里面可能带服务器地址或令牌。
      options.logger.warn("[ecom-team] failed");
      return { ok: false, message: "团队服务器操作失败，请重试" };
    }
  }
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamStatus, () => guardTeam(() => team.refresh()));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamConnect, (_event, serverUrl: unknown) =>
    guardTeam(() => team.connect(serverUrl)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamLogin, (_event, username: unknown, password: unknown) =>
    guardTeam(() => team.login(username, password)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamLogout, () => guardTeam(() => team.logout()));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamServerShops, () => guardTeam(() => team.serverShops()));
  ipcMain.handle(
    ECOM_SHOPS_CHANNELS.teamSetMapping,
    (_event, localShopId: unknown, serverShopId: unknown) =>
      guardTeam(() => team.setMapping(localShopId, serverShopId)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamUpload, (_event, localShopId: unknown) =>
    guardTeam(() => team.upload(localShopId)),
  );
  // 节点模式（M3-9b）：配对后按服务器给的间隔心跳，持有租约的店自动回传；退出时交还租约。
  let nodeTimer: ReturnType<typeof setTimeout> | null = null;
  let nodeStopped = false;
  const scheduleNodeTick = (delayMs: number) => {
    if (nodeStopped) return;
    if (nodeTimer) clearTimeout(nodeTimer);
    nodeTimer = setTimeout(() => {
      void team
        .nodeTick()
        .then((result) => {
          for (const message of result.errors) options.logger.warn(`[ecom-node] ${message}`);
          scheduleNodeTick(result.nextInMs);
        })
        .catch((error: unknown) => {
          if (error instanceof TeamServerError) options.logger.warn(`[ecom-node] ${error.message}`);
          else options.logger.warn("[ecom-node] heartbeat failed");
          scheduleNodeTick(30_000);
        });
    }, delayMs);
  };
  scheduleNodeTick(5_000);
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamNodePair, (_event, code: unknown) =>
    guardTeam(async () => {
      const value = await team.pairNode(code);
      scheduleNodeTick(0);
      return value;
    }),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamNodeSetEnabled, (_event, enabled: unknown) =>
    guardTeam(async () => {
      const value = await team.setNodeEnabled(enabled);
      scheduleNodeTick(0);
      return value;
    }),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamNodeUnpair, () => guardTeam(() => team.unpairNode()));

  // 定时生成日报与补跑（M2-5）：开机先补跑错过的，之后每分钟看一次。
  const scheduler = createReportScheduler({
    now: () => new Date(),
    schedule: async () => (await automation.get()).schedule,
    lastRunDate: () => automation.lastRunDate(),
    setLastRunDate: (date) => automation.setLastRunDate(date),
    existingDates: () => reports.existingDates(),
    generate: async (date) => {
      await reports.generate(date);
      options.logger.info(`[ecom-scheduler] 已自动生成 ${date} 的日报`);
    },
    // 自动生成后推送（M2-6）；同一天推送成功过的不重推。
    afterGenerate: async (date) => {
      const results = await webhooks.pushReport((await reports.read(date)).report);
      for (const r of results) {
        if (!r.ok)
          options.logger.warn(`[ecom-scheduler] ${date} 日报推送到「${r.name}」失败：${r.message}`);
      }
    },
    logger: options.logger,
  });
  const stopScheduler = scheduler.start();

  // AI 填的出图草稿（M4-8）：推给打开过「主图·详情」页面的窗口。
  const visualDrafts = createVisualDrafts({ now: () => new Date(), randomId: () => randomUUID() });
  const draftViewers = new Set<WebContents>();
  visualDrafts.subscribe((draft) => {
    for (const viewer of draftViewers) {
      if (viewer.isDestroyed()) draftViewers.delete(viewer);
      else viewer.send(ECOM_SHOPS_CHANNELS.visualDraft, draft);
    }
  });
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualDraftTake, (event) =>
    guardVisual(async () => {
      draftViewers.add(event.sender);
      return visualDrafts.current();
    }),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualDraftDismiss, (_event, id: unknown) =>
    guardVisual(async () => (typeof id === "string" ? visualDrafts.dismiss(id) : false)),
  );

  // 给 AI 的电商工具（M1-7）：本机管道 + 登记到 AI 的 MCP 配置。
  let aiTools: { close(): void } | null = null;
  void startEcomAiTools({
    getStore,
    windows,
    dataDir: resolve(options.getDataDir()),
    homeDir: process.env.HOME ?? process.env.USERPROFILE,
    adaptersDir,
    // 内置采集规则（淘宝/天猫、生意参谋）的数据 schema（M1-8）。
    schemas: ADAPTER_SCHEMA_BINDINGS,
    logger: options.logger,
    alertSettings,
    competitors,
    collectGate: (shopId) => team.collectBlockReason(shopId),
    // 出图（M4-8）：AI 只能填草稿、看账单；visualSettings、visualJobs 在下面创建，工具被调用时才用到。
    visual: {
      providers: () => visualSettings.view(),
      ledger: () => {
        const jobs = visualJobs().list(200);
        return { jobs, summary: summarizeVisualJobs(jobs) };
      },
      draft: (body) => visualDrafts.put(body),
    },
  }).then((started) => {
    aiTools = started;
  });

  // 外部 AI（M4-0a）：本机官方 Claude Code、Codex，用户自己的订阅；只用它们的命令登记电商工具。
  const externalEnv = realHomeEnv(process.env);
  const externalAgents = createExternalAgents({
    execPath: process.execPath,
    dataDir: resolve(options.getDataDir()),
    pipePath: pipePathFor(resolve(options.getDataDir())),
    token: loadOrCreateToken(join(resolve(options.getDataDir()), "ecom", "mcp-token")),
    env: externalEnv,
    run: createCliRunner(externalEnv),
  });

  // 模型中心（1.0-F）：豆包、千问的 Key 和出图共用；visualSettings 在下面建，这里到运行时才取。
  const modelCenter = createModelCenter({
    dataDir: () => resolve(options.getDataDir()),
    box: secretBox,
    visual: () => visualSettings,
  });

  // 数字员工（M5-1）：定时采集、日报诊断、告警巡检、竞品巡检、早会简报；只读，结果在「值守台」看。
  const employees = registerEmployees({
    ipcMain,
    dataDir: () => resolve(options.getDataDir()),
    getStore,
    windows,
    adaptersDir,
    manifests: () =>
      (manifestsCache ??= loadAdapterManifests(adaptersDir).then((loaded) => loaded.manifests)),
    schemas: ADAPTER_SCHEMA_BINDINGS,
    basePorts,
    collectGate: (shopId) => team.collectBlockReason(shopId),
    reports,
    competitors,
    webhooks,
    // 本机 Claude Code 被设成走会员套餐（如 GLM Coding Plan）时，数字员工当它不存在。
    locateClaude: async () =>
      claudeUsesPlanEndpoint(externalEnv) ? null : externalAgents.locate("claude"),
    runCli: createCliRunner(externalEnv),
    modelKey: (provider) => modelCenter.resolve(provider),
    modelChoice: () => modelCenter.choice(),
    logger: options.logger,
  });
  registerModelCenterIpc({
    ipcMain,
    center: modelCenter,
    fetch: (url, init) => net.fetch(url as string, init),
    onChanged: () => employees.modelsChanged(),
    logger: options.logger,
  });
  async function guardExternal<T>(work: () => Promise<T>): Promise<ShopsBridgeResult<T>> {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      if (error instanceof ExternalAgentError) return { ok: false, message: error.message };
      options.logger.warn("[ecom-external-agents] failed");
      return { ok: false, message: "外部 AI 操作失败，请重试" };
    }
  }
  const parseAgent = (value: unknown) => {
    if (value !== "claude" && value !== "codex") throw new ExternalAgentError("不支持的外部 AI");
    return value;
  };
  ipcMain.handle(ECOM_SHOPS_CHANNELS.externalAgentsStatus, () =>
    guardExternal(() => externalAgents.statusAll()),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.externalAgentConnect, (_event, agent: unknown) =>
    guardExternal(() => externalAgents.connect(parseAgent(agent))),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.externalAgentDisconnect, (_event, agent: unknown) =>
    guardExternal(() => externalAgents.disconnect(parseAgent(agent))),
  );
  // Claude 的 API Key 接入（M4-11）：Key 用系统加密保存在 EcomPilot 自己的数据目录。
  const claudeApi = createClaudeApiSettings({
    dataDir: () => resolve(options.getDataDir()),
    box: secretBox,
  });
  registerClaudeApiIpc({ ipcMain, store: claudeApi, logger: options.logger });
  // 外部 AI 对话（M4-0b）：回答只推给开对话的那个界面窗口。
  const chatOwners = new Map<string, WebContents>();
  const externalChat = createExternalChat({
    locate: (agent) => externalAgents.locate(agent),
    mcpConfig: () => externalAgents.serverConfig(),
    dataDir: resolve(options.getDataDir()),
    spawn: (command, args, cwd, api) =>
      spawnCli(command, args, { env: claudeChatEnv(externalEnv, api), cwd }),
    claudeApi: () => claudeApi.resolveActive(),
    emit: (event) => {
      const owner = chatOwners.get(event.sessionId);
      if (!owner || owner.isDestroyed()) return;
      owner.send(ECOM_SHOPS_CHANNELS.externalChatEvent, event);
      if (event.kind === "error" && event.ended) chatOwners.delete(event.sessionId);
    },
  });
  ipcMain.handle(ECOM_SHOPS_CHANNELS.externalChatStart, (event, agent: unknown, mode: unknown) =>
    guardExternal(async () => {
      const started = await externalChat.start(
        parseAgent(agent),
        mode === "api" ? "api" : "subscription",
      );
      chatOwners.set(started.sessionId, event.sender);
      event.sender.once("destroyed", () => {
        externalChat.close(started.sessionId);
        chatOwners.delete(started.sessionId);
      });
      return started;
    }),
  );
  ipcMain.handle(
    ECOM_SHOPS_CHANNELS.externalChatSend,
    (_event, sessionId: unknown, text: unknown, choice: unknown) =>
      guardExternal(async () => externalChat.send(sessionId, text, choice)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.externalChatInterrupt, (_event, sessionId: unknown) =>
    guardExternal(async () => externalChat.interrupt(sessionId)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.externalChatClose, (_event, sessionId: unknown) =>
    guardExternal(async () => {
      if (typeof sessionId === "string") chatOwners.delete(sessionId);
      return externalChat.close(sessionId);
    }),
  );

  // 视觉素材（M4）：出图设置（Key 加密）、主图生成、程序叠字、账单。
  const visualSettings = createVisualSettings({
    dataDir: () => resolve(options.getDataDir()),
    box: secretBox,
  });
  let visualJobsOpened: { dir: string; jobs: VisualJobs } | null = null;
  const visualJobs = (): VisualJobs => {
    const dir = resolve(options.getDataDir());
    if (visualJobsOpened?.dir !== dir) {
      visualJobsOpened?.jobs.close();
      visualJobsOpened = { dir, jobs: openVisualJobs(visualDbPath(dir)) };
    }
    return visualJobsOpened.jobs;
  };
  // 叠字用的隐藏页面：只画图，不联网、不加载任何网页。
  let overlayWindow: BrowserWindow | null = null;
  const runInPage = async (script: string, input: unknown): Promise<unknown> => {
    if (!overlayWindow || overlayWindow.isDestroyed()) {
      overlayWindow = new BrowserWindow({
        show: false,
        width: 400,
        height: 300,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
      });
      overlayWindow.webContents.session.webRequest.onBeforeRequest(
        { urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] },
        (_details, callback) => callback({ cancel: true }),
      );
      await overlayWindow.loadURL("about:blank");
    }
    return overlayWindow.webContents.executeJavaScript(`(${script})(${JSON.stringify(input)})`);
  };
  const overlayFont = () =>
    findOverlayFont(defaultFontCandidates(app.isPackaged ? process.resourcesPath : null));
  const visualOwners = new Map<string, WebContents>();
  // 出图走本机直连还是团队服务器、团队出图账户和点数（M4-14/M4-15）。
  const teamVisual = createTeamVisual({
    team,
    settings: visualSettings,
    dataDir: () => resolve(options.getDataDir()),
    ping: async (serverUrl) =>
      (await net.fetch(`${serverUrl}/api/health`, { signal: AbortSignal.timeout(5000) })).ok,
  });
  registerTeamVisualIpc({ ipcMain, teamVisual, logger: options.logger });
  const visual = createVisualService({
    route: teamVisual.route,
    onFallback: () => options.logger.warn("[ecom-visual] 团队服务器连不上，这次改用本机直连"),
    dataDir: () => resolve(options.getDataDir()),
    settings: visualSettings,
    jobs: visualJobs,
    providers: {
      bailian: createBailianClient({ fetch: (url, init) => net.fetch(url, init) }),
      ark: createArkClient({ fetch: (url, init) => net.fetch(url, init) }),
    },
    videoProviders: {
      bailian: createBailianVideoClient({ fetch: (url, init) => net.fetch(url, init) }),
      ark: createArkVideoClient({ fetch: (url, init) => net.fetch(url, init) }),
    },
    overlay: createOverlayRenderer({ fontFile: overlayFont, runInPage }),
    detail: createDetailRenderer({ fontFile: overlayFont, runInPage }),
    now: () => new Date(),
    randomId: () => randomUUID(),
    emit: (progress) => {
      const owner = visualOwners.get(progress.batchId);
      if (owner && !owner.isDestroyed()) owner.send(ECOM_SHOPS_CHANNELS.visualProgress, progress);
    },
  });
  const visualFile = (file: unknown): string => {
    const full = insideVisualDir(resolve(options.getDataDir()), file);
    if (!full) throw new VisualError("invalid_input", "只能打开出图目录里的图片");
    return full;
  };
  async function guardVisual<T>(work: () => Promise<T> | T): Promise<ShopsBridgeResult<T>> {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      if (error instanceof VisualError) return { ok: false, message: error.message };
      // 不把错误对象写进日志：里面可能带 Key 或图片地址。
      options.logger.warn("[ecom-visual] failed");
      return { ok: false, message: "出图操作失败，请重试" };
    }
  }
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualProviders, () =>
    guardVisual(() => teamVisual.providers()),
  );
  ipcMain.handle(
    ECOM_SHOPS_CHANNELS.visualSaveSettings,
    (_event, provider: unknown, patch: unknown) =>
      guardVisual(() => visualSettings.save(provider, patch)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualSetKey, (_event, provider: unknown, key: unknown) =>
    guardVisual(() => visualSettings.setKey(provider, key)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualClearKey, (_event, provider: unknown) =>
    guardVisual(() => visualSettings.clearKey(provider)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualGenerate, (event, request: unknown) =>
    guardVisual(async () => {
      // 批次编号在服务里生成；一开始就登记这个窗口，进度只推给它。
      const owner = event.sender;
      const result = await visual.generateMainImage(request, (batchId) =>
        visualOwners.set(batchId, owner),
      );
      visualOwners.delete(result.batchId);
      return result;
    }),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualDetailGenerate, (event, request: unknown) =>
    guardVisual(async () => {
      const owner = event.sender;
      const result = await visual.generateDetailScreens(request, (batchId) =>
        visualOwners.set(batchId, owner),
      );
      visualOwners.delete(result.batchId);
      return result;
    }),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualDetailCompose, (_event, request: unknown) =>
    guardVisual(() => visual.composeDetailPage(request)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualVideoGenerate, (event, request: unknown) =>
    guardVisual(async () => {
      const owner = event.sender;
      const result = await visual.generateVideo(request, (batchId) =>
        visualOwners.set(batchId, owner),
      );
      visualOwners.delete(result.batchId);
      return result;
    }),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualCancel, (_event, batchId: unknown) =>
    guardVisual(() => visual.cancel(batchId)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualJobs, () =>
    guardVisual(() => {
      const jobs = visualJobs().list(200);
      return { jobs, summary: summarizeVisualJobs(jobs) };
    }),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualReadImage, (_event, file: unknown) =>
    guardVisual(() => {
      const full = visualFile(file);
      const bytes = readFileSync(full);
      const mime = full.endsWith(".mp4")
        ? "video/mp4"
        : full.endsWith(".jpg")
          ? "image/jpeg"
          : full.endsWith(".webp")
            ? "image/webp"
            : "image/png";
      return `data:${mime};base64,${bytes.toString("base64")}`;
    }),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualShowFile, (_event, file: unknown) =>
    guardVisual(() => {
      shell.showItemInFolder(visualFile(file));
      return null;
    }),
  );

  // 数据备份（1.0 试用）：每天自动存一份，恢复在下次启动时进行。
  const backups = createBackupService({
    dataDir: () => resolve(options.getDataDir()),
    now: () => new Date(),
    logger: options.logger,
    onDamaged: (body) => {
      if (Notification.isSupported()) new Notification({ title: "店铺数据需要恢复", body }).show();
    },
  });
  registerBackupIpc({
    ipcMain,
    backups,
    openFolder: (path) => shell.openPath(path),
    logger: options.logger,
  });
  const stopBackups = backups.start();

  registerProblemReportIpc({
    ...options.support,
    ipcMain,
    logger: options.logger,
    dataDir: () => resolve(options.getDataDir()),
    outputDir: () => app.getPath("downloads"),
    models: () => describeModels(modelCenter.view()),
    shops: async () => service.list().then((r) => (r.ok ? r.value : [])),
    now: () => new Date(),
    show: (path) => shell.showItemInFolder(path),
  });

  app.on("will-quit", () => {
    visual.cancelAll();
    if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.destroy();
    visualJobsOpened?.jobs.close();
    nodeStopped = true;
    if (nodeTimer) clearTimeout(nodeTimer);
    void team.stopNode().catch(() => undefined);
    stopScheduler();
    stopBackups();
    employees.stop();
    externalChat.closeAll();
    aiTools?.close();
    windows.closeAll();
    opened?.db.close();
    opened = null;
  });
}
