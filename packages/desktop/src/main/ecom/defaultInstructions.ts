// EcomPilot M0-6：AI 默认身份。
// 不改 Agent 的核心提示词：写入 ZCode 已有的"个性化"指令文件 `<主目录>/.zcode/AGENTS.md`，
// Agent 每次会话都会读取它（apps/zcode-cli/packages/adapters/src/context/index.ts）。
// 只在文件不存在时写入，用户在设置 → 个性化里改过或清空后不会被覆盖。
// 例外：文件和以前版本的默认指令一字不差（用户没改过）时换成新的默认指令，比如 2026-12-19 改名后 AI 要用新名字介绍自己。
// 主目录已换成 EcomPilot 的数据目录（homeIsolationBootstrap），不会写到官方 ZCode 的 ~/.zcode。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ECOM_DEFAULT_INSTRUCTIONS } from "./defaultInstructions.generated.js";
import { LEGACY_DEFAULT_INSTRUCTIONS } from "./legacyDefaultInstructions.js";

export type EcomDefaultInstructionsResult = "written" | "updated" | "exists" | "skipped";

const normalize = (text: string) => text.replace(/\r\n/g, "\n").trim();

export function seedEcomDefaultInstructions(
  homeDir: string | undefined,
  content: string = ECOM_DEFAULT_INSTRUCTIONS,
  legacy: readonly string[] = LEGACY_DEFAULT_INSTRUCTIONS,
): EcomDefaultInstructionsResult {
  if (!homeDir?.trim() || !content.trim()) return "skipped";
  const dir = join(homeDir, ".zcode");
  const file = join(dir, "AGENTS.md");
  try {
    mkdirSync(dir, { recursive: true });
    // wx：文件已存在时失败，保证不覆盖用户自己的指令。
    writeFileSync(file, content, { encoding: "utf8", flag: "wx" });
    return "written";
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") return "skipped";
  }
  try {
    const current = normalize(readFileSync(file, "utf8"));
    if (current !== normalize(content) && legacy.some((old) => normalize(old) === current)) {
      writeFileSync(file, content, "utf8");
      return "updated";
    }
  } catch {
    return "exists";
  }
  return "exists";
}
