// M5-1 数字员工的接线：把店铺窗口、采集、日报、告警、竞品、群推送、本机 Claude 接到 7 个任务上，并登记界面频道。
// M5-4：改价单、传图单（可动商品清单 + 护栏）、活动日历、截图查看、没做成的重新批准。
// M5-3：再接上审批收件箱、店铺窗口写操作和 4 个动手任务（执行已批准的操作、差评回复草稿、商品体检、上新标题）。
// M5-2：再接上小模型通道（百炼 / 方舟 / 本机 Claude 快速档）、评价和财务的 5 个任务、评价页地址设置。
import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { IpcMain } from "electron";
import {
  type AdapterManifest,
  type ChatTier,
  CLAUDE_TIER_MODELS,
  classifyLoginUrl,
  type CollectSchemaBinding,
  computeAlerts,
  computeCompetitors,
  ECOM_SHOPS_CHANNELS,
  type EcomToolPorts,
  actionRequestSchema,
  allowedItemSchema,
  approvalDecisionSchema,
  checkPriceChange,
  isAllowedEditUrlTemplate,
  MAX_ALLOWED_ITEMS,
  MAX_PROMOS,
  parsePagePrice,
  promoSchema,
  approvalView,
  APPROVAL_EXECUTE_WINDOW_MS,
  type EmployeeModelChoice,
  type EmployeesView,
  type ModelCenterProvider,
  isAllowedReviewUrl,
  MAX_REPLY_TONE,
  isEmployeeTaskId,
  type ShopsBridgeResult,
  shiftDate,
} from "@ecom/core";
import type { CliRunner } from "../ecom-ai/index.js";
import { insideVisualDir } from "../ecom-visual/index.js";
import type { EcomStore } from "../ecom-store/index.js";
import { buildActionApproval, EmployeesInputError, priceRevertRequest } from "./actionRequests.js";
import { createActionTasks } from "./actionTasks.js";
import { createEcomToolPorts } from "./aiWiring.js";
import { createApprovalStore } from "./approvalStore.js";
import { createShopActionRunner } from "./shopActionRunner.js";
import { createEmployeeEngine } from "./employeeEngine.js";
import { createEmployeeStore } from "./employeeStore.js";
import { type CollectAtResult, createEmployeeTasks } from "./employeeTasks.js";
import { createServiceFinanceTasks } from "./serviceFinanceTasks.js";
import type { ModelEndpoint } from "./modelCenter.js";
import { createSmallModel } from "./smallModel.js";
import type { createElectronShopWindows } from "./electronShopWindows.js";
import type { createCompetitorStore } from "./competitorStore.js";
import type { createReportService } from "./reportService.js";
import type { createWebhookService } from "./webhooks.js";

type ShopWindows = ReturnType<typeof createElectronShopWindows>;

/** 让本机 Claude 一次性写一段话：不给任何内置工具，也不接任何 MCP；会员订阅登录。 */
export function claudeThinkArgs(tier: ChatTier): string[] {
  return [
    "--model",
    CLAUDE_TIER_MODELS[tier],
    "-p",
    "--output-format",
    "text",
    "--tools",
    "",
    "--strict-mcp-config",
    "--no-session-persistence",
  ];
}

