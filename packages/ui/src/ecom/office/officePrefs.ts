// EcomPilot：办公室页的两个显示偏好，只存在本机界面里：卡片还是办公室、哪种外观。
import type { OfficeStyle } from "./engine/index.js";

export type DutyView = "cards" | "office";

const VIEW_KEY = "ecom-duty-view";
const STYLE_KEY = "ecom-office-style";
const STYLES: readonly string[] = ["loft", "tower", "neon", "cloud", "moon"];

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function save(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 存不了就只在这次有效。
  }
}

export const readDutyView = (): DutyView => (read(VIEW_KEY) === "cards" ? "cards" : "office");
export const saveDutyView = (view: DutyView): void => save(VIEW_KEY, view);

export function readOfficeStyle(): OfficeStyle {
  const value = read(STYLE_KEY);
  return value && STYLES.includes(value) ? (value as OfficeStyle) : "loft";
}
export const saveOfficeStyle = (style: OfficeStyle): void => save(STYLE_KEY, style);
