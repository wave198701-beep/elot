// EcomPilot：「Claude / Codex」标签里「用 API Key 接入 Claude」的界面文字（M4-11）。
const ZH = {
  title: "API Key 接入 Claude",
  hint: "不用会员订阅也能对话：填 Anthropic 官方或兼容 Claude 接口的服务商（百炼、DeepSeek、Kimi 等）的 API Key。对话仍由本机的 Claude Code 程序来跑，只是改用这把 Key 计费。Key 用系统加密保存在本机，界面只显示末 4 位。",
  provider: "服务商",
  model: "模型",
  modelHint: "可以选建议的，也可以手填服务商控制台里的模型名",
  baseUrl: "接口地址",
  baseUrlPlaceholder: "https://…（服务商给的 Claude 接口地址，不带 /v1）",
  baseUrlFixed: (url: string) => `接口地址：${url}`,
  save: "保存设置",
  savedDone: "已保存，「用 API Key 对话」会用这一家",
  keyPlaceholder: (label: string) => `粘贴 ${label} 的 API Key`,
  keySave: "加密保存 Key",
  keySavedDone: "Key 已加密保存",
  keyClear: "清除 Key",
  keyClearedDone: "Key 已清除",
  keySaved: (hint: string) => `已保存 Key（末 4 位 ${hint}）`,
  keyNone: "还没有 Key",
  getKey: "去拿 Key",
  noEncryption: "这台电脑不支持系统加密，不能保存 API Key",
  inUse: "对话时用这一家",
  needClaude: "需要本机装有 Claude Code（不用登录）",
  loading: "正在读取 API Key 设置…",
};

const EN: typeof ZH = {
  title: "Claude with an API key",
  hint: "Chat without a subscription: use an API key from Anthropic or a Claude-compatible provider (Bailian, DeepSeek, Kimi…). The chat still runs in the local Claude Code program, billed to this key. The key is stored encrypted on this computer; only its last 4 characters are shown.",
  provider: "Provider",
  model: "Model",
  modelHint: "Pick a suggestion or type the model name from the provider console",
  baseUrl: "API address",
  baseUrlPlaceholder: "https://… (the provider's Claude-compatible address, without /v1)",
  baseUrlFixed: (url: string) => `API address: ${url}`,
  save: "Save",
  savedDone: "Saved. “Chat with API key” will use this provider",
  keyPlaceholder: (label: string) => `Paste your ${label} API key`,
  keySave: "Save key (encrypted)",
  keySavedDone: "Key saved (encrypted)",
  keyClear: "Remove key",
  keyClearedDone: "Key removed",
  keySaved: (hint: string) => `Key saved (ends with ${hint})`,
  keyNone: "No key yet",
  getKey: "Get a key",
  noEncryption: "This computer can't encrypt secrets, so API keys can't be saved",
  inUse: "Used for chat",
  needClaude: "Needs Claude Code installed on this computer (no sign-in needed)",
  loading: "Loading API key settings…",
};

export type ClaudeApiText = typeof ZH;

export function claudeApiText(locale: string): ClaudeApiText {
  return locale.toLowerCase().startsWith("zh") ? ZH : EN;
}
