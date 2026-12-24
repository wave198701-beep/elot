// EcomPilot M0-6：电商化界面与关闭多余服务；BDZD 品牌与电商工作台。
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { seedEcomDefaultInstructions } from "../src/main/ecom/defaultInstructions.js";
import { ECOM_DEFAULT_INSTRUCTIONS } from "../src/main/ecom/defaultInstructions.generated.js";
import { applyEcomServiceSwitches } from "../src/main/ecom/serviceSwitches.js";
import { ECOM_BRAND } from "../src/main/ecom/brand.generated.js";
import { ECOM_SUGGESTED_PROMPTS } from "../../ui/src/ecom/suggestedPrompts.generated.js";
import { ECOM_WORKBENCH } from "../../ui/src/ecom/workbench.generated.js";
import { ECOM_BRAND_MARK } from "../../ui/src/ecom/brandMark.generated.js";
import { isZCodeOfficialMarketplaceFetchDisabled } from "../../../apps/zcode-cli/packages/adapters/src/plugins/marketplace.js";
import { createClientScenesService } from "../../services/src/client-scenes/clientScenesService.js";
import {
  createBuildTimeConfigDefines,
  resolveBuildTimeConfig,
} from "../../../scripts/build-time-config.mjs";
import { buildWindowsOpenFolderRegistryOperations } from "../src/main/desktopWindowsOpenFolderContextMenu.js";
import { officialPluginText } from "../../ui/src/ecom/officialPluginText.js";
import { resolveEcomExcludedPluginPackages } from "../scripts/ecom-excluded-plugins.mjs";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  delete process.env.ZCODE_CLIENT_SCENES_ENABLED;
});
function tempHome(): string {
  const dir = mkdtempSync(join(tmpdir(), "ecom-home-"));
  dirs.push(dir);
  return dir;
}

describe("EcomPilot：AI 默认身份写入个性化指令", () => {
  it("首次启动写入品牌默认指令", () => {
    const home = tempHome();
    expect(seedEcomDefaultInstructions(home)).toBe("written");
    const text = readFileSync(join(home, ".zcode", "AGENTS.md"), "utf8");
    expect(text).toBe(ECOM_DEFAULT_INSTRUCTIONS);
    expect(text).toContain("电商运营助理");
    expect(text).toContain("未获取");
  });

  it("用户已有指令时不覆盖", () => {
    const home = tempHome();
    mkdirSync(join(home, ".zcode"));
    writeFileSync(join(home, ".zcode", "AGENTS.md"), "我的指令");
    expect(seedEcomDefaultInstructions(home)).toBe("exists");
    expect(readFileSync(join(home, ".zcode", "AGENTS.md"), "utf8")).toBe("我的指令");
  });

  it("没有主目录时不写", () => {
    expect(seedEcomDefaultInstructions(undefined)).toBe("skipped");
  });

  it("默认指令说明软件名，不自称 ZCode", () => {
    expect(ECOM_DEFAULT_INSTRUCTIONS).toContain("波动数字电商");
    expect(ECOM_DEFAULT_INSTRUCTIONS).toContain("不要自称 ZCode");
  });

  it("文件还是以前的默认指令（没改过）时换成新的；改过的不动", () => {
    const home = tempHome();
    mkdirSync(join(home, ".zcode"));
    const file = join(home, ".zcode", "AGENTS.md");
    writeFileSync(file, "旧默认\r\n");
    expect(seedEcomDefaultInstructions(home, "新默认", ["旧默认\n"])).toBe("updated");
    expect(readFileSync(file, "utf8")).toBe("新默认");
    writeFileSync(file, "旧默认\n我自己加的一行");
    expect(seedEcomDefaultInstructions(home, "新默认", ["旧默认\n"])).toBe("exists");
    expect(readFileSync(file, "utf8")).toBe("旧默认\n我自己加的一行");
  });
});

describe("EcomPilot：推荐问题与程序员界面开关", () => {
  it("推荐问题来自品牌清单，且不引用远程图标", () => {
    expect(ECOM_SUGGESTED_PROMPTS.length).toBeGreaterThanOrEqual(6);
    for (const item of ECOM_SUGGESTED_PROMPTS) {
      expect(item.label.cn).toBeTruthy();
      expect(item.prompt.cn).toBeTruthy();
      expect(item.iconUrl).toBeUndefined();
    }
  });

  it("品牌默认隐藏程序员界面，渲染进程拿到 false", async () => {
    expect(ECOM_BRAND.developerSurfacesEnabled).toBe(false);
    const defines = createBuildTimeConfigDefines(await resolveBuildTimeConfig({}));
    expect(defines.__ECOM_DEVELOPER_SURFACES_ENABLED__).toBe("false");
  });
});

