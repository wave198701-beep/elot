// Modified by EcomPilot: 关闭"官方 Coding Plan 模型网关转发"。
// 上游在这里把请求智谱两个官方 Anthropic 兼容端点的请求（连同认证头）改发到 ZCode 网关
// （见 ../official-coding-plan-gateway.ts 与 NOTICE.md）。EcomPilot 不使用 ZCode 网关，
// 所有请求一律按用户配置的原始地址发出。原实现文件保留不动，方便以后合并上游。
import type { ProviderEndpointRoutingPort } from "@zcode/contracts";
import type { ProviderEndpointRoutingFactoryOptions } from "../provider-endpoint-routing-options.js";

export function createProviderEndpointRoutingPort(
  _options: ProviderEndpointRoutingFactoryOptions,
): ProviderEndpointRoutingPort {
  return {
    async resolve(requestUrl) {
      return { routed: false, url: requestUrl };
    },
  };
}
