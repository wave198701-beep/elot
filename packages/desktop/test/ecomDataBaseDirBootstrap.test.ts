import { describe, expect, it } from "vitest";
import { resolveEcomDataBaseDir } from "../src/main/ecom/dataBaseDirPath.js";

describe("EcomPilot 数据目录", () => {
  it("Windows 默认落在 %APPDATA%\\EcomPilot", () => {
    expect(
      resolveEcomDataBaseDir({ APPDATA: "C:\\Users\\u\\AppData\\Roaming" }, "win32", "C:\\Users\\u"),
    ).toMatch(/AppData[\\/]Roaming[\\/]EcomPilot$/);
  });

  it("已设置 ZCODE_DATA_BASE_DIR 时不覆盖", () => {
    expect(resolveEcomDataBaseDir({ ZCODE_DATA_BASE_DIR: "/tmp/x" }, "win32", "C:\\Users\\u")).toBeNull();
  });

  it("macOS 和 Linux 也与官方 ~/.zcode 分开", () => {
    expect(resolveEcomDataBaseDir({}, "darwin", "/Users/u")).toMatch(/Application Support[\\/]EcomPilot$/);
    expect(resolveEcomDataBaseDir({}, "linux", "/home/u")).toMatch(/\.config[\\/]EcomPilot$/);
  });
});