describe("EcomPilot：关闭官方插件市场和推荐场景", () => {
  it("运行时开关包含推荐场景与官方市场", () => {
    const env: NodeJS.ProcessEnv = {};
    applyEcomServiceSwitches(env, false);
    expect(env.ZCODE_CLIENT_SCENES_ENABLED).toBe("false");
    expect(env.ZCODE_OFFICIAL_PLUGIN_MARKETPLACE_ENABLED).toBe("false");
  });

  it("官方市场关闭时拒绝刷新官方市场和 cdn-zcode.z.ai 来源，其他来源不受影响", () => {
    const off = { ZCODE_OFFICIAL_PLUGIN_MARKETPLACE_ENABLED: "false" };
    const cdn = {
      source: {
        source: "url" as const,
        url: "https://cdn-zcode.z.ai/zcode/official-plugin/marketplace.json",
      },
    };
    const other = {
      source: { source: "url" as const, url: "https://example.com/marketplace.json" },
    };
    expect(isZCodeOfficialMarketplaceFetchDisabled(cdn, off)).toBe(true);
    expect(
      isZCodeOfficialMarketplaceFetchDisabled(
        { ...other, trustedId: "zcode-plugins-official" },
        off,
      ),
    ).toBe(true);
    expect(isZCodeOfficialMarketplaceFetchDisabled(other, off)).toBe(false);
    expect(isZCodeOfficialMarketplaceFetchDisabled(cdn, {})).toBe(false);
  });

  it("推荐场景关闭时不调用网络", async () => {
    process.env.ZCODE_CLIENT_SCENES_ENABLED = "false";
    let called = false;
    const service = createClientScenesService({
      apiClient: {
        request: () => {
          called = true;
          throw new Error("unexpected");
        },
      } as never,
    });
    await expect(service.list()).rejects.toThrow("zcode_client_scenes_disabled");
    expect(called).toBe(false);
  });
});

describe("EcomPilot：和官方 ZCode 同机共存", () => {
  it("文件夹右键菜单用自己的注册表键，不覆盖官方 ZCode 的", () => {
    const keys = buildWindowsOpenFolderRegistryOperations({
      executablePath: "C:\\ELOT\\ELOT.exe",
      locale: "zh-CN",
    }).map((operation) => operation.args[1]);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(key).toContain("\\shell\\EcomPilot.OpenFolder");
  });
});

describe("EcomPilot：自带插件说明里的品牌字样", () => {
  it("ZCode 换成软件名，和中文相邻时不留空格，英文保留空格", () => {
    expect(officialPluginText("操作 ZCode 内置浏览器，检查网页并验证交互。")).toBe(
      "操作波动数字电商内置浏览器，检查网页并验证交互。",
    );
    expect(officialPluginText("Create ZCode plugins")).toBe("Create 波动数字电商 plugins");
  });
  it("没有 ZCode 的文字和空值原样返回", () => {
    expect(officialPluginText("查找插图")).toBe("查找插图");
    expect(officialPluginText(undefined)).toBeUndefined();
  });
});

describe("EcomPilot：安装包不带的官方插件", () => {
  it("品牌配置下排除模拟器、电脑操控、ZCode 自用插件和 ZCode Sites", () => {
    expect([...resolveEcomExcludedPluginPackages(ECOM_BRAND)].sort()).toEqual([
      "@zcode/android-emulator-plugin",
      "@zcode/ios-simulator-plugin",
      "@zcode/restore-legacy-sessions-plugin",
      "@zcode/zcode-cua-plugin",
      "@zcode/zcode-guide-plugin",
      "@zcode/zcode-site-plugin",
    ]);
  });

  it("两个开关都打开时一个都不排除", () => {
    expect(
      resolveEcomExcludedPluginPackages({
        developerSurfacesEnabled: true,
        zcodeServicesEnabled: true,
      }).size,
    ).toBe(0);
  });
});

describe("EcomPilot：BDZD 品牌与电商工作台", () => {
  const repoRoot = join(__dirname, "..", "..", "..");

  it("工作台：4 组任务，每项都有中英文标题、说明和提示词，id 不重复", () => {
    expect(ECOM_WORKBENCH.groups.length).toBe(4);
    const ids = ECOM_WORKBENCH.groups.flatMap((g) => g.items.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of ECOM_WORKBENCH.groups.flatMap((g) => g.items)) {
      for (const field of [item.label, item.hint, item.prompt]) {
        expect(field.cn?.trim()).toBeTruthy();
        expect(field.en?.trim()).toBeTruthy();
      }
    }
  });

  it("工作台生成文件与 branding/ecom-workbench.json 一致", () => {
    const source = JSON.parse(
      readFileSync(join(repoRoot, "branding", "ecom-workbench.json"), "utf8"),
    );
    expect(ECOM_WORKBENCH.groups.map((g) => g.items.map((i) => i.prompt.cn))).toEqual(
      source.groups.map((g: { items: { prompt: { cn: string } }[] }) =>
        g.items.map((i) => i.prompt.cn),
      ),
    );
  });

  it("标志沿用 BDZD 波形标形状，但波线是橙色，与 BDZD 本体的绿色区分", () => {
    expect(ECOM_BRAND_MARK.baseName).toBe("BDZD");
    expect(ECOM_BRAND_MARK.wavePath).toBe("M11 38 C17 38 19 21 25 21 S33 43 39 43 S45 29 50 29");
    expect(ECOM_BRAND_MARK.wave.toUpperCase()).toBe("#FF8A3D");
    expect(ECOM_BRAND_MARK.wave.toUpperCase()).not.toBe("#2FD4A7");
  });

  it("内置电商技能：每个目录都有 SKILL.md，name 与目录名一致", () => {
    const skillsDir = join(repoRoot, "apps", "zcode-cli", "packages", "bundled-skills", "skills");
    const ecomSkills = readdirSync(skillsDir).filter((d) => d.startsWith("ecom-"));
    expect(ecomSkills.length).toBeGreaterThanOrEqual(5);
    for (const dir of ecomSkills) {
      const text = readFileSync(join(skillsDir, dir, "SKILL.md"), "utf8").replace(/\r\n/g, "\n");
      expect(text.startsWith("---\n")).toBe(true);
      expect(text).toMatch(new RegExp(`^name: ${dir}$`, "m"));
      expect(text).toMatch(/^description: ".+"$/m);
    }
  });
});