export function registerEmployees(options: {
  ipcMain: IpcMain;
  dataDir(): string;
  getStore(): EcomStore;
  windows: ShopWindows;
  adaptersDir: string;
  manifests(): Promise<readonly AdapterManifest[]>;
  schemas: Readonly<Record<string, CollectSchemaBinding>>;
  basePorts(): EcomToolPorts;
  collectGate(shopId: string): Promise<string | null>;
  reports: ReturnType<typeof createReportService>;
  competitors: ReturnType<typeof createCompetitorStore>;
  webhooks: ReturnType<typeof createWebhookService>;
  locateClaude(): Promise<string | null>;
  runCli: CliRunner;
  /** 模型中心里加密保存的 Key；没填、或者是会员套餐的返回 null。 */
  modelKey(provider: ModelCenterProvider): ModelEndpoint | null;
  /** 模型中心里选的「数字员工用哪家」。 */
  modelChoice(): EmployeeModelChoice;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void };
}): { stop(): void; modelsChanged(): void } {
  const store = createEmployeeStore({ dataDir: options.dataDir });
  // 采集用的 ports（带采集规则）只建一次：限速、每日配额要跨多次任务累计。
  let collectPorts: Promise<EcomToolPorts> | null = null;
  const portsWithCollect = () =>
    (collectPorts ??= options.manifests().then((manifests) =>
      createEcomToolPorts(
        {
          getStore: options.getStore,
          windows: options.windows,
          schemas: options.schemas,
          adaptersDir: options.adaptersDir,
          alertSettings: () => options.basePorts().alertSettings?.() ?? {},
          collectGate: options.collectGate,
        },
        manifests,
      ),
    ));

  async function collectAt(
    shopId: string,
    url: string,
    resourceId: string,
  ): Promise<CollectAtResult> {
    const shop = options.getStore().getShop(shopId);
    if (!shop) return { ok: false, needsLogin: false, message: "店铺不存在" };
    const ports = await portsWithCollect();
    if (!ports.collect) return { ok: false, needsLogin: false, message: "没有可用的采集规则" };
    const opened = await options.windows.openBackground(shop, url);
    if (!opened.ok) {
      return {
        ok: false,
        needsLogin: false,
        message:
          opened.reason === "busy"
            ? "店铺窗口正开着（你在用），这次不打扰，下次再采"
            : "页面打不开（网络或网址问题）",
      };
    }
    try {
      if (classifyLoginUrl(shop.platform, opened.url) === "login_page")
        return {
          ok: false,
          needsLogin: true,
          message: "跳到了登录页：请打开店铺窗口登录（可扫码）",
        };
      const outcome = await ports.collect({ shopId, resourceId, trigger: "schedule" });
      if (outcome.ok) return { ok: true, count: outcome.recordCount ?? 0 };
      return {
        ok: false,
        needsLogin: outcome.reason === "auth_required",
        message: outcome.message || `没采到（${outcome.reason ?? "原因不明"}）`,
      };
    } finally {
      options.windows.closeBackground(shopId);
    }
  }

  async function claudeThink(prompt: string, tier: ChatTier): Promise<string | null> {
    const cli = await options.locateClaude();
    if (!cli) return null;
    const result = await options.runCli(cli, claudeThinkArgs(tier), {
      stdin: prompt,
      timeoutMs: 180_000,
    });
    const text = result.stdout.trim();
    if (result.code !== 0 || !text) {
      options.logger.warn("[ecom-employees] Claude 没写出来", { code: result.code });
      return null;
    }
    return text.slice(0, 2000);
  }

  const smallModel = createSmallModel({
    key: (provider) => {
      try {
        return options.modelKey(provider);
      } catch {
        return null;
      }
    },
    choice: options.modelChoice,
    claudeQuick: (prompt) => claudeThink(prompt, "quick"),
    claudeThink,
    hasClaude: async () => Boolean(await options.locateClaude().catch(() => null)),
    fetch: (input, init) => fetch(input, init),
    logger: options.logger,
  });

  /** 某店某数据集 [from, to] 的记录：按天查，避开单次 1000 条的上限。 */
  function records(dataset: string, shopId: string, from: string, to: string) {
    const out: Array<{ recordKey: string; data: Record<string, unknown> }> = [];
    for (let day = from; day <= to; day = shiftDate(day, 1)) {
      for (const row of options
        .getStore()
        .queryRecords({ dataset, shopId, fromDate: day, toDate: day, limit: 1000 }))
        if (row.data && typeof row.data === "object")
          out.push({ recordKey: row.recordKey, data: row.data as Record<string, unknown> });
    }
    return out;
  }

  const serviceFinance = createServiceFinanceTasks({
    now: () => new Date(),
    shops: () => options.basePorts().listShops(),
    collectAt,
    reviewUrl: async () => (await store.state()).settings.reviewUrl,
    records,
    classify: (kind, items) => smallModel.classify(kind, items),
    labels: (kind, keys) => store.labels(kind, keys),
    saveLabels: (kind, entries) => store.saveLabels(kind, entries),
    push: (message) => options.webhooks.pushMessage(message),
  });

  const tasks = createEmployeeTasks({
    now: () => new Date(),
    shops: () => options.basePorts().listShops(),
    collectAt,
    generateReport: (date) => options.reports.generate(date),
    alerts: (date) => computeAlerts(options.basePorts(), date),
    competitors: () => computeCompetitors(options.basePorts()),
    watches: () => options.competitors.list(),
    push: (message) => options.webhooks.pushMessage(message),
    think: (prompt, tier) => smallModel.think(prompt, tier),
    runsSince: async (iso) => (await store.runs()).filter((r) => r.startedAt >= iso),
    dropPercent: () => options.basePorts().alertSettings?.().priceDropPct ?? 10,
    unseen: (keys) => store.unseen(keys),
    remember: (keys, at) => store.remember(keys, at),
    sleep: (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms)),
  });

  const approvals = createApprovalStore({ dataDir: options.dataDir, now: () => new Date() });
  const runner = createShopActionRunner({
    windows: {
      openBackground: (shop, url) => options.windows.openBackground(shop, url),
      closeBackground: (shopId) => options.windows.closeBackground(shopId),
      show: (shop) => options.windows.open(shop),
      runCollector: (shopId, source) => options.windows.runCollector(shopId, source),
      screenshot: (shopId) => options.windows.screenshot(shopId),
      uploadFile: (shopId, selector, file) => options.windows.uploadFile(shopId, selector, file),
    },
    precheck: async (item, readBack) => {
      if (item.kind !== "price_change") return null;
      const { settings } = await store.state();
      const allowed = settings.allowedItems.find(
        (i) => i.shopId === item.shopId && i.itemId === item.params.itemId,
      );
      const current = parsePagePrice(readBack.before);
      if (current === undefined) return "读不到页面上的改前价格";
      const check = checkPriceChange({
        item: allowed,
        next: Number(item.params.price),
        current,
      });
      return check.ok ? null : check.reason;
    },
    readScript: (path) => readFile(join(options.adaptersDir, path), "utf8"),
    saveShot: (id, name, png) => approvals.saveShot(id, name, png),
    sleep: (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms)),
    logger: options.logger,
  });
  const actionTasks = createActionTasks({
    now: () => new Date(),
    shops: () => options.basePorts().listShops(),
    settings: async () => {
      const { settings } = await store.state();
      return {
        reviewUrl: settings.reviewUrl,
        publishUrl: settings.publishUrl,
        replyTone: settings.replyTone,
        allowedItems: settings.allowedItems,
        promos: settings.promos,
      };
    },
    records,
    products: (shopId) =>
      options
        .getStore()
        .queryRecords({ dataset: "products", shopId, limit: 1000 })
        .filter((row) => row.data && typeof row.data === "object")
        .map((row) => ({ recordKey: row.recordKey, data: row.data as Record<string, unknown> })),
    labels: (kind, keys) => store.labels(kind, keys),
    approvals,
    runner,
    write: async (prompt) =>
      (await smallModel.think(prompt, "balanced")) ?? smallModel.complete(prompt),
    complete: (prompt) => smallModel.complete(prompt),
    push: (message) => options.webhooks.pushMessage(message),
    randomId: () => randomUUID(),
  });

  let thinkerCache: { at: number; value: EmployeesView["thinker"] } | null = null;
  let classifierCache: { at: number; value: EmployeesView["classifier"] } | null = null;
  const engine = createEmployeeEngine({
    store,
    tasks: { ...tasks, ...serviceFinance, ...actionTasks },
    approvals: async () => (await approvals.list()).map(approvalView),
    classifier: async () => {
      if (classifierCache && Date.now() - classifierCache.at < 60_000) return classifierCache.value;
      const value = await smallModel.current().catch(() => null);
      classifierCache = { at: Date.now(), value };
      return value;
    },
    now: () => new Date(),
    thinker: async () => {
      if (thinkerCache && Date.now() - thinkerCache.at < 60_000) return thinkerCache.value;
      const value = await smallModel.thinker().catch(() => null);
      thinkerCache = { at: Date.now(), value };
      return value;
    },
    logger: options.logger,
  });

  async function guard(work: () => Promise<unknown>): Promise<ShopsBridgeResult<EmployeesView>> {
    try {
      await work();
      return { ok: true, value: await engine.view() };
    } catch (error) {
      if (error instanceof EmployeesInputError) return { ok: false, message: error.message };
      options.logger.warn("[ecom-employees] failed", error);
      return { ok: false, message: "数字员工操作失败，请重试" };
    }
  }
  const taskIdOf = (value: unknown) => {
    if (!isEmployeeTaskId(value)) throw new EmployeesInputError("没有这个任务");
    return value;
  };

  options.ipcMain.handle(ECOM_SHOPS_CHANNELS.employeesView, () => guard(async () => undefined));
  options.ipcMain.handle(
    ECOM_SHOPS_CHANNELS.employeesSetTask,
    (_event, taskId: unknown, patch: unknown) =>
      guard(async () => {
        const id = taskIdOf(taskId);
        const p = (typeof patch === "object" && patch !== null ? patch : {}) as Record<
          string,
          unknown
        >;
        await store.updateSettings((settings) => {
          if (typeof p.enabled === "boolean") settings.tasks[id].enabled = p.enabled;
          if (typeof p.trial === "boolean") settings.tasks[id].trial = p.trial;
        });
        await engine.tick();
      }),
  );
  options.ipcMain.handle(ECOM_SHOPS_CHANNELS.employeesSetPaused, (_event, paused: unknown) =>
    guard(async () => {
      if (typeof paused !== "boolean") throw new EmployeesInputError("参数不对");
      await store.updateSettings((settings) => {
        settings.paused = paused;
      });
      if (!paused) await engine.tick();
    }),
  );
  options.ipcMain.handle(ECOM_SHOPS_CHANNELS.employeesRunNow, (_event, taskId: unknown) =>
    guard(async () => {
      if (!engine.runNow(taskIdOf(taskId)))
        throw new EmployeesInputError("这个任务正在做或已经在排队");
    }),
  );

  options.ipcMain.handle(ECOM_SHOPS_CHANNELS.employeesSetReviewUrl, (_event, url: unknown) =>
    guard(async () => {
      const value = typeof url === "string" ? url.trim() : "";
      if (!isAllowedReviewUrl(value))
        throw new EmployeesInputError("评价页地址要是淘宝或天猫的 https 地址");
      await store.updateSettings((settings) => {
        settings.reviewUrl = value;
      });
    }),
  );

  options.ipcMain.handle(ECOM_SHOPS_CHANNELS.employeesSetOptions, (_event, patch: unknown) =>
    guard(async () => {
      const p = (typeof patch === "object" && patch !== null ? patch : {}) as Record<
        string,
        unknown
      >;
      const publishUrl = typeof p.publishUrl === "string" ? p.publishUrl.trim() : undefined;
      if (publishUrl !== undefined && !isAllowedReviewUrl(publishUrl))
        throw new EmployeesInputError("发布页地址要是淘宝或天猫的 https 地址");
      const replyTone = typeof p.replyTone === "string" ? p.replyTone.trim() : undefined;
      if (replyTone !== undefined && replyTone.length > MAX_REPLY_TONE)
        throw new EmployeesInputError(`店铺语气最多 ${MAX_REPLY_TONE} 个字`);
      const itemEditUrl = typeof p.itemEditUrl === "string" ? p.itemEditUrl.trim() : undefined;
      if (itemEditUrl !== undefined && !isAllowedEditUrlTemplate(itemEditUrl))
        throw new EmployeesInputError(
          "商品编辑页地址要是淘宝或天猫的 https 地址，并且用 {itemId} 代替商品编号",
        );
      await store.updateSettings((settings) => {
        if (publishUrl !== undefined) settings.publishUrl = publishUrl;
        if (replyTone !== undefined) settings.replyTone = replyTone;
        if (itemEditUrl !== undefined) settings.itemEditUrl = itemEditUrl;
      });
    }),
  );

  options.ipcMain.handle(ECOM_SHOPS_CHANNELS.approvalDecide, (_event, input: unknown) =>
    guard(async () => {
      const parsed = approvalDecisionSchema.safeParse(input);
      if (!parsed.success) throw new EmployeesInputError("参数不对");
      const d = parsed.data;
      const now = new Date();
      let problem: string | null = null;
      const updated = await approvals.update(d.id, (item) => {
        if (d.decision === "retry") {
          if (item.status !== "failed" && item.status !== "expired") {
            problem = "只有没做成或过期的单子能重新批准";
            return;
          }
          item.status = "approved";
          item.decidedAt = now.toISOString();
          item.executeBefore = new Date(now.getTime() + APPROVAL_EXECUTE_WINDOW_MS).toISOString();
          item.result = "已重新批准";
          return;
        }
        if (item.status !== "pending") {
          problem = "这张审批单已经处理过了";
          return;
        }
        item.decidedAt = now.toISOString();
        if (d.decision === "reject") {
          item.status = "rejected";
          item.result = "你拒绝了";
          return;
        }
        const text =
          item.kind === "review_reply" ? (d.text ?? item.options[0]) : item.options[d.choice ?? 0];
        if (!text) {
          problem = "没有选中的内容";
          return;
        }
        item.finalText = text;
        item.status = "approved";
        item.executeBefore = new Date(now.getTime() + APPROVAL_EXECUTE_WINDOW_MS).toISOString();
      });
      if (!updated) throw new EmployeesInputError("找不到这张审批单");
      if (problem) throw new EmployeesInputError(problem);
      // 全部暂停时不马上做：批准 15 分钟内恢复才会做，否则过期要重新批。
      if (updated.status === "approved" && !(await store.state()).settings.paused)
        engine.runNow("manager.execute");
    }),
  );

  options.ipcMain.handle(ECOM_SHOPS_CHANNELS.approvalCreate, (_event, input: unknown) =>
    guard(async () => {
      const parsed = actionRequestSchema.safeParse(input);
      if (!parsed.success) throw new EmployeesInputError("参数不对");
      const existing = await approvals.list();
      const revert =
        parsed.data.kind === "price_revert"
          ? priceRevertRequest(parsed.data.approvalId, existing)
          : null;
      const request = parsed.data.kind === "price_revert" ? revert!.request : parsed.data;
      const { settings } = await store.state();
      let file: { path: string; size: number } | null = null;
      if (request.kind === "image_upload") {
        const full = insideVisualDir(resolve(options.dataDir()), request.file);
        const info = full ? await stat(full).catch(() => null) : null;
        file = full && info?.isFile() ? { path: full, size: info.size } : null;
      }
      const product = options
        .getStore()
        .queryRecords({ dataset: "products", shopId: request.shopId, limit: 1000 })
        .find((row) => {
          const data = row.data as Record<string, unknown> | null;
          return (data?.productId ?? row.recordKey) === request.itemId;
        });
      const price = (product?.data as Record<string, unknown> | undefined)?.price;
      const item = buildActionApproval({
        request,
        settings,
        shop: options.getStore().getShop(request.shopId) ?? undefined,
        currentPrice: revert?.currentPrice ?? (typeof price === "number" ? price : undefined),
        revert: revert !== null,
        existing,
        file,
        now: new Date(),
        randomId: () => randomUUID(),
      });
      await approvals.add([item]);
    }),
  );

  options.ipcMain.handle(
    ECOM_SHOPS_CHANNELS.approvalShot,
    async (_event, id: unknown, name: unknown): Promise<ShopsBridgeResult<string>> => {
      if (
        typeof id !== "string" ||
        typeof name !== "string" ||
        !/^[\w-]{1,80}$/.test(id) ||
        !/^[\w-]{1,40}\.png$/.test(name)
      )
        return { ok: false, message: "参数不对" };
      try {
        const bytes = await readFile(join(options.dataDir(), "ecom", "approvals", id, name));
        return { ok: true, value: `data:image/png;base64,${bytes.toString("base64")}` };
      } catch {
        return { ok: false, message: "截图找不到了" };
      }
    },
  );

  options.ipcMain.handle(ECOM_SHOPS_CHANNELS.allowedItemSave, (_event, input: unknown) =>
    guard(async () => {
      const parsed = allowedItemSchema.safeParse(input);
      if (!parsed.success)
        throw new EmployeesInputError(parsed.error.issues[0]?.message ?? "参数不对");
      const item = parsed.data;
      if (!options.getStore().getShop(item.shopId)) throw new EmployeesInputError("店铺不存在");
      await store.updateSettings((settings) => {
        const rest = settings.allowedItems.filter(
          (i) => !(i.shopId === item.shopId && i.itemId === item.itemId),
        );
        if (rest.length >= MAX_ALLOWED_ITEMS)
          throw new EmployeesInputError(`可动商品清单最多 ${MAX_ALLOWED_ITEMS} 个`);
        settings.allowedItems = [...rest, item];
      });
    }),
  );
  options.ipcMain.handle(
    ECOM_SHOPS_CHANNELS.allowedItemRemove,
    (_event, shopId: unknown, itemId: unknown) =>
      guard(async () => {
        await store.updateSettings((settings) => {
          settings.allowedItems = settings.allowedItems.filter(
            (i) => !(i.shopId === shopId && i.itemId === itemId),
          );
        });
      }),
  );
  options.ipcMain.handle(ECOM_SHOPS_CHANNELS.promoSave, (_event, input: unknown) =>
    guard(async () => {
      const parsed = promoSchema.safeParse(input);
      if (!parsed.success)
        throw new EmployeesInputError(parsed.error.issues[0]?.message ?? "参数不对");
      const promo = parsed.data;
      await store.updateSettings((settings) => {
        const rest = settings.promos.filter((p) => p.id !== promo.id);
        if (rest.length >= MAX_PROMOS) throw new EmployeesInputError(`活动最多 ${MAX_PROMOS} 个`);
        settings.promos = [...rest, promo].sort((a, b) => a.deadline.localeCompare(b.deadline));
      });
    }),
  );
  options.ipcMain.handle(ECOM_SHOPS_CHANNELS.promoRemove, (_event, id: unknown) =>
    guard(async () => {
      await store.updateSettings((settings) => {
        settings.promos = settings.promos.filter((p) => p.id !== id);
      });
    }),
  );

  const stop = engine.start();
  return {
    stop,
    /** 模型中心改了：值守台马上显示新的那家。 */
    modelsChanged: () => {
      thinkerCache = null;
      classifierCache = null;
    },
  };
}
