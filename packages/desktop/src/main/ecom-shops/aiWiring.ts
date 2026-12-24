// 把电商工具接到软件里的 AI：工具读写都走这里的 ports（店铺、数据库、店铺窗口、采集运行时）。
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import {
  type AdapterManifest,
  type AiCollectOutcome,
  type AlertSettings,
  type CollectSchemaBinding,
  createCollectRuntime,
  type EcomToolPorts,
  ecomTools,
  formatId,
  isEcomReadOnlyTool,
} from "@ecom/core";
import {
  createEcomMcpDispatcher,
  ECOM_MCP_SERVER_NAME,
  loadOrCreateToken,
  pipePathFor,
  registerEcomMcpServer,
  startEcomPipeServer,
} from "../ecom-ai/index.js";
import { createCollectorReader, loadAdapterManifests } from "../ecom-collect/index.js";
import type { EcomStore } from "../ecom-store/index.js";
import type { createElectronShopWindows } from "./electronShopWindows.js";

type ShopWindows = ReturnType<typeof createElectronShopWindows>;

export interface EcomAiWiringOptions {
  getStore(): EcomStore;
  windows: ShopWindows;
  dataDir: string;
  /** 隔离后的主目录（AI 程序的 `.zcode/cli/config.json` 在这里）。 */
  homeDir: string | undefined;
  /** 内置采集规则目录（打包后在 resources/ecom-adapters；没有就不提供采集工具）。 */
  adaptersDir: string;
  /** 采集规则的数据 schema（M1-8 起由适配器代码登记）。 */
  schemas: Readonly<Record<string, CollectSchemaBinding>>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void };
  /** 用户调过的告警设置（M2-5）。 */
  alertSettings?: () => Partial<AlertSettings>;
  /** 竞品关注列表（M2-7）。 */
  competitors?: EcomToolPorts["competitors"];
  /** 采集前的检查（M3-9b）：返回中文原因表示不能采（授权过期、节点没有这个店的租约）。 */
  collectGate?: (shopId: string) => Promise<string | null>;
  /** 出图草稿和账单（M4-8）：AI 只能填草稿、看账单。 */
  visual?: EcomToolPorts["visual"];
}

/** 建 ports：采集只在有可用采集规则时提供。 */
export function createEcomToolPorts(
  options: Pick<
    EcomAiWiringOptions,
    | "getStore"
    | "windows"
    | "schemas"
    | "adaptersDir"
    | "alertSettings"
    | "competitors"
    | "collectGate"
    | "visual"
  >,
  manifests: readonly AdapterManifest[],
): EcomToolPorts {
  const now = () => new Date();
  const ports: EcomToolPorts = {
    now,
    listShops: () => {
      const store = options.getStore();
      return store.listShops().map((shop) => ({
        shop,
        login: store.getLoginState(shop.id),
        windowOpen: options.windows.isOpen(shop.id),
      }));
    },
    summarizeRecords: () => options.getStore().summarizeRecords(),
    queryRecords: (query) => options.getStore().queryRecords(query),
    dailyTotals: (query) => options.getStore().dailyTotals(query),
    ...(options.alertSettings ? { alertSettings: options.alertSettings } : {}),
    ...(options.competitors ? { competitors: options.competitors } : {}),
    ...(options.visual ? { visual: options.visual } : {}),
  };
  if (manifests.length === 0) return ports;

  const runtime = createCollectRuntime({
    now,
    startTimer: (ms, onFire) => {
      const timer = setTimeout(onFire, ms);
      return () => clearTimeout(timer);
    },
    getShop: (id) => options.getStore().getShop(id),
    getLoginStatus: (id) => options.getStore().getLoginState(id).status,
    pageState: (id) => options.windows.pageState(id),
    manifests: () => manifests,
    schemas: () => options.schemas,
    loadCollector: createCollectorReader(options.adaptersDir),
    execute: (shopId, source) => options.windows.runCollector(shopId, source),
  });
  ports.collect = async ({ shopId, resourceId, trigger }): Promise<AiCollectOutcome> => {
    const blocked = await options.collectGate?.(shopId);
    if (blocked) return { ok: false, message: blocked };
    const page = options.windows.pageState(shopId);
    if (!page || !/^https?:/.test(page.url)) {
      return { ok: false, reason: "page_not_matched", message: "店铺窗口没有打开，或还没打开网页" };
    }
    const request = {
      requestId: formatId("req", randomUUID()),
      shopId,
      resourceId,
      expectedUrl: page.url,
      expectedPageRevision: page.revision,
      trigger: trigger ?? "agent",
      requestedAt: now().toISOString(),
    };
    const outcome = await runtime.run(request);
    const saved = options.getStore().recordCollect(request, outcome.result, outcome.records);
    if (!saved.ok) {
      return {
        ok: false,
        reason: saved.reason ?? undefined,
        message: outcome.result.ok ? "" : outcome.result.message,
      };
    }
    return {
      ok: true,
      recordCount: outcome.records?.items.length ?? 0,
      dataset: outcome.records?.dataset,
    };
  };
  return ports;
}

/** 启动：加载采集规则 → 开管道 → 登记到 AI 的 MCP 配置。失败只记日志，不影响软件其他功能。 */
export async function startEcomAiTools(
  options: EcomAiWiringOptions,
): Promise<{ close(): void } | null> {
  try {
    const loaded = await loadAdapterManifests(options.adaptersDir);
    for (const error of loaded.errors) options.logger.warn("[ecom-ai] adapter skipped", error);
    const ports = createEcomToolPorts(options, loaded.manifests);
    const dispatcher = createEcomMcpDispatcher({
      tools: () => ecomTools(ports),
      ports: () => ports,
      logger: options.logger,
    });
    const endpoint = await startEcomPipeServer({
      dispatcher,
      pipePath: pipePathFor(options.dataDir),
      token: loadOrCreateToken(join(options.dataDir, "ecom", "mcp-token")),
      logger: options.logger,
    });
    const registered = registerEcomMcpServer({
      homeDir: options.homeDir,
      execPath: process.execPath,
      pipePath: endpoint.pipePath,
      token: endpoint.token,
      // 主对话里只读工具免确认（M4-11）。
      autoApproveTools: ecomTools(ports)
        .filter((tool) => isEcomReadOnlyTool(tool.name))
        .map((tool) => `mcp__${ECOM_MCP_SERVER_NAME}__${tool.name}`),
    });
    options.logger.info("[ecom-ai] tools ready", {
      registered,
      adapters: loaded.manifests.length,
    });
    return endpoint;
  } catch (error) {
    options.logger.warn("[ecom-ai] failed to start", error);
    return null;
  }
}
