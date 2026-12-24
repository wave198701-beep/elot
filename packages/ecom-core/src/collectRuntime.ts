// 采集运行时：一次采集请求 → 成功（数据 + 溯源 + 要入库的记录）或失败（原因码）。
// 只编排，不碰 Electron 和数据库：店铺窗口、脚本执行、脚本读取都通过 ports 注入，便于测试。
//
// 顺序：请求格式 → 重复请求 → 店铺存在 → 店铺忙 → 窗口与页面地址/版本 → 页面匹配 → 资源存在 → 登录
//     → 缓存 → 限速与配额 → 数据 schema → 读脚本 → 执行（超时、取消）→ 执行后页面是否跳转 → 结果校验。
import type { z } from "zod";
import { type AdapterManifest, classifyPage } from "./adapterManifest.js";
import {
  type CollectFailure,
  type CollectRequest,
  type CollectSuccess,
  collectRequestSchema,
} from "./collect.js";
import type { ReasonCode } from "./reasons.js";
import { createRateLimiter, type RateLimiter } from "./rateLimiter.js";
import type { LoginStatus, Shop } from "./shop.js";
import { validateCollected } from "./validate.js";

/** 一条要入库的记录（和桌面端数据库的 RecordInput 同形）。 */
export interface CollectRecord {
  /** 同一店铺、同一数据集内唯一，用来去重。 */
  recordKey: string;
  /** 业务日期 YYYY-MM-DD（北京时间），按天的指标必填。 */
  bizDate?: string;
  data: unknown;
}

/** 清单里 schema 名对应的数据 schema、入库数据集和拆分规则（在适配器代码里注册）。 */
export interface CollectSchemaBinding {
  schema: z.ZodType;
  dataset: string;
  toRecords(data: unknown): CollectRecord[];
}

export interface ShopPageState {
  url: string;
  /** 页面每次主框架跳转加一。 */
  revision: number;
}

export type CollectorSource =
  | { ok: true; source: string }
  | {
      ok: false;
      reason: Extract<ReasonCode, "collector_too_large" | "adapter_not_found">;
      message: string;
    };

export interface CollectRuntimePorts {
  now(): Date;
  getShop(shopId: string): Shop | null;
  getLoginStatus(shopId: string): LoginStatus;
  /** 店铺窗口当前页面；窗口没开时 null。 */
  pageState(shopId: string): ShopPageState | null;
  manifests(): readonly AdapterManifest[];
  schemas(): Readonly<Record<string, CollectSchemaBinding>>;
  loadCollector(adapterId: string, collectorPath: string): Promise<CollectorSource>;
  /** 定时器（核心库不直接用定时器）：ms 毫秒后调用 onFire，返回取消函数。桌面端传 setTimeout/clearTimeout 包装。 */
  startTimer(ms: number, onFire: () => void): () => void;
  /** 在店铺页面里执行采集脚本，返回脚本的原始结果；signal 触发时应尽快放弃。 */
  execute(shopId: string, source: string, signal: AbortSignal): Promise<unknown>;
}

export interface CollectRuntimeOptions {
  /** 单次脚本执行最长时间，默认 30 秒。 */
  timeoutMs?: number;
  /** 同一店铺、同一页面、同一资源的结果缓存多久，默认 60 秒；0 表示不缓存。 */
  cacheTtlMs?: number;
  /** 最多记住多少个已处理的请求 ID 用来拒绝重复请求，默认 1000。 */
  rememberRequests?: number;
  limiter?: RateLimiter;
}

export type CollectOutcome =
  | {
      result: CollectSuccess;
      records: { dataset: string; items: CollectRecord[] };
    }
  | { result: CollectFailure; records: null };

const MAX_MESSAGE = 300;

