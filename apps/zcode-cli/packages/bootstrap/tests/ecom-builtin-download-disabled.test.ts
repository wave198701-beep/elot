// EcomPilot：ZCode 服务关闭时，内置模型目录不再联网下载。
import { describe, expect, it, vi } from "vitest";
import { downloadZCodeBuiltinRelease, isDisabledZCodeServicesOrigin } from "@zcode/provider-node";

describe("EcomPilot 关闭内置模型目录下载", () => {
  it("识别 .invalid 端点", () => {
    expect(isDisabledZCodeServicesOrigin("https://zcode-services-disabled.invalid")).toBe(true);
    expect(isDisabledZCodeServicesOrigin("https://zcode.z.ai")).toBe(false);
    expect(isDisabledZCodeServicesOrigin("不是地址")).toBe(false);
  });

  it(".invalid 端点不发任何请求，返回 missing", async () => {
    const request = vi.fn(() => Promise.reject(new Error("不应联网")));
    const result = await downloadZCodeBuiltinRelease({
      endpointOrigin: "https://zcode-services-disabled.invalid",
      appVersion: "4.2.0",
      platform: "win32",
      request,
    } as unknown as Parameters<typeof downloadZCodeBuiltinRelease>[0]);
    expect(result.kind).toBe("missing");
    expect(request).not.toHaveBeenCalled();
  });
});
