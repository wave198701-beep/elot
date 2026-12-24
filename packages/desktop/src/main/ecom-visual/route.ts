// M4-14：出图出视频走「本机直连」还是「经团队服务器」。
// - 选了团队服务器：请求发到 <服务器>/api/visual/relay/<服务商>，Key 位置放团队登录令牌，服务器换上它那里的 Key 并扣团队点数；
// - 服务器连不上（先问一下 /api/health）：这次改用本机直连，本机没填这家的 Key 就提示出不了；
// - 没登录团队服务器：直接提示先登录或改回本机直连，不偷偷改用本机的 Key。
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { VISUAL_CHANNELS, type VisualChannel, type VisualProvider } from "@ecom/core";
import { VisualError } from "./errors.js";

export interface TeamSession {
  serverUrl: string;
  token: string;
}

export type VisualRouteDecision =
  | { kind: "direct" }
  /** 服务器连不上，这次改用本机直连。 */
  | { kind: "fallback" }
  | { kind: "team"; key: string; baseUrl: string };

const PING_CACHE_MS = 15_000;

export function visualRoutePath(dataDir: string): string {
  return join(dataDir, "ecom", "visual-route.json");
}

export function createVisualRoute(options: {
  dataDir: () => string;
  session: () => Promise<TeamSession | null>;
  /** 团队服务器还在不在（GET /api/health，短超时）。 */
  ping: (serverUrl: string) => Promise<boolean>;
  nowMs?: () => number;
}) {
  const nowMs = options.nowMs ?? (() => Date.now());
  let pinged: { url: string; at: number; ok: boolean } | null = null;

  function channel(): VisualChannel {
    try {
      const parsed: unknown = JSON.parse(readFileSync(visualRoutePath(options.dataDir()), "utf8"));
      const value = (parsed as { channel?: unknown } | null)?.channel;
      return VISUAL_CHANNELS.includes(value as VisualChannel) ? (value as VisualChannel) : "direct";
    } catch {
      return "direct";
    }
  }

  async function reachable(serverUrl: string): Promise<boolean> {
    const now = nowMs();
    if (pinged && pinged.url === serverUrl && now - pinged.at < PING_CACHE_MS) return pinged.ok;
    let ok = false;
    try {
      ok = await options.ping(serverUrl);
    } catch {
      ok = false;
    }
    pinged = { url: serverUrl, at: now, ok };
    return ok;
  }

  return {
    channel,
    setChannel(input: unknown): VisualChannel {
      if (!VISUAL_CHANNELS.includes(input as VisualChannel)) {
        throw new VisualError("invalid_input", "出图方式只能选本机直连或团队服务器");
      }
      const file = visualRoutePath(options.dataDir());
      mkdirSync(dirname(file), { recursive: true });
      const temp = `${file}.tmp`;
      writeFileSync(temp, `${JSON.stringify({ channel: input })}\n`, "utf8");
      renameSync(temp, file);
      pinged = null;
      return input as VisualChannel;
    },
    /** 服务器还在不在（给界面显示用，同样有 15 秒缓存）。 */
    reachable,
    async resolve(provider: VisualProvider): Promise<VisualRouteDecision> {
      if (channel() !== "team") return { kind: "direct" };
      const session = await options.session();
      if (!session) {
        throw new VisualError(
          "bad_key",
          "出图设置选了「经团队服务器」，但还没登录团队服务器：请先在「团队服务器」里登录，或改回本机直连",
        );
      }
      if (!(await reachable(session.serverUrl))) return { kind: "fallback" };
      return {
        kind: "team",
        key: session.token,
        baseUrl: `${session.serverUrl}/api/visual/relay/${provider}`,
      };
    },
  };
}

export type VisualRoute = ReturnType<typeof createVisualRoute>;
