// M4-14/M4-15：出图出视频走本机直连还是团队服务器；团队的出图账户（服务器上的 Key 末 4 位、单价、点数余额、流水）。
// 团队服务器上的 Key 由老板、管理员在这里填，经 https 交给服务器加密保存，本机不存。
import {
  ECOM_SHOPS_CHANNELS,
  type PointEntryView,
  type ShopsBridgeResult,
  type TeamVisualAccount,
  VISUAL_PROVIDERS,
  type VisualProvider,
  type VisualProviderView,
  type VisualRouteView,
} from "@ecom/core";
import type { IpcMain } from "electron";
import { createVisualRoute, VisualError, type VisualSettings } from "../ecom-visual/index.js";
import { type TeamServerClient, TeamServerError } from "./teamServer.js";

export function createTeamVisual(options: {
  team: TeamServerClient;
  settings: VisualSettings;
  dataDir: () => string;
  /** 团队服务器还在不在：GET /api/health，短超时。 */
  ping: (serverUrl: string) => Promise<boolean>;
}) {
  const { team } = options;
  const route = createVisualRoute({
    dataDir: options.dataDir,
    session: () => team.session(),
    ping: options.ping,
  });

  function parseProvider(value: unknown): VisualProvider {
    if (!VISUAL_PROVIDERS.includes(value as VisualProvider)) {
      throw new TeamServerError("不支持的模型服务");
    }
    return value as VisualProvider;
  }

  async function account(): Promise<{ account: TeamVisualAccount | null; error: string | null }> {
    try {
      const body = await team.call("GET", "/api/visual/account");
      return { account: (body.account as TeamVisualAccount) ?? null, error: null };
    } catch (error) {
      return {
        account: null,
        error: error instanceof TeamServerError ? error.message : "读取团队出图账户失败",
      };
    }
  }

  async function view(): Promise<VisualRouteView> {
    const status = await team.status();
    const loaded = status.loggedIn ? await account() : { account: null, error: null };
    return {
      channel: route.channel(),
      team: {
        serverUrl: status.serverUrl,
        loggedIn: status.loggedIn,
        teamName: status.teamName,
        ...loaded,
      },
    };
  }

  /** 出图卡片用的服务列表：ready 按现在的出图方式算。 */
  async function providers(): Promise<VisualProviderView[]> {
    const local = options.settings.view();
    if (route.channel() !== "team") return local;
    const session = await team.session();
    if (!session) return local.map((p) => ({ ...p, ready: false }));
    // 服务器连不上：这次会改用本机直连，按本机有没有 Key 算。
    if (!(await route.reachable(session.serverUrl))) return local;
    const { account: current } = await account();
    return local.map((p) => ({
      ...p,
      ready: Boolean(current?.providers.find((item) => item.provider === p.provider)?.hasKey),
    }));
  }

  async function mutate(method: string, path: string, body?: unknown): Promise<VisualRouteView> {
    await team.call(method, path, body);
    return view();
  }

  return {
    route,
    view,
    providers,
    setChannel: async (channel: unknown) => {
      try {
        route.setChannel(channel);
      } catch (error) {
        if (error instanceof VisualError) throw new TeamServerError(error.message);
        throw error;
      }
      return view();
    },
    setKey: (provider: unknown, key: unknown) =>
      mutate("PUT", `/api/visual/keys/${parseProvider(provider)}`, {
        key: typeof key === "string" ? key : "",
      }),
    clearKey: (provider: unknown) =>
      mutate("DELETE", `/api/visual/keys/${parseProvider(provider)}`),
    setPrice: (provider: unknown, patch: unknown) =>
      mutate(
        "PUT",
        `/api/visual/prices/${parseProvider(provider)}`,
        patch && typeof patch === "object" ? patch : {},
      ),
    topup: (points: unknown, note: unknown) =>
      mutate("POST", "/api/visual/points/topup", {
        points,
        note: typeof note === "string" ? note : "",
      }),
    async ledger(): Promise<PointEntryView[]> {
      const body = await team.call("GET", "/api/visual/points/ledger?limit=100");
      return Array.isArray(body.entries) ? (body.entries as PointEntryView[]) : [];
    },
  };
}

export type TeamVisual = ReturnType<typeof createTeamVisual>;

export function registerTeamVisualIpc(options: {
  ipcMain: IpcMain;
  teamVisual: TeamVisual;
  logger: { warn(message: string): void };
}): void {
  const { ipcMain, teamVisual } = options;
  const guard = async <T>(work: () => Promise<T>): Promise<ShopsBridgeResult<T>> => {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      if (error instanceof TeamServerError || error instanceof VisualError) {
        return { ok: false, message: error.message };
      }
      // 不把错误对象写进日志：里面可能带服务器地址、令牌或 Key。
      options.logger.warn("[ecom-team-visual] failed");
      return { ok: false, message: "团队出图设置操作失败，请重试" };
    }
  };
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualRoute, () => guard(() => teamVisual.view()));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.visualSetChannel, (_event, channel: unknown) =>
    guard(() => teamVisual.setChannel(channel)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamVisualSetKey, (_event, provider: unknown, key: unknown) =>
    guard(() => teamVisual.setKey(provider, key)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamVisualClearKey, (_event, provider: unknown) =>
    guard(() => teamVisual.clearKey(provider)),
  );
  ipcMain.handle(
    ECOM_SHOPS_CHANNELS.teamVisualSetPrice,
    (_event, provider: unknown, patch: unknown) =>
      guard(() => teamVisual.setPrice(provider, patch)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamVisualTopup, (_event, points: unknown, note: unknown) =>
    guard(() => teamVisual.topup(points, note)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.teamVisualLedger, () => guard(() => teamVisual.ledger()));
}
