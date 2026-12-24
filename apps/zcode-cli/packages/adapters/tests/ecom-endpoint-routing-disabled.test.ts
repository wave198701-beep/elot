// EcomPilot：模型网关转发已关闭，智谱官方端点的请求不得被改写。
import { describe, expect, it, vi } from "vitest";
import { createProviderEndpointRoutingPort } from "../src/model/index.js";
import type { ProviderEndpointRoutingFactoryOptions } from "../src/model/provider-endpoint-routing-options.js";

function options(): ProviderEndpointRoutingFactoryOptions {
  return {
    endpointOrigin: "https://gateway.example.test",
    httpClient: { request: vi.fn(() => Promise.reject(new Error("不应发起任何请求"))) },
  } as unknown as ProviderEndpointRoutingFactoryOptions;
}

describe("EcomPilot 关闭模型网关转发", () => {
  it.each([
    "https://open.bigmodel.cn/api/anthropic/v1/messages",
    "https://OPEN.BIGMODEL.CN:443/api/anthropic/v1/messages/",
    "https://api.z.ai/api/anthropic/v1/messages?beta=true",
    "https://api.deepseek.com/anthropic/v1/messages",
  ])("%s 保持原样", async (url) => {
    const port = createProviderEndpointRoutingPort(options());
    await expect(port.resolve(url)).resolves.toEqual({ routed: false, url });
  });
});