export function createCollectRuntime(
  ports: CollectRuntimePorts,
  options: CollectRuntimeOptions = {},
) {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const cacheTtlMs = options.cacheTtlMs ?? 60_000;
  const rememberRequests = options.rememberRequests ?? 1000;
  const limiter = options.limiter ?? createRateLimiter();
  const seenRequests = new Set<string>();
  const busyShops = new Set<string>();
  const running = new Map<string, AbortController>();
  const cache = new Map<
    string,
    { at: number; outcome: Extract<CollectOutcome, { records: object }> }
  >();

  function remember(requestId: string) {
    seenRequests.add(requestId);
    if (seenRequests.size > rememberRequests) {
      const oldest = seenRequests.values().next().value;
      if (oldest !== undefined) seenRequests.delete(oldest);
    }
  }

  async function run(input: CollectRequest): Promise<CollectOutcome> {
    const request = collectRequestSchema.parse(input);
    const startedAt = ports.now().getTime();
    const fail = (reason: ReasonCode, message = ""): CollectOutcome => ({
      result: {
        ok: false,
        requestId: request.requestId,
        shopId: request.shopId,
        reason,
        message: message.slice(0, MAX_MESSAGE),
        issues: [],
        durationMs: Math.max(0, ports.now().getTime() - startedAt),
      },
      records: null,
    });

    if (seenRequests.has(request.requestId)) return fail("duplicate_request");
    remember(request.requestId);

    const shop = ports.getShop(request.shopId);
    if (!shop) return fail("shop_not_found");
    if (busyShops.has(shop.id)) return fail("shop_busy");
    busyShops.add(shop.id);
    try {
      return await runForShop(request, shop, startedAt, fail);
    } finally {
      busyShops.delete(shop.id);
      running.delete(request.requestId);
    }
  }

  async function runForShop(
    request: CollectRequest,
    shop: Shop,
    startedAt: number,
    fail: (reason: ReasonCode, message?: string) => CollectOutcome,
  ): Promise<CollectOutcome> {
    const page = ports.pageState(shop.id);
    if (!page) return fail("page_not_matched", "店铺窗口没有打开");
    if (page.url !== request.expectedUrl) return fail("page_changed");
    if (
      request.expectedPageRevision !== undefined &&
      page.revision !== request.expectedPageRevision
    ) {
      return fail("revision_mismatch");
    }

    const matched = classifyPage(ports.manifests(), page.url);
    if (!matched) return fail("page_not_matched");
    const resource = matched.resources.find((r) => r.id === request.resourceId);
    if (!resource) return fail("resource_not_found");
    if (matched.authRequired && ports.getLoginStatus(shop.id) !== "logged_in") {
      return fail("auth_required");
    }

    const cacheKey = `${shop.id}\n${page.url}\n${resource.id}`;
    const cached = cache.get(cacheKey);
    if (cached && cacheTtlMs > 0 && startedAt - cached.at < cacheTtlMs) {
      return {
        result: {
          ...cached.outcome.result,
          requestId: request.requestId,
          durationMs: 0,
          fromCache: true,
        },
        records: cached.outcome.records,
      };
    }

    const manifest = ports.manifests().find((m) => m.id === matched.adapterId);
    if (!manifest) return fail("adapter_not_found");
    const decision = limiter.acquire(`${shop.id}\n${manifest.id}`, manifest.rateLimit, ports.now());
    if (!decision.ok) {
      return decision.reason === "rate_limited"
        ? fail("rate_limited", `请 ${Math.ceil(decision.retryAfterMs / 1000)} 秒后再试`)
        : fail("quota_exceeded", `今天已采集 ${decision.usedToday} 次`);
    }

    const binding = ports.schemas()[resource.schema];
    if (!binding) return fail("adapter_not_found", `数据 schema ${resource.schema} 没有注册`);
    const collector = await ports.loadCollector(manifest.id, resource.collector);
    if (!collector.ok) return fail(collector.reason, collector.message);

    const controller = new AbortController();
    running.set(request.requestId, controller);
    let raw: unknown;
    let stopTimer: (() => void) | undefined;
    try {
      raw = await Promise.race([
        ports.execute(shop.id, collector.source, controller.signal),
        new Promise<never>((_, reject) => {
          stopTimer = ports.startTimer(timeoutMs, () => {
            controller.abort("timeout");
            reject(new CollectAbort("timeout"));
          });
          controller.signal.addEventListener("abort", () => {
            if (controller.signal.reason === "cancelled") reject(new CollectAbort("cancelled"));
          });
        }),
      ]);
    } catch (error) {
      // 取消或超时后脚本自己也可能抛错，以中止原因为准。
      if (controller.signal.aborted) {
        return controller.signal.reason === "timeout"
          ? fail("collector_timeout")
          : fail("cancelled");
      }
      if (error instanceof CollectAbort) {
        return error.kind === "timeout" ? fail("collector_timeout") : fail("cancelled");
      }
      return fail("script_error", error instanceof Error ? error.message : String(error));
    } finally {
      stopTimer?.();
    }

    // 执行期间页面跳转了，结果可能来自别的页面，不能用。
    const after = ports.pageState(shop.id);
    if (!after || after.url !== page.url || after.revision !== page.revision)
      return fail("page_changed");

    const checked = validateCollected(binding.schema, raw);
    if (!checked.ok) {
      const outcome = fail(checked.reason, checked.message);
      if (!outcome.result.ok) outcome.result.issues = checked.issues;
      return outcome;
    }

    let items: CollectRecord[];
    try {
      items = binding.toRecords(checked.data);
    } catch (error) {
      return fail("schema_invalid", error instanceof Error ? error.message : "拆分记录失败");
    }
    if (items.length === 0) return fail("no_items_found");

    const collectedAt = ports.now();
    const outcome = {
      result: {
        ok: true as const,
        requestId: request.requestId,
        shopId: shop.id,
        adapterId: manifest.id,
        adapterVersion: manifest.version,
        resourceId: resource.id,
        schemaName: resource.schema,
        data: checked.data,
        recordCount: items.length,
        provenance: {
          kind: "page" as const,
          shopId: shop.id,
          url: page.url,
          adapterId: manifest.id,
          adapterVersion: manifest.version,
          resourceId: resource.id,
          collectedAt: collectedAt.toISOString(),
        },
        durationMs: Math.max(0, collectedAt.getTime() - startedAt),
        fromCache: false,
      },
      records: { dataset: binding.dataset, items },
    };
    if (cacheTtlMs > 0) cache.set(cacheKey, { at: collectedAt.getTime(), outcome });
    return outcome;
  }

  return {
    run,
    /** 取消正在执行的采集；没有在执行返回 false。 */
    cancel(requestId: string): boolean {
      const controller = running.get(requestId);
      if (!controller) return false;
      controller.abort("cancelled");
      return true;
    },
    /** 清掉某个店铺的缓存（如重新登录、删除店铺后）。 */
    clearCache(shopId?: string) {
      if (!shopId) return cache.clear();
      for (const key of cache.keys()) if (key.startsWith(`${shopId}\n`)) cache.delete(key);
    },
  };
}

class CollectAbort extends Error {
  constructor(readonly kind: "timeout" | "cancelled") {
    super(kind);
  }
}

export type CollectRuntime = ReturnType<typeof createCollectRuntime>;
