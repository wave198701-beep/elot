// 3D 办公室引擎对外的类型。引擎本身是普通 JavaScript（只管画，不碰业务数据），界面层只通过这里用它。
export type OfficeStyle = "loft" | "tower" | "neon" | "cloud" | "moon";
export type OfficeStatus = "running" | "waiting" | "human" | "failed" | "idle" | "request" | "off";

export interface OfficeLook {
  style: OfficeStyle;
  name: string;
  slogan: string;
}

export interface OfficeBoard {
  title: string;
  note: string;
  counts: Array<{ label: string; value: number; color: string }>;
  people: Array<{ name: string; text: string; color: string }>;
}

export interface OfficeAnchor {
  id: string;
  x: number;
  y: number;
  depth: number;
  inView: boolean;
}

export interface OfficeOptions {
  look: OfficeLook;
  dark: boolean;
  /** 系统设了「减少动态效果」：人物和景色都不动，只响应镜头。 */
  frozen: boolean;
  labels: { desk: string; booth: string; poster: { a: string; b: string } };
  quality?: "mid" | "low";
  onFrame?(anchors: OfficeAnchor[]): void;
  onLost?(): void;
}

export interface OfficeState {
  people: Array<{ id: string; status: OfficeStatus; waiting: number; finished: boolean }>;
  /** 全部暂停：谁也不走动，灯光调暗。 */
  paused: boolean;
  board: OfficeBoard;
}

export interface OfficeStats {
  level: "mid" | "low";
  triangles: number;
  calls: number;
  geometries: number;
  textures: number;
  cpuMs: number;
}

export interface Office {
  setState(state: OfficeState): void;
  setLook(look: OfficeLook): void;
  setDark(dark: boolean): void;
  select(id: string | null): void;
  lookAt(id: string): void;
  home(): void;
  outside(): void;
  tour(onEnd: () => void): void;
  stopTour(): void;
  setZoom(on: boolean): void;
  pick(x: number, y: number): { kind: "employee"; id: string } | { kind: "approvals" } | null;
  resize(width: number, height: number): void;
  start(): void;
  stop(): void;
  step(seconds: number): void;
  stats(): OfficeStats;
  dispose(): void;
}

export const OFFICE_STYLES: readonly OfficeStyle[];
export function hasWebgl2(): boolean;
export function createOffice(canvas: HTMLCanvasElement, options: OfficeOptions): Office;
