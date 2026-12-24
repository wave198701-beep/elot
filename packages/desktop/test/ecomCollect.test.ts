// EcomPilot M1-5：适配器加载（清单校验、防路径逃逸、脚本大小上限）。
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createCollectorReader,
  loadAdapterManifests,
  MAX_COLLECTOR_BYTES,
} from "../src/main/ecom-collect/index.js";

const roots: string[] = [];
function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), "ecom-adapters-"));
  roots.push(root);
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function manifest(id: string) {
  return {
    schemaVersion: 1,
    id,
    version: "1.0.0",
    name: "示例",
    platform: "taobao",
    pages: [
      {
        type: "home",
        label: "首页",
        match: { hosts: ["*.taobao.com"] },
        resources: [
          { id: "list", label: "列表", collector: "collectors/list.js", schema: "DemoList" },
        ],
      },
    ],
  };
}

function writeAdapter(
  root: string,
  dir: string,
  content: unknown,
  collectors: Record<string, string> = {},
) {
  mkdirSync(join(root, dir, "collectors"), { recursive: true });
  writeFileSync(
    join(root, dir, "manifest.json"),
    typeof content === "string" ? content : JSON.stringify(content),
  );
  for (const [name, source] of Object.entries(collectors)) {
    writeFileSync(join(root, dir, "collectors", name), source);
  }
}

describe("loadAdapterManifests", () => {
  it("根目录不存在 → 空；合格清单加载，坏清单各自给出原因且不影响别的", async () => {
    expect(await loadAdapterManifests(join(tmpdir(), "ecom-not-exist-xyz"))).toEqual({
      manifests: [],
      errors: [],
    });
    const root = makeRoot();
    writeAdapter(root, "demo-ok", manifest("demo-ok"));
    writeAdapter(root, "demo-bad-json", "{ not json");
    writeAdapter(root, "demo-wrong-id", manifest("demo-other"));
    writeAdapter(root, "demo-invalid", { ...manifest("demo-invalid"), version: "1.0" });
    mkdirSync(join(root, "demo-empty"));
    mkdirSync(join(root, "Bad_Name"));
    writeFileSync(join(root, "README.txt"), "不是目录");
    const loaded = await loadAdapterManifests(root);
    expect(loaded.manifests.map((m) => m.id)).toEqual(["demo-ok"]);
    expect(loaded.errors).toEqual([
      { dir: "Bad_Name", message: "目录名不是合法的适配器 ID" },
      { dir: "demo-bad-json", message: "manifest.json 不是合法的 JSON" },
      { dir: "demo-empty", message: "缺少 manifest.json" },
      { dir: "demo-invalid", message: "manifest.json 不合格：版本号格式应为 1.2.3" },
      { dir: "demo-wrong-id", message: "清单里的 ID（demo-other）和目录名不一致" },
    ]);
  });
});

describe("createCollectorReader", () => {
  it("读 collectors/ 下的脚本", async () => {
    const root = makeRoot();
    writeAdapter(root, "demo", manifest("demo"), { "list.js": "return { items: [] };" });
    const read = createCollectorReader(root);
    expect(await read("demo", "collectors/list.js")).toEqual({
      ok: true,
      source: "return { items: [] };",
    });
  });

  it("路径逃逸、非法 ID、不存在的脚本一律拒绝", async () => {
    const root = makeRoot();
    writeAdapter(root, "demo", manifest("demo"));
    writeFileSync(join(root, "secret.js"), "秘密");
    const read = createCollectorReader(root);
    for (const path of [
      "../secret.js",
      "collectors/../../secret.js",
      "/etc/passwd",
      "collectors/list.ts",
    ]) {
      expect(await read("demo", path), path).toMatchObject({
        ok: false,
        reason: "adapter_not_found",
      });
    }
    expect(await read("../demo", "collectors/list.js")).toMatchObject({ ok: false });
    expect(await read("demo", "collectors/missing.js")).toEqual({
      ok: false,
      reason: "adapter_not_found",
      message: "采集脚本不存在",
    });
  });

  it("collectors 目录是指向外面的链接 → 拒绝", async () => {
    const root = makeRoot();
    const outside = makeRoot();
    writeFileSync(join(outside, "list.js"), "外面的脚本");
    mkdirSync(join(root, "demo"));
    writeFileSync(join(root, "demo", "manifest.json"), JSON.stringify(manifest("demo")));
    // Windows 上目录联接不需要管理员权限。
    symlinkSync(outside, join(root, "demo", "collectors"), "junction");
    expect(await createCollectorReader(root)("demo", "collectors/list.js")).toEqual({
      ok: false,
      reason: "adapter_not_found",
      message: "采集脚本不在适配器目录内，已拒绝",
    });
  });

  it("脚本超过 256 KB → collector_too_large", async () => {
    const root = makeRoot();
    writeAdapter(root, "demo", manifest("demo"), { "big.js": "x".repeat(MAX_COLLECTOR_BYTES + 1) });
    expect(await createCollectorReader(root)("demo", "collectors/big.js")).toMatchObject({
      ok: false,
      reason: "collector_too_large",
    });
  });
});
