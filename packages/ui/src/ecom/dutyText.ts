// EcomPilot：「值守台」（M5-1 数字员工）界面文字。任务名、说明、执行结果来自主进程，是中文。
// M5-2：小模型通道状态、评价页地址。
// M5-3：说明改成「只读任务 + 先问我的动手任务」。
import type { EmployeeRunStatus, EmployeesView, TaskTier } from "@ecom/core";

type ModelName = EmployeesView["classifier"];
const ZH_MODEL: Record<NonNullable<ModelName>, string> = {
  ark: "豆包",
  bailian: "千问",
  glm: "智谱 GLM",
  custom: "自定义模型",
  claude: "本机 Claude（会员订阅）",
};
const EN_MODEL: Record<NonNullable<ModelName>, string> = {
  ark: "Doubao",
  bailian: "Qwen",
  glm: "Zhipu GLM",
  custom: "your custom model",
  claude: "the local Claude (subscription)",
};

const ZH = {
  tab: "值守台",
  title: "数字员工值守台",
  hint: "员工按定时自动干活，结果都记在下面。采集、日报、告警、竞品巡检、评价分类、对账、体检、简报都是只读的；回复差评、上新草稿这类要动店铺的事先放进「审批收件箱」，你批准了才做。不碰支付宝，从不点发布。",
  publishUrlLabel: "发布商品页地址",
  publishUrlHint:
    "上新草稿时打开这个地址。真发布页要先选类目：在店铺窗口选好类目后，把地址栏的地址贴到这里。",
  publishUrlSaved: "发布页地址已保存",
  toneLabel: "店铺语气（写差评回复用）",
  tonePlaceholder: "比如：称呼买家为「亲」；不承诺退款金额；问题请联系在线客服",
  toneSaved: "店铺语气已保存",
  editUrlLabel: "商品编辑页地址",
  editUrlHint:
    "改价、传图时打开这个地址，{itemId} 会换成商品编号。打开不对时，在店铺窗口打开任一商品的编辑页，把地址里的编号换成 {itemId} 贴到这里。",
  editUrlSaved: "编辑页地址已保存",
  onDuty: (n: number) => `${n} 个任务在岗`,
  pausedState: "已全部暂停：到点不会自动运行（手动「立即执行」仍可用）",
  pauseAll: "全部暂停",
  resume: "恢复值守",
  thinker: (name: ModelName) =>
    name
      ? `诊断、简报的文字由${ZH_MODEL[name]}来写。`
      : "还没有可用的模型：诊断、简报只发规则汇总。",
  classifier: (name: ModelName) =>
    name ? `评价、退款原因由${ZH_MODEL[name]}分类。` : "评价、退款原因只按关键词规则分类。",
  openModels: "去模型中心设置",
  reviewUrlLabel: "评价管理页地址",
  reviewUrlHint:
    "拉评价时在后台打开这个地址。读不到评价时，在店铺窗口打开你店里的评价管理页，把地址栏的地址贴到这里。",
  reviewUrlSave: "保存地址",
  reviewUrlSaved: "评价页地址已保存",
  doneToday: "今天完成",
  needsHuman: "要你处理",
  running: "进行中",
  failedToday: "今天失败",
  humanTitle: "要你处理",
  goShops: "去「店铺」页登录",
  onDutySwitch: "上岗",
  trialSwitch: "试用期",
  trialHint: "试用期只在这里看结果，不推送到群；看着没问题再关掉试用期（转正）。",
  runNow: "立即执行",
  queued: "已开始，稍等片刻看结果",
  never: "还没运行过",
  runsTitle: "执行记录",
  runsEmpty: "还没有执行记录。打开任务的「上岗」开关，或点「立即执行」试一次。",
  steps: "步骤",
  detail: "内容",
  trialTag: "试用",
  manualTag: "手动",
  unavailable: "这个版本没有接入数字员工。",
  tier: { auto: "自动做", ask: "先问我", remind: "只提醒" } as Record<TaskTier, string>,
  status: {
    running: "进行中",
    ok: "完成",
    failed: "失败",
    needs_human: "要你处理",
    skipped: "跳过",
  } as Record<EmployeeRunStatus, string>,
};

export type DutyText = typeof ZH;

const EN: DutyText = {
  ...ZH,
  tab: "On duty",
  title: "Digital employees on duty",
  hint: "Employees work on schedules and every run is logged below. Collecting, reports, alerts, competitor checks, review tagging, reconciliation, product checks and briefings are read-only; replying to reviews and listing drafts wait in the approval inbox until you approve. Never touches Alipay, never publishes.",
  publishUrlLabel: "Publish page",
  publishUrlHint:
    "Opened for listing drafts. Choose the category in the shop window first, then paste the address here.",
  publishUrlSaved: "Publish page saved",
  toneLabel: "Shop tone (for review replies)",
  tonePlaceholder: "e.g. no refund amounts; ask the buyer to contact support",
  toneSaved: "Shop tone saved",
  editUrlLabel: "Item edit page",
  editUrlHint: "Opened for price changes and uploads; {itemId} is replaced by the item ID.",
  editUrlSaved: "Edit page saved",
  thinker: (name: ModelName) =>
    name
      ? `Diagnoses and briefings are written by ${EN_MODEL[name]}.`
      : "No model available yet: diagnoses and briefings contain rule-based summaries only.",
  classifier: (name: ModelName) =>
    name
      ? `Reviews and refund reasons are tagged by ${EN_MODEL[name]}.`
      : "Reviews and refund reasons use keyword rules only.",
  openModels: "Open Models",
  reviewUrlLabel: "Review management page",
  reviewUrlHint:
    "Opened in the background to read reviews. If nothing is read, open your shop's review page in the shop window and paste its address here.",
  reviewUrlSave: "Save",
  reviewUrlSaved: "Review page saved",
  onDuty: (n: number) => `${n} task(s) on duty`,
  pausedState: "Paused: nothing runs on schedule (Run now still works)",
  pauseAll: "Pause all",
  resume: "Resume",
  doneToday: "Done today",
  needsHuman: "Needs you",
  running: "Running",
  failedToday: "Failed today",
  humanTitle: "Needs you",
  goShops: "Sign in on the Shops tab",
  onDutySwitch: "On duty",
  trialSwitch: "Trial",
  trialHint:
    "In trial, results stay here and are not pushed to groups. Turn trial off when you are happy.",
  runNow: "Run now",
  queued: "Started; results show up shortly",
  never: "Never run",
  runsTitle: "Run log",
  runsEmpty: "No runs yet. Put a task on duty or click Run now.",
  steps: "Steps",
  detail: "Content",
  trialTag: "trial",
  manualTag: "manual",
  unavailable: "Digital employees are not available in this build.",
  tier: { auto: "Automatic", ask: "Ask me first", remind: "Remind only" },
  status: {
    running: "Running",
    ok: "Done",
    failed: "Failed",
    needs_human: "Needs you",
    skipped: "Skipped",
  },
};

export function dutyText(locale: string): DutyText {
  return locale.toLowerCase().startsWith("zh") ? ZH : EN;
}
