// Modified by EcomPilot: 隐藏程序员界面时不显示远程连接入口。
import { DEVELOPER_SURFACES_UI_ENABLED } from "@/ecom/index.js";
import type { ZCodeEnv } from "@zcode/shared";

export function shouldShowRemoteConnectionEntry(params: {
  env: ZCodeEnv;
  isIntranet: boolean;
}): boolean {
  void params;
  return DEVELOPER_SURFACES_UI_ENABLED;
}

export function useRemoteConnectionEntryVisibility(): boolean {
  // SSH 入口之前复用了 internal-only gate，生产态外网环境会被一并隐藏。
  // 但 SSH 是否可用取决于目标机器、网络链路和凭据，不应该依赖“当前客户端是否在内网”。
  // 远程连接是通用 SSH 能力，不应被已退役产品的内网策略门禁。
  // EcomPilot：隐藏程序员界面时不显示 SSH/WSL/Docker 远程入口。
  return DEVELOPER_SURFACES_UI_ENABLED;
}
