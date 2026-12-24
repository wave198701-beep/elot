// EcomPilot：首页电商工作台的数据形状（数据由 branding/ecom-workbench.json 生成）。
import type { DraftSuggestedPromptItem } from "@/v4/draftSuggestedPromptItems.js";

type LocalizedText = DraftSuggestedPromptItem["label"];

export type EcomWorkbenchIcon = "receipt" | "image" | "trending" | "headset";

export interface EcomWorkbenchItem extends DraftSuggestedPromptItem {
  hint: LocalizedText;
}

export interface EcomWorkbenchGroup {
  id: string;
  icon: EcomWorkbenchIcon | string;
  title: LocalizedText;
  items: readonly EcomWorkbenchItem[];
}

export interface EcomWorkbench {
  title: LocalizedText;
  subtitle: LocalizedText;
  groups: readonly EcomWorkbenchGroup[];
}
