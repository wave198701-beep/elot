import { describe, expect, it } from "vitest";
import { ECOM_BRAND } from "../src/main/ecom/brand.generated.js";
import { applyEcomServiceSwitches } from "../src/main/ecom/serviceSwitches.js";
import { createBigModelProviderRuntimeConfig } from "../../services/src/oauth/providers/bigmodelProviderConfig.js";
import {
  createZaiCnProviderRuntimeConfig,
  createZaiProviderRuntimeConfig,
} from "../../services/src/oauth/providers/zaiProviderConfig.js";

describe("EcomPilot 运行时服务开关", () => {
  it("品牌配置默认关闭 ZCode 服务", () => {
    expect(ECOM_BRAND.zcodeServicesEnabled).toBe(false);
  });

  it("关闭时：智谱三个登录 provider 都被禁用，模型遥测关闭，OTLP 地址被删除", () => {
    const env: NodeJS.ProcessEnv = {
      ZAI_OAUTH_ENABLED: "true",
      OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.example.com",
      otel_exporter_otlp_headers: "a=b",
      OTEL_SERVICE_NAME: "keep",
      PATH: "x",
    };
    const removed = applyEcomServiceSwitches(env, false);
    expect(removed.sort()).toEqual(["OTEL_EXPORTER_OTLP_ENDPOINT", "otel_exporter_otlp_headers"]);
    expect(env.ZCODE_MODEL_TELEMETRY_ENABLED).toBe("false");
    expect(env.PATH).toBe("x");
    expect(createZaiProviderRuntimeConfig(env).enabled).toBe(false);
    expect(createZaiCnProviderRuntimeConfig(env).enabled).toBe(false);
    expect(createBigModelProviderRuntimeConfig(env).enabled).toBe(false);
  });

  it("关闭时：预装工具下载地址指向品牌停用地址，不再访问 cdn-zcode.z.ai", () => {
    const env: NodeJS.ProcessEnv = {};
    applyEcomServiceSwitches(env, false, `${ECOM_BRAND.zcodeServicesOrigin}/`);
    expect(env.ZCODE_PREINSTALLED_TOOLS_CDN_BASE_URL).toBe(
      `${ECOM_BRAND.zcodeServicesOrigin}/zcode/preinstalled-tools`,
    );
    expect(env.ZCODE_PREINSTALLED_TOOLS_CDN_BASE_URL).not.toMatch(/z\.ai|bigmodel\.cn/);
  });

  it("开启时不改 env（保留 ZCode 原有行为）", () => {
    const env: NodeJS.ProcessEnv = { OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.example.com" };
    expect(applyEcomServiceSwitches(env, true, ECOM_BRAND.zcodeServicesOrigin)).toEqual([]);
    expect(env).toEqual({ OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.example.com" });
    expect(createZaiProviderRuntimeConfig({}).enabled).toBe(true);
  });
});
