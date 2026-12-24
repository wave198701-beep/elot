import { describe, expect, it } from "vitest";
import { ECOM_REAL_HOME_ENV_KEY, isolateEcomHomeEnv, restoreEcomRealHomeEnv } from "@zcode/shared";
import {
  resolveEcomApplicationName,
  resolveEcomUserDataName,
} from "../src/main/ecom/applicationName.js";
import { buildExecutionEnv } from "../../../apps/zcode-cli/packages/adapters/src/exec/execution-command.js";
import { resolveTerminalEnv } from "../../services/src/terminal/terminalService.js";

const SANDBOX = "C:\\Users\\u\\AppData\\Roaming\\EcomPilot";

function isolatedWindowsEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { USERPROFILE: "C:\\Users\\u", Path: "C:\\bin" };
  expect(isolateEcomHomeEnv(env, SANDBOX, "win32")).toBe(true);
  return env;
}

describe("EcomPilot 主目录隔离", () => {
  it("Windows：USERPROFILE 和 HOME 都指向 EcomPilot 目录，并记下原值", () => {
    const env = isolatedWindowsEnv();
    expect(env.USERPROFILE).toBe(SANDBOX);
    expect(env.HOME).toBe(SANDBOX);
    expect(JSON.parse(env[ECOM_REAL_HOME_ENV_KEY]!)).toEqual({
      HOME: null,
      USERPROFILE: "C:\\Users\\u",
    });
  });

  it("已经隔离过（子进程继承）时不再覆盖记录", () => {
    const env = isolatedWindowsEnv();
    expect(isolateEcomHomeEnv(env, "D:\\other", "win32")).toBe(false);
    expect(env.USERPROFILE).toBe(SANDBOX);
  });

  it("还原：原来没有的 HOME 被删掉，USERPROFILE 回到真实值，记录变量不再往下传", () => {
    const source = isolatedWindowsEnv();
    const target = { ...source };
    restoreEcomRealHomeEnv(target, source, "win32");
    expect(target.USERPROFILE).toBe("C:\\Users\\u");
    expect(target.HOME).toBeUndefined();
    expect(target[ECOM_REAL_HOME_ENV_KEY]).toBeUndefined();
  });

  it("非 EcomPilot 环境（没有记录）时还原什么都不做", () => {
    const target: NodeJS.ProcessEnv = { HOME: "/home/u" };
    restoreEcomRealHomeEnv(target, { HOME: "/home/u" }, "linux");
    expect(target).toEqual({ HOME: "/home/u" });
  });

  it("macOS/Linux：只换 HOME", () => {
    const env: NodeJS.ProcessEnv = { HOME: "/Users/u" };
    isolateEcomHomeEnv(env, "/Users/u/Library/Application Support/EcomPilot", "darwin");
    expect(env.HOME).toBe("/Users/u/Library/Application Support/EcomPilot");
    expect(env.USERPROFILE).toBeUndefined();
  });

  it("Agent 执行的命令（Bash 工具）拿到真实主目录", () => {
    const processEnv = isolatedWindowsEnv();
    const env = buildExecutionEnv(undefined, { platform: "win32", processEnv });
    expect(env.USERPROFILE).toBe("C:\\Users\\u");
    expect(env.HOME).toBeUndefined();
    expect(env[ECOM_REAL_HOME_ENV_KEY]).toBeUndefined();
  });

  it("终端拿到真实主目录", () => {
    const env = resolveTerminalEnv({ ...isolatedWindowsEnv() });
    expect(env.USERPROFILE).toBe("C:\\Users\\u");
    expect(env[ECOM_REAL_HOME_ENV_KEY]).toBeUndefined();
  });
});

describe("EcomPilot 应用名（userData 目录、单实例锁）", () => {
  it("应用名用显示名，与官方 ZCode 不同", () => {
    expect(resolveEcomApplicationName(true, "stable")).toBe("波动数字电商");
    expect(resolveEcomApplicationName(true, "preview")).toBe("波动数字电商 Preview");
    expect(resolveEcomApplicationName(false, "stable")).toBe("波动数字电商 Dev");
  });

  it("改名后 userData 目录仍是改名前的 EcomPilot，店铺登录和数据不丢", () => {
    expect(resolveEcomUserDataName(true, "stable")).toBe("EcomPilot");
    expect(resolveEcomUserDataName(true, "preview")).toBe("EcomPilot Preview");
    expect(resolveEcomUserDataName(false, "stable")).toBe("EcomPilot Dev");
  });
});
