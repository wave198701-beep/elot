// 团队服务器连接（M3-9）：连接、登录、授权状态（离线校验）、本机店铺对应服务器店铺、增量回传数据。
//
// - 设置存 <数据目录>/ecom/team-server.json；登录令牌用系统加密（safeStorage）后再存，密码不保存。
// - 授权码用第一次连接时记下的服务器公钥离线校验（Ed25519）；没网也能判断授权状态。
// - 授权过期（过了宽限期）后不再回传；本机数据照常能看。
// - 回传按（更新时间, id）增量翻页；每回传成功一页就记下进度，下次从断点接着传。服务器按 recordKey 去重，重传无害。
// - 回传时把店铺 ID（含溯源里的店铺 ID）换成服务器上的店铺 ID，其他溯源信息原样保留。
// - 只回传 TEAM_UPLOAD_DATASETS 里的数据集；结算流水、退款、评价原文不出本机（M5-2）。
import { createPublicKey, verify as cryptoVerify } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  LICENSE_PLAN_LABELS,
  LICENSE_STATE_LABELS,
  type LicensePayload,
  licenseCapabilities,
  licenseDaysLeft,
  licenseState,
  type ServerShopOption,
  splitLicenseToken,
  TEAM_UPLOAD_DATASETS,
  type TeamLicenseView,
  type TeamNodeView,
  type TeamServerStatus,
  PRODUCT_DISPLAY_NAME,
} from "@ecom/core";
import type { SecretBox } from "./webhooks.js";

export class TeamServerError extends Error {}

export type TeamFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal },
) => Promise<{ status: number; json(): Promise<unknown> }>;

interface UploadCursor {
  updatedAt: string;
  id: number;
}

interface StoredConfig {
  serverUrl: string | null;
  publicKeyPem: string | null;
  sessionSealed: string | null;
  user: { username: string; displayName: string; role: string } | null;
  team: { id: string; name: string } | null;
  licenseToken: string | null;
  /** 本机店铺 ID → 服务器店铺 ID 和名字。 */
  shopMap: Record<string, { serverShopId: string; serverShopName: string }>;
  cursors: Record<string, UploadCursor>;
  lastUpload: Record<string, { at: string; sent: number; ok: boolean; message: string }>;
  /** 节点模式（M3-9b）：这台电脑登记为采集节点后的身份；令牌加密保存。 */
  node: { id: string; name: string; tokenSealed: string; enabled: boolean } | null;
}

const EMPTY: StoredConfig = {
  serverUrl: null,
  publicKeyPem: null,
  sessionSealed: null,
  user: null,
  team: null,
  licenseToken: null,
  shopMap: {},
  cursors: {},
  lastUpload: {},
  node: null,
};

interface HeldLease {
  epoch: number;
  /** 本机单调时钟上的截止时刻：到点没续上就当作没有（不看墙上时钟，改系统时间也不受影响）。 */
  deadline: number;
}

export interface UploadRecordSource {
  getShop(shopId: string): { id: string; name: string } | null;
  listShops(): Array<{ id: string; name: string }>;
  listRecordsChangedSince(
    shopId: string,
    after: UploadCursor | null,
    limit?: number,
  ): Array<{
    id: number;
    dataset: string;
    recordKey: string;
    bizDate: string | null;
    data: unknown;
    provenance: object;
    updatedAt: string;
  }>;
}

const PAGE_SIZE = 500;
const DEFAULT_HEARTBEAT_MS = 30_000;
const MAX_PAGES_PER_UPLOAD = 200;

/** 用服务器公钥离线校验授权码：格式对、签名对才返回载荷。 */
export function verifyLicenseOffline(token: string, publicKeyPem: string): LicensePayload | null {
  const split = splitLicenseToken(token);
  if (!split) return null;
  try {
    return cryptoVerify(null, split.signedBytes, createPublicKey(publicKeyPem), split.signature)
      ? split.payload
      : null;
  } catch {
    return null;
  }
}

