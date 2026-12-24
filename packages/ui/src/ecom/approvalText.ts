// EcomPilot：值守台「审批收件箱」（M5-3）界面文字。审批单的标题、背景、结果来自主进程，是中文。
const ZH = {
  title: "审批收件箱",
  hint: "数字员工要在店铺后台动手的事都先放在这里等你批。批准后 15 分钟内去店铺窗口做：填好内容、读回核对、截图。「执行已批准的操作」在试用期时只填好不点，窗口留着给你看；转正后才会自己点最后那一下（提交回复 / 保存草稿，从不点发布）。",
  empty: "没有要你批的事。",
  pendingCount: (n: number) => `${n} 件等你批`,
  approve: "批准",
  reject: "拒绝",
  approved: "已批准，马上去店铺窗口做",
  rejected: "已拒绝",
  replyLabel: "回复内容（可以改）",
  pickTitle: "选一个标题",
  newPrice: "改成（元）",
  uploadImage: "要传的图",
  finalStep: (label: string) => `最后一步：${label}`,
  context: "背景",
  result: "结果",
  shots: (n: number) => `看截图（${n} 张）`,
  hideShots: "收起截图",
  retry: "重新批准",
  revert: (price: string) => `改回原价 ${price} 元`,
  reverted: "已出一张改回原价的单子，在上面等你批",
  approveAll: "全部批准",
  approvedAll: (n: number) => `已批准 ${n} 件，马上排队去做`,
  history: "处理过的",
  save: "保存",
};

export type ApprovalText = typeof ZH;

const EN: ApprovalText = {
  title: "Approval inbox",
  hint: "Anything the employees would change in your shop backend waits here for you. Approved items run within 15 minutes: fill in, read back, screenshot. While “Run approved actions” is on trial it only fills and leaves the window open for you; after trial it clicks the final button itself (submit reply / save draft, never publish).",
  empty: "Nothing waiting for you.",
  pendingCount: (n: number) => `${n} waiting`,
  approve: "Approve",
  reject: "Reject",
  approved: "Approved, running in the shop window",
  rejected: "Rejected",
  replyLabel: "Reply (editable)",
  pickTitle: "Pick a title",
  newPrice: "New price (¥)",
  uploadImage: "Image to upload",
  finalStep: (label: string) => `Final step: ${label}`,
  context: "Context",
  result: "Result",
  shots: (n: number) => `Show screenshots (${n})`,
  hideShots: "Hide screenshots",
  retry: "Approve again",
  revert: (price: string) => `Revert to ¥${price}`,
  reverted: "Revert request created; approve it above",
  approveAll: "Approve all",
  approvedAll: (n: number) => `Approved ${n}; queued`,
  history: "Handled",
  save: "Save",
};

export function approvalText(locale: string): ApprovalText {
  return locale.toLowerCase().startsWith("zh") ? ZH : EN;
}
