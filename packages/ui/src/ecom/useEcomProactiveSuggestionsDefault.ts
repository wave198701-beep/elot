// EcomPilot M0-6：首页推荐问题默认打开。
// ZCode 的"主动任务推荐"设置没有默认值，平时由首次引导写入；EcomPilot 跳过了引导（M0-4），
// 所以首次读到设置且该项从未设置过时写入 true。用户之后在设置或推荐区关掉，会记成 false，不再改写。
import { useEffect, useRef } from "react";
import { useSettings } from "@/hooks/useSettingService.js";
import { ECOM_SUGGESTED_PROMPTS } from "./suggestedPrompts.generated.js";

export function shouldSeedEcomProactiveSuggestions(
  current: boolean | undefined,
  promptCount: number = ECOM_SUGGESTED_PROMPTS.length,
): boolean {
  return promptCount > 0 && current === undefined;
}

export function useEcomProactiveSuggestionsDefault(): void {
  const { settings, update } = useSettings();
  const seededRef = useRef(false);
  const loaded = settings !== null;
  const current = settings?.proactiveSuggestionsEnabled;
  useEffect(() => {
    if (!loaded || seededRef.current) return;
    if (!shouldSeedEcomProactiveSuggestions(current)) return;
    seededRef.current = true;
    void update({ proactiveSuggestionsEnabled: true }).catch(() => {
      seededRef.current = false;
    });
  }, [current, loaded, update]);
}