/** 服务器地址：只收 https；http 只允许本机（127.0.0.1 / localhost，开发和本机试用）。 */
export function normalizeServerUrl(input: unknown): string {
  if (typeof input !== "string" || input.trim() === "") throw new TeamServerError("请填服务器地址");
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new TeamServerError("服务器地址格式不对，例如 https://team.example.com");
  }
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new TeamServerError("服务器地址必须是 https 开头（本机试用可以用 http://127.0.0.1）");
  }
  if (url.username || url.password) throw new TeamServerError("服务器地址里不能带账号密码");
  return url.origin;
}

export function createTeamServerClient(options: {
  dataDir(): string;
  box: SecretBox;
  fetch: TeamFetch;
  now(): Date;
  records(): UploadRecordSource;
  timeoutMs?: number;
  /** 本机单调时钟（毫秒），测试可替换。 */
  monotonicMs?: () => number;
  appVersion?: string;
}) {
  const file = () => join(options.dataDir(), "ecom", "team-server.json");
  const timeoutMs = options.timeoutMs ?? 15_000;
  let uploading: Set<string> = new Set();
  const monotonic = options.monotonicMs ?? (() => performance.now());
  /** 服务器店铺 ID → 本机持有的租约。只在内存里：重启后要等下一次心跳重新拿。 */
  const leases = new Map<string, HeldLease>();
  let heartbeatIntervalMs = DEFAULT_HEARTBEAT_MS;

  async function load(): Promise<StoredConfig> {
    try {
      const data = JSON.parse(await readFile(file(), "utf8")) as Partial<StoredConfig>;
      return { ...EMPTY, ...data };
    } catch {
      return { ...EMPTY };
    }
  }
  async function save(config: StoredConfig): Promise<void> {
    await mkdir(dirname(file()), { recursive: true });
    const tmp = `${file()}.tmp`;
    await writeFile(tmp, JSON.stringify(config, null, 2), "utf8");
    await rename(tmp, file());
  }

  function nodeToken(config: StoredConfig): string | null {
    if (!config.node) return null;
    try {
      return options.box.decrypt(config.node.tokenSealed);
    } catch {
      return null;
    }
  }

  function sessionToken(config: StoredConfig): string | null {
    if (!config.sessionSealed) return null;
    try {
      return options.box.decrypt(config.sessionSealed);
    } catch {
      return null;
    }
  }

  async function request(
    config: StoredConfig,
    method: string,
    path: string,
    body?: unknown,
    auth: "user" | "node" | "none" = "user",
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    if (!config.serverUrl) throw new TeamServerError("还没连接团队服务器");
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (auth === "user") {
      const token = sessionToken(config);
      if (!token) throw new TeamServerError("请先登录团队服务器");
      headers.Authorization = `Bearer ${token}`;
    } else if (auth === "node") {
      const token = nodeToken(config);
      if (!token) throw new TeamServerError("这台电脑还没登记为采集节点");
      headers.Authorization = `Bearer ${token}`;
    }
    let response: Awaited<ReturnType<TeamFetch>>;
    try {
      response = await options.fetch(`${config.serverUrl}${path}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new TeamServerError("连不上团队服务器（地址不对、没联网或服务器没开）");
    }
    let json: Record<string, unknown> = {};
    try {
      const parsed = await response.json();
      if (parsed && typeof parsed === "object") json = parsed as Record<string, unknown>;
    } catch {
      // 不是 JSON：当作服务器出错
    }
    if (auth === "user" && response.status === 401) {
      config.sessionSealed = null;
      await save(config);
      throw new TeamServerError("团队服务器的登录已过期，请重新登录");
    }
    if (auth === "node" && response.status === 401) {
      // 节点被停用或删除：身份作废，需要重新配对
      config.node = null;
      leases.clear();
      await save(config);
      throw new TeamServerError("这台电脑的节点身份已失效（被停用或删除），请重新配对");
    }
    return { status: response.status, body: json };
  }

  function serverMessage(body: Record<string, unknown>, fallback: string): string {
    const error = body.error as { message?: unknown } | undefined;
    return typeof error?.message === "string" && error.message.length <= 200
      ? error.message
      : fallback;
  }

  function licenseView(config: StoredConfig): TeamLicenseView {
    const payload =
      config.licenseToken && config.publicKeyPem
        ? verifyLicenseOffline(config.licenseToken, config.publicKeyPem)
        : null;
    const valid = payload && (!config.team || payload.teamId === config.team.id) ? payload : null;
    const now = options.now().getTime();
    const state = licenseState(valid, now);
    return {
      state,
      stateLabel: LICENSE_STATE_LABELS[state],
      planLabel: valid ? LICENSE_PLAN_LABELS[valid.plan] : null,
      daysLeft: valid ? licenseDaysLeft(valid, now) : 0,
      expiresAt: valid?.expiresAt ?? null,
      capabilities: licenseCapabilities(state),
      limits: valid
        ? { seats: valid.seats, maxShops: valid.maxShops, maxNodes: valid.maxNodes }
        : null,
    };
  }

  async function refreshLicense(config: StoredConfig): Promise<void> {
    const result = await request(config, "GET", "/api/license");
    if (result.status !== 200) return;
    const token = typeof result.body.token === "string" ? result.body.token : null;
    // 只存能用公钥校验通过的；校验不过的当作没有（不覆盖本机已有的有效授权）
    if (token && config.publicKeyPem && verifyLicenseOffline(token, config.publicKeyPem)) {
      config.licenseToken = token;
    } else if (token === null) {
      config.licenseToken = null;
    }
  }

  async function serverShops(): Promise<ServerShopOption[]> {
    const config = await load();
    const result = await request(config, "GET", "/api/shops");
    if (result.status !== 200 || !Array.isArray(result.body.shops)) {
      throw new TeamServerError(serverMessage(result.body, "读服务器店铺失败"));
    }
    return (result.body.shops as Array<Record<string, unknown>>).map((shop) => ({
      id: String(shop.id),
      name: String(shop.name),
      platform: String(shop.platform),
    }));
  }

  /**
   * 把一个店的新数据按页传到服务器，每页成功就记进度。
   * 账号回传走 /api/ingest；节点回传走 /api/node/ingest 并带上租约号，租约丢了服务器会拒（409）。
   */
  async function pushNewRecords(
    config: StoredConfig,
    localShopId: string,
    serverShopId: string,
    as: "user" | "node",
    onProgress: (sent: number) => void,
  ): Promise<{ sent: number; done: boolean }> {
    let sent = 0;
    for (let page = 0; page < MAX_PAGES_PER_UPLOAD; page += 1) {
      const rows = options
        .records()
        .listRecordsChangedSince(localShopId, config.cursors[localShopId] ?? null, PAGE_SIZE);
      if (rows.length === 0) return { sent, done: true };
      // 结算、退款、评价原文只留在本机（M5-2）；进度照样往后走。
      const byDataset = new Map<string, typeof rows>();
      for (const row of rows) {
        if (!TEAM_UPLOAD_DATASETS.has(row.dataset)) continue;
        byDataset.set(row.dataset, [...(byDataset.get(row.dataset) ?? []), row]);
      }
      for (const [dataset, items] of byDataset) {
        const batch = {
          shopId: serverShopId,
          dataset,
          records: items.map((row) => ({
            recordKey: row.recordKey,
            ...(row.bizDate ? { bizDate: row.bizDate } : {}),
            data: row.data,
            provenance: { ...row.provenance, shopId: serverShopId },
          })),
        };
        let result: { status: number; body: Record<string, unknown> };
        if (as === "node") {
          const lease = currentLease(serverShopId);
          if (!lease) throw new TeamServerError("这个店的租约已过期，停止回传");
          result = await request(
            config,
            "POST",
            "/api/node/ingest",
            { ...batch, leaseEpoch: lease.epoch },
            "node",
          );
          if (result.status === 409) leases.delete(serverShopId);
        } else {
          result = await request(config, "POST", "/api/ingest", batch);
        }
        if (result.status !== 200) {
          throw new TeamServerError(serverMessage(result.body, `回传失败（${result.status}）`));
        }
      }
      const last = rows[rows.length - 1]!;
      config.cursors[localShopId] = { updatedAt: last.updatedAt, id: last.id };
      sent += rows.length;
      onProgress(sent);
      await save(config);
    }
    return { sent, done: false };
  }

  async function releaseAll(config: StoredConfig): Promise<void> {
    const held = [...leases.keys()];
    leases.clear();
    if (!config.node || !config.serverUrl) return;
    for (const shopId of held) {
      try {
        await request(config, "POST", "/api/node/release", { shopId }, "node");
      } catch {
        // 交还失败也没关系：租约到期后服务器会自己收回
      }
    }
  }

  function currentLease(serverShopId: string): HeldLease | null {
    const lease = leases.get(serverShopId);
    if (!lease) return null;
    if (monotonic() >= lease.deadline) {
      leases.delete(serverShopId);
      return null;
    }
    return lease;
  }

  function nodeView(config: StoredConfig): TeamNodeView {
    const held = Object.entries(config.shopMap)
      .map(([localShopId, mapped]) => ({
        localShopId,
        mapped,
        lease: currentLease(mapped.serverShopId),
      }))
      .filter((item) => item.lease !== null)
      .map((item) => ({
        localShopId: item.localShopId,
        serverShopName: item.mapped.serverShopName,
        remainingMs: Math.max(0, Math.round(item.lease!.deadline - monotonic())),
      }));
    return {
      paired: config.node !== null,
      name: config.node?.name ?? null,
      enabled: config.node?.enabled ?? false,
      heldShops: held,
    };
  }

  async function status(): Promise<TeamServerStatus> {
    const config = await load();
    const shops = options.records().listShops();
    return {
      serverUrl: config.serverUrl,
      loggedIn: sessionToken(config) !== null,
      user: config.user,
      teamName: config.team?.name ?? null,
      license: licenseView(config),
      node: nodeView(config),
      encryptionAvailable: options.box.available(),
      shops: shops.map((shop) => ({
        localShopId: shop.id,
        localName: shop.name,
        serverShopId: config.shopMap[shop.id]?.serverShopId ?? null,
        serverShopName: config.shopMap[shop.id]?.serverShopName ?? null,
        lastUpload: config.lastUpload[shop.id] ?? null,
      })),
    };
  }

  return {
    status,

    /** 出图经团队服务器（M4-14）：服务器地址和登录令牌；没连接或没登录为 null。只在主进程里用。 */
    async session(): Promise<{ serverUrl: string; token: string } | null> {
      const config = await load();
      const token = sessionToken(config);
      return config.serverUrl && token ? { serverUrl: config.serverUrl, token } : null;
    },

    /** 以登录身份调团队服务器的接口（M4-14 出图账户、点数）；非 2xx 时用服务器的中文说明报错。 */
    async call(method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
      const result = await request(await load(), method, path, body);
      if (result.status < 200 || result.status >= 300) {
        throw new TeamServerError(serverMessage(result.body, "团队服务器操作失败，请重试"));
      }
      return result.body;
    },

    /** 连接（或换）服务器：检查是不是 EcomPilot 团队服务器，记下授权公钥。换地址会清掉登录和店铺对应关系。 */
    async connect(input: unknown): Promise<TeamServerStatus> {
      const serverUrl = normalizeServerUrl(input);
      const current = await load();
      const config: StoredConfig =
        current.serverUrl === serverUrl ? current : { ...EMPTY, serverUrl };
      const health = await request(config, "GET", "/api/health", undefined, "none");
      if (health.status !== 200 || health.body.service !== "ecompilot-server") {
        throw new TeamServerError(`这个地址不是${PRODUCT_DISPLAY_NAME}团队服务器`);
      }
      const key = await request(config, "GET", "/api/license/public-key", undefined, "none");
      const pem = key.body.publicKeyPem;
      if (key.status !== 200 || typeof pem !== "string" || !pem.includes("BEGIN PUBLIC KEY")) {
        throw new TeamServerError("服务器没给授权公钥，请升级团队服务器");
      }
      if (config.publicKeyPem && config.publicKeyPem !== pem) {
        // 服务器换了签名钥匙：旧授权作废，重新拿
        config.licenseToken = null;
      }
      config.publicKeyPem = pem;
      await save(config);
      return status();
    },

    /** 登录：密码只用来换登录令牌，不保存。令牌用系统加密后存。 */
    async login(username: unknown, password: unknown): Promise<TeamServerStatus> {
      if (typeof username !== "string" || typeof password !== "string" || !username || !password) {
        throw new TeamServerError("请填用户名和密码");
      }
      if (!options.box.available()) {
        throw new TeamServerError("这台电脑的系统加密不可用，不能保存登录");
      }
      const config = await load();
      const result = await request(
        config,
        "POST",
        "/api/auth/login",
        { username, password },
        "none",
      );
      if (result.status !== 200 || typeof result.body.token !== "string") {
        throw new TeamServerError(serverMessage(result.body, "登录失败，请重试"));
      }
      config.sessionSealed = options.box.encrypt(result.body.token);
      const me = await request(config, "GET", "/api/me");
      const user = me.body.user as StoredConfig["user"] | undefined;
      const team = me.body.team as StoredConfig["team"] | undefined;
      if (config.team && team && config.team.id !== team.id) {
        // 换了团队：本机店铺的对应关系和进度都不再适用
        config.shopMap = {};
        config.cursors = {};
        config.lastUpload = {};
        config.licenseToken = null;
      }
      config.user = user
        ? { username: user.username, displayName: user.displayName, role: user.role }
        : null;
      config.team = team ? { id: team.id, name: team.name } : null;
      await refreshLicense(config);
      await save(config);
      return status();
    },

    async logout(): Promise<TeamServerStatus> {
      const config = await load();
      if (sessionToken(config)) {
        try {
          await request(config, "POST", "/api/auth/logout");
        } catch {
          // 服务器连不上也照样在本机退出
        }
      }
      config.sessionSealed = null;
      await save(config);
      return status();
    },

    /** 联网刷新授权（打开设置页、回传前调用）；连不上时沿用本机缓存的授权。 */
    async refresh(): Promise<TeamServerStatus> {
      const config = await load();
      if (sessionToken(config)) {
        try {
          await refreshLicense(config);
          await save(config);
        } catch (error) {
          if (!(error instanceof TeamServerError)) throw error;
        }
      }
      return status();
    },

    serverShops,

    /** 本机店铺对应到服务器店铺；传 null 取消。换对应关系会从头回传。 */
    async setMapping(localShopId: unknown, serverShopId: unknown): Promise<TeamServerStatus> {
      if (typeof localShopId !== "string" || !options.records().getShop(localShopId)) {
        throw new TeamServerError("本机没有这个店铺");
      }
      const config = await load();
      if (serverShopId === null) {
        delete config.shopMap[localShopId];
      } else {
        if (typeof serverShopId !== "string") throw new TeamServerError("参数不对");
        const target = (await serverShops()).find((shop) => shop.id === serverShopId);
        if (!target) throw new TeamServerError("服务器上没有这个店铺，或者你没有这个店的权限");
        const taken = Object.entries(config.shopMap).find(
          ([local, mapped]) => local !== localShopId && mapped.serverShopId === serverShopId,
        );
        if (taken) throw new TeamServerError("这个服务器店铺已经对应了本机另一个店");
        config.shopMap[localShopId] = { serverShopId, serverShopName: target.name };
      }
      delete config.cursors[localShopId];
      delete config.lastUpload[localShopId];
      await save(config);
      return status();
    },

    /** 把一个店还没传过（或传过后又变了）的数据传到服务器。 */
    async upload(localShopId: unknown): Promise<{ sent: number; done: boolean }> {
      if (typeof localShopId !== "string" || !options.records().getShop(localShopId)) {
        throw new TeamServerError("本机没有这个店铺");
      }
      if (uploading.has(localShopId)) throw new TeamServerError("这个店正在回传，请稍等");
      uploading = new Set(uploading).add(localShopId);
      const config = await load();
      let sent = 0;
      const finish = async (ok: boolean, message: string) => {
        config.lastUpload[localShopId] = { at: options.now().toISOString(), sent, ok, message };
        await save(config);
      };
      try {
        const mapped = config.shopMap[localShopId];
        if (!mapped) throw new TeamServerError("先把这个店对应到服务器上的店铺");
        await refreshLicense(config);
        if (!licenseView(config).capabilities.upload) {
          throw new TeamServerError("授权已过期或没有授权，暂停回传；本机数据照常能看");
        }
        const pushed = await pushNewRecords(
          config,
          localShopId,
          mapped.serverShopId,
          "user",
          (n) => {
            sent = n;
          },
        );
        await finish(
          true,
          pushed.done
            ? pushed.sent === 0
              ? "没有新数据"
              : `已回传 ${pushed.sent} 条`
            : `已回传 ${pushed.sent} 条，还有数据，请再点一次`,
        );
        return pushed;
      } catch (error) {
        const message = error instanceof TeamServerError ? error.message : "回传失败，请重试";
        await finish(false, message);
        throw error instanceof TeamServerError ? error : new TeamServerError(message);
      } finally {
        const next = new Set(uploading);
        next.delete(localShopId);
        uploading = next;
      }
    },

    /** 用老板给的配对码把这台电脑登记为采集节点。 */
    async pairNode(code: unknown): Promise<TeamServerStatus> {
      if (typeof code !== "string" || code.trim() === "") throw new TeamServerError("请填配对码");
      if (!options.box.available()) {
        throw new TeamServerError("这台电脑的系统加密不可用，不能保存节点身份");
      }
      const config = await load();
      const result = await request(
        config,
        "POST",
        "/api/node/enroll",
        { code: code.trim(), ...(options.appVersion ? { version: options.appVersion } : {}) },
        "none",
      );
      if (result.status !== 201 || typeof result.body.nodeToken !== "string") {
        throw new TeamServerError(serverMessage(result.body, "配对失败，请向老板要新的配对码"));
      }
      config.node = {
        id: String(result.body.nodeId),
        name: typeof result.body.nodeName === "string" ? result.body.nodeName : "采集节点",
        tokenSealed: options.box.encrypt(result.body.nodeToken),
        enabled: true,
      };
      leases.clear();
      await save(config);
      return status();
    },

    /** 暂停 / 恢复节点：暂停时交还所有租约（备用节点接手）。 */
    async setNodeEnabled(enabled: unknown): Promise<TeamServerStatus> {
      if (typeof enabled !== "boolean") throw new TeamServerError("参数不对");
      const config = await load();
      if (!config.node) throw new TeamServerError("这台电脑还没登记为采集节点");
      if (!enabled) await releaseAll(config);
      config.node.enabled = enabled;
      await save(config);
      return status();
    },

    /** 取消节点身份（交还租约，删掉本机保存的节点令牌）。服务器上的节点记录由老板在后台停用。 */
    async unpairNode(): Promise<TeamServerStatus> {
      const config = await load();
      await releaseAll(config);
      config.node = null;
      await save(config);
      return status();
    },

    /**
     * 节点心跳一次：续租、拿新租约，然后把持有租约的店的新数据传上去。返回下次心跳前要等多久。
     * 没登记、暂停、没连服务器时什么都不做。
     */
    async nodeTick(): Promise<{ nextInMs: number; held: number; sent: number; errors: string[] }> {
      const config = await load();
      if (!config.node?.enabled || !config.serverUrl) {
        leases.clear();
        return { nextInMs: heartbeatIntervalMs, held: 0, sent: 0, errors: [] };
      }
      const sentAt = monotonic();
      const result = await request(
        config,
        "POST",
        "/api/node/heartbeat",
        options.appVersion ? { version: options.appVersion } : {},
        "node",
      );
      if (result.status !== 200 || !Array.isArray(result.body.leases)) {
        // 心跳失败：不续租，已有租约按本机时钟到点自动作废
        return { nextInMs: heartbeatIntervalMs, held: leases.size, sent: 0, errors: ["心跳失败"] };
      }
      if (
        typeof result.body.heartbeatIntervalMs === "number" &&
        result.body.heartbeatIntervalMs >= 5_000
      ) {
        heartbeatIntervalMs = result.body.heartbeatIntervalMs;
      }
      const granted = new Map<string, HeldLease>();
      for (const item of result.body.leases as Array<Record<string, unknown>>) {
        if (typeof item.shopId !== "string" || typeof item.epoch !== "number") continue;
        const stopAfterMs = typeof item.stopAfterMs === "number" ? item.stopAfterMs : 0;
        // 从发出心跳的时刻算起，宁可早停不可晚停
        granted.set(item.shopId, { epoch: item.epoch, deadline: sentAt + stopAfterMs });
      }
      leases.clear();
      for (const [shopId, lease] of granted) leases.set(shopId, lease);

      let sent = 0;
      const errors: string[] = [];
      for (const [localShopId, mapped] of Object.entries(config.shopMap)) {
        if (!currentLease(mapped.serverShopId) || uploading.has(localShopId)) continue;
        if (!options.records().getShop(localShopId)) continue;
        uploading = new Set(uploading).add(localShopId);
        try {
          const pushed = await pushNewRecords(
            config,
            localShopId,
            mapped.serverShopId,
            "node",
            () => {},
          );
          sent += pushed.sent;
          if (pushed.sent > 0) {
            config.lastUpload[localShopId] = {
              at: options.now().toISOString(),
              sent: pushed.sent,
              ok: true,
              message: `节点自动回传 ${pushed.sent} 条`,
            };
            await save(config);
          }
        } catch (error) {
          errors.push(error instanceof TeamServerError ? error.message : "回传失败");
        } finally {
          const next = new Set(uploading);
          next.delete(localShopId);
          uploading = next;
        }
      }
      return { nextInMs: heartbeatIntervalMs, held: leases.size, sent, errors };
    },

    /**
     * 采集前检查（返回中文原因表示不能采）：
     * - 没连团队服务器的本机用户：不限制；
     * - 团队授权过了宽限期：不采（本机数据照常能看）；
     * - 节点模式下，对应了服务器店铺的店：只有持有租约时才采，避免两台电脑同时采同一个店。
     */
    async collectBlockReason(localShopId: string): Promise<string | null> {
      const config = await load();
      if (!config.serverUrl) return null;
      if (licenseView(config).state === "expired") {
        return "团队授权已过期，暂停采集；本机数据照常能看。请联系老板续费";
      }
      const mapped = config.shopMap[localShopId];
      if (config.node?.enabled && mapped && !currentLease(mapped.serverShopId)) {
        return "这个店现在由别的节点负责采集（这台电脑没有拿到租约）";
      }
      return null;
    },

    /** 退出程序时交还租约，让备用节点尽快接手。 */
    async stopNode(): Promise<void> {
      const config = await load();
      await releaseAll(config);
    },
  };
}

export type TeamServerClient = ReturnType<typeof createTeamServerClient>;
