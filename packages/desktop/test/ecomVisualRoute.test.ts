// EcomPilot M4-14：出图走本机直连还是团队服务器（服务器连不上自动改直连、没登录提示），团队服务器错误的中文说明原样显示。
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createBailianClient,
  createVisualRoute,
  relayErrorOf,
  VisualError,
  visualRoutePath,
} from "../src/main/ecom-visual/index.js";

const dirs: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "ecom-visual-route-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const SESSION = { serverUrl: "https://team.example.test", token: "login-token-123" };

describe("出图方式", () => {
  it("默认本机直连；选团队服务器后用登录令牌和转发地址", async () => {
    const dir = tempDir();
    let pings = 0;
    let now = 0;
    const route = createVisualRoute({
      dataDir: () => dir,
      session: async () => SESSION,
      ping: async () => {
        pings += 1;
        return true;
      },
      nowMs: () => now,
    });
    expect(route.channel()).toBe("direct");
    expect(await route.resolve("bailian")).toEqual({ kind: "direct" });
    route.setChannel("team");
    expect(JSON.parse(readFileSync(visualRoutePath(dir), "utf8"))).toEqual({ channel: "team" });
    expect(await route.resolve("ark")).toEqual({
      kind: "team",
      key: "login-token-123",
      baseUrl: "https://team.example.test/api/visual/relay/ark",
    });
    await route.resolve("bailian");
    expect(pings).toBe(1); // 15 秒内不重复问
    now = 20_000;
    await route.resolve("bailian");
    expect(pings).toBe(2);
    expect(() => route.setChannel("cloud")).toThrow(VisualError);
  });

  it("服务器连不上改用本机直连；没登录直接报错，不偷偷用本机 Key", async () => {
    const dir = tempDir();
    let session: typeof SESSION | null = SESSION;
    const route = createVisualRoute({
      dataDir: () => dir,
      session: async () => session,
      ping: async () => {
        throw new Error("offline");
      },
    });
    route.setChannel("team");
    expect(await route.resolve("bailian")).toEqual({ kind: "fallback" });
    session = null;
    await expect(route.resolve("bailian")).rejects.toThrow("还没登录团队服务器");
  });
});

describe("团队服务器的错误", () => {
  it("认出服务器自己的错误格式，中文说明原样给用户", () => {
    const error = relayErrorOf({
      ok: false,
      error: { code: "insufficient_points", message: "团队点数不够：这次要 4 点，现在还剩 1 点。" },
    });
    expect(error?.code).toBe("quota");
    expect(error?.message).toContain("团队点数不够");
    expect(relayErrorOf({ ok: false, error: { code: "unauthorized", message: "x" } })?.code).toBe(
      "bad_key",
    );
    expect(relayErrorOf({ code: "InvalidApiKey", message: "bad" })).toBeNull();
  });

  it("百炼客户端经团队服务器被拒时显示服务器的说明", async () => {
    const client = createBailianClient({
      fetch: async () =>
        new Response(
          JSON.stringify({
            ok: false,
            error: { code: "conflict", message: "团队服务器上还没填阿里百炼的 Key" },
          }),
          { status: 409, headers: { "content-type": "application/json" } },
        ),
    });
    const failed = await client
      .generate({
        key: "login-token-123",
        baseUrl: "https://team.example.test/api/visual/relay/bailian",
        model: "wan2.7-image",
        prompt: "白底主图",
        image: "data:image/png;base64,iVBORw0KGgo=",
        n: 1,
        size: "1024*1024",
      })
      .catch((error: unknown) => error);
    expect(failed).toBeInstanceOf(VisualError);
    expect((failed as VisualError).code).toBe("no_key");
    expect((failed as VisualError).message).toContain("团队服务器上还没填");
  });
});
