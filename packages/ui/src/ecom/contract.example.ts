/**
 * ecom-ui 标准调用示例：没有登录方式时不提供登录入口。
 */
import { useAccountLoginAvailability } from "./index.js";

export function useExampleLoginEntry(openLogin: () => void): (() => void) | undefined {
  const available = useAccountLoginAvailability();
  // 只有明确为 false 时才隐藏；还没读到（null）时保持 ZCode 原有行为，避免入口闪烁。
  return available === false ? undefined : openLogin;
}
