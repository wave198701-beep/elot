// EcomPilot M0-5：智谱 Coding Plan 套餐、额度、购买界面关闭后的行为。
// 只引用纯函数和服务工厂，不引用会改写环境变量的 bootstrap 文件。
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  shouldCodingPlanQuotaBlockSubmit,
  shouldShowCodingPlanQuotaBanner,
} from "../../ui/src/ecom/codingPlanVisibility.js";
import { ECOM_DISABLED_SERVICE_ENV, applyEcomServiceSwitches } from "../src/main/ecom/serviceSwitches.js";
import { createClientConfigService } from "../../services/src/client-config/clientConfigService.js";
import {
  createBuildTimeConfigDefines,
  resolveBuildTimeConfig,
} from "../../../scripts/build-time-config.mjs";

describe("EcomPilot：关闭套餐时额度不拦截对话", () => {
  it("套餐界面关闭：额度横幅不显示", () => {
    expect(shouldShowCodingPlanQuotaBanner(true, false)).toBe(false);
    expect(shouldShowCodingPlanQuotaBanner(false, false)).toBe(false);
  });

  it("套餐界面关闭：额度状态不阻止发送消息", () => {
    expect(shouldCodingPlanQuotaBlockSubmit(true, false)).toBe(false);
    expect(shouldCodingPlanQuotaBlockSubmit(false, false)).toBe(false);
  });

  it("套餐界面开启：保持 ZCode 原行为", () => {
    expect(shouldShowCodingPlanQuotaBanner(true, true)).toBe(true);
    expect(shouldShowCodingPlanQuotaBanner(false, true)).toBe(false);
    expect(shouldCodingPlanQuotaBlockSubmit(true, true)).toBe(true);
  });
});

describe("EcomPilot：套餐开关从品牌配置传到界面层", () => {
  it("品牌默认关闭 ZCode 服务时，渲染进程拿到 __ZCODE_SERVICES_ENABLED__ = false", async () => {
    const defines = createBuildTimeConfigDefines(
      await resolveBuildTimeConfig({ ZCODE_AUTO_UPDATE: "1" }),
    );
    expect(defines.__ZCODE_SERVICES_ENABLED__).toBe("false");
  });
});

describe("EcomPilot：关闭套餐时宿主不发相关请求", () => {
  afterEach(() => {
    delete process.env.ZCODE_CLIENT_CONFIG_ENABLED;
  });

  it("运行时开关包含套餐与公开客户端配置", () => {
    const env: NodeJS.ProcessEnv = {};
    applyEcomServiceSwitches(env, false);
    expect(env.ZCODE_CODING_PLAN_ENABLED).toBe("false");
    expect(env.ZCODE_CLIENT_CONFIG_ENABLED).toBe("false");
    expect(ECOM_DISABLED_SERVICE_ENV.ZCODE_CODING_PLAN_ENABLED).toBe("false");
  });

  it("公开客户端配置：关闭时直接失败，不调用网络", async () => {
    process.env.ZCODE_CLIENT_CONFIG_ENABLED = "false";
    const request = vi.fn();
    const service = createClientConfigService({
      apiClient: { request } as never,
      resolveRequestContext: () => ({
        endpointOrigin: "https://zcode-services-disabled.invalid",
        appVersion: "0.0.0",
        platform: "win32",
      }) as never,
    });
    await expect(service.getSnapshot()).rejects.toThrow("zcode_client_config_disabled");
    expect(request).not.toHaveBeenCalled();
  });
});
