// EcomPilot M4-11：哪些电商工具 AI 用之前要用户确认（主对话的免确认清单、MCP 的只读标记都按这里）。
/** 会写数据或去打开网页的工具：AI 用之前要用户确认（其余都是只读的）。 */
export const ECOM_TOOLS_NEEDING_CONFIRM: readonly string[] = [
  "ecom_collect",
  "ecom_competitor_watch",
];

export function isEcomReadOnlyTool(name: string): boolean {
  return !ECOM_TOOLS_NEEDING_CONFIRM.includes(name);
}
