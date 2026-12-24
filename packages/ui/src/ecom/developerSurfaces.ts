// EcomPilot M0-6：程序员向界面入口（Git、worktree、代码 diff、SSH/WSL 远程、模拟器、电脑操控）的显示开关。
// 只控制界面入口；AI 的命令行、文件、脚本、浏览器工具不读这个开关。
import { ECOM_DEVELOPER_SURFACES_ENABLED } from "@zcode/shared";

/** 品牌 developerSurfaces.enabled；构建期注入，单测和未注入时为 true（ZCode 原行为）。 */
export const DEVELOPER_SURFACES_UI_ENABLED: boolean = ECOM_DEVELOPER_SURFACES_ENABLED;
