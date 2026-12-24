// EcomPilot：左侧栏「数字员工」「店铺」「模型中心」（1.0-F）三个入口共用一个主视图，这里记着现在显示哪一块（M5-5）。
import type { EmployeeId } from "@ecom/core";
import { useSyncExternalStore } from "react";

export type EcomSection = "employees" | "shops" | "models";
/** 「店铺」页里的标签。 */
export type EcomShopsTab = "shops" | "visual" | "reports" | "competitors" | "team" | "agents";

let current: EcomSection = "employees";
let currentTab: EcomShopsTab = "shops";
let currentEmployee: EmployeeId = "manager";
const listeners = new Set<() => void>();

export function setEcomSection(section: EcomSection): void {
  if (current === section) return;
  current = section;
  for (const listener of listeners) listener();
}

export function setEcomShopsTab(tab: EcomShopsTab): void {
  if (currentTab === tab) return;
  currentTab = tab;
  for (const listener of listeners) listener();
}

/** 「数字员工」页里选中哪位员工。 */
export function setEcomEmployee(id: EmployeeId): void {
  if (currentEmployee === id) return;
  currentEmployee = id;
  for (const listener of listeners) listener();
}

export function useEcomEmployee(): EmployeeId {
  return useSyncExternalStore(
    subscribe,
    () => currentEmployee,
    () => currentEmployee,
  );
}

// 左侧栏在时由它登记「打开电商主页面」；Web 和手机远控没有左侧栏入口，就没有登记。
let opener: (() => void) | null = null;

export function registerEcomOpener(open: () => void): () => void {
  opener = open;
  return () => {
    if (opener === open) opener = null;
  };
}

/** 打开电商页面的某一块；打不开（没有左侧栏入口）返回 false。 */
export function openEcomPage(section: EcomSection, tab?: EcomShopsTab): boolean {
  if (!opener) return false;
  setEcomSection(section);
  if (tab) setEcomShopsTab(tab);
  opener();
  return true;
}

/** 打开「模型中心」；打不开返回 false，由调用方改走原来的设置页。 */
export function openEcomModelCenter(): boolean {
  return openEcomPage("models");
}

export function getEcomSection(): EcomSection {
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useEcomSection(): EcomSection {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => current,
  );
}

export function useEcomShopsTab(): EcomShopsTab {
  return useSyncExternalStore(
    subscribe,
    () => currentTab,
    () => currentTab,
  );
}
