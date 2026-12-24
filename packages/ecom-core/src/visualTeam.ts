// M4-14/M4-15：出图出视频走「本机直连」还是「团队服务器」，以及团队点数账户（界面和主进程共用的类型）。
import type { VisualProvider } from "./visual.js";

/** direct：本机直连模型服务（用本机填的 Key）；team：经团队服务器转发（用服务器上的 Key，扣团队点数）。 */
export const VISUAL_CHANNELS = ["direct", "team"] as const;
export type VisualChannel = (typeof VISUAL_CHANNELS)[number];

export interface TeamVisualProvider {
  provider: VisualProvider;
  label: string;
  hasKey: boolean;
  /** 只有末 4 位。 */
  keyHint: string | null;
  /** 每张扣几点；0 表示不扣。 */
  pointsPerImage: number;
  /** 视频每秒扣几点；0 表示不扣。 */
  pointsPerSecond: number;
}

export interface TeamVisualAccount {
  balance: number;
  providers: TeamVisualProvider[];
  /** 能填 Key、改单价（老板、管理员）。 */
  canManage: boolean;
  /** 能加点数（老板）。 */
  canTopup: boolean;
}

export interface PointEntryView {
  id: number;
  at: string;
  username: string;
  kind: "topup" | "charge" | "refund";
  /** 加点为正，扣点为负。 */
  points: number;
  balanceAfter: number;
  provider: VisualProvider | null;
  jobKind: "image" | "video" | null;
  units: number | null;
  ref: string | null;
  note: string;
}

export interface VisualRouteView {
  channel: VisualChannel;
  team: {
    serverUrl: string | null;
    loggedIn: boolean;
    teamName: string | null;
    /** 没登录或读取失败为 null。 */
    account: TeamVisualAccount | null;
    /** 读取团队出图账户失败的原因。 */
    error: string | null;
  };
}

/** 服务器连不上时自动改用本机直连（本机填了这家的 Key 才行）。 */
export const TEAM_FALLBACK_NOTE = "团队服务器连不上，这次改用本机直连";
