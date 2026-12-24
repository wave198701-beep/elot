// M5-1 数字员工：岗位、自动任务、触发规则、执行记录（纯逻辑，不读写文件、不开定时器）。
// 参照淘宝生意管家「AI 店长 + N 个 AI 员工」：每个岗位是一组自动任务，任务按定时或上一个任务完成自己启动。
// 第 1 步只上岗只读的任务（采集、日报、告警、竞品巡检、简报），不改店铺里的任何东西。
// 第 4 步（M5-4）加价格与活动专员（改价单、活动日历、底价巡检）和美工设计（传图到商品）；只能动「可动商品清单」里的商品。
// 第 3 步（M5-3）第一次动手：差评回复草稿、商品体检、上新标题，都先进审批收件箱，批准后由「执行已批准的操作」去店铺窗口做。
// 第 2 步（M5-2）加评价与客服专员（拉评价、小模型分类、差评预警、问题汇总）和订单与财务专员（对账、退款原因）。
import type { EmployeeModelName } from "./modelCenter.js";
import { PRODUCT_DISPLAY_NAME } from "./brand.generated.js";
import { shiftDate } from "./anomaly.js";
import { beijingDay } from "./metrics.js";
import { beijingTime, scheduleTimeRe } from "./schedule.js";
import {
  type AllowedItem,
  DEFAULT_ITEM_EDIT_URL,
  isAllowedEditUrlTemplate,
  normalizeAllowedItems,
  normalizePromos,
  type Promo,
} from "./priceGuard.js";
import type { ApprovalView } from "./shopActions.js";

export type EmployeeId =
  | "manager"
  | "analyst"
  | "competitor"
  | "service"
  | "finance"
  | "ops"
  | "price"
  | "design";

/** 档位：自动 = 直接做完；先问 = 做到最后一步等人批；提醒 = 只发清单。 */
export type TaskTier = "auto" | "ask" | "remind";

/** 干活方式（方案里的 A～H）。 */
export type WorkKind =
  | "schedule"
  | "event"
  | "rule"
  | "small_model"
  | "llm"
  | "visual"
  | "shop"
  | "push";

export const WORK_KIND_LABELS: Record<WorkKind, string> = {
  schedule: "定时",
  event: "事件",
  rule: "规则计算",
  small_model: "小模型",
  llm: "大模型",
  visual: "出图模型",
  shop: "店铺窗口",
  push: "推送",
};

export const EMPLOYEE_TASK_IDS = [
  "analyst.collect",
  "analyst.report",
  "analyst.patrol",
  "competitor.patrol",
  "competitor.weekly",
  "manager.briefing",
  "manager.weekly",
  "service.collect",
  "service.classify",
  "service.digest",
  "finance.reconcile",
  "finance.refunds",
  "manager.execute",
  "service.reply",
  "ops.health",
  "ops.titles",
  "price.calendar",
  "price.floor",
] as const;
export type EmployeeTaskId = (typeof EMPLOYEE_TASK_IDS)[number];
/** 第 2 步（M5-2）加的评价、财务任务。 */
export type ServiceFinanceTaskId =
  | "service.collect"
  | "service.classify"
  | "service.digest"
  | "finance.reconcile"
  | "finance.refunds";
/** 第 3 步（M5-3）加的动手任务。 */
export type ActionTaskId =
  | "manager.execute"
  | "service.reply"
  | "ops.health"
  | "ops.titles"
  | "price.calendar"
  | "price.floor";

export type TaskTrigger =
  | { kind: "daily"; time: string }
  /** weekday：1 = 周一 … 7 = 周日（北京时间）。 */
  | { kind: "weekly"; weekday: number; time: string }
  /** 在 from～to（北京时间，不含 to）之间每隔 minutes 分钟一次。 */
  | { kind: "interval"; minutes: number; from: string; to: string }
  | { kind: "after"; taskId: EmployeeTaskId };

export interface EmployeeDef {
  id: EmployeeId;
  name: string;
  duty: string;
}

export interface EmployeeTaskDef {
  id: EmployeeTaskId;
  employee: EmployeeId;
  title: string;
  description: string;
  trigger: TaskTrigger;
  tier: TaskTier;
  steps: WorkKind[];
}

export const EMPLOYEES: readonly EmployeeDef[] = [
  { id: "manager", name: "AI 店长", duty: "每天早上汇总各岗位的结果和要你处理的事，每周出绩效。" },
  {
    id: "analyst",
    name: "数据分析师",
    duty: "每天自动采集生意参谋数据，出日报和诊断，盯告警。只读，不改店铺。",
  },
  {
    id: "competitor",
    name: "竞品盯防员",
    duty: "定时打开关注的竞品页面看价格和销量，降价超过设定比例就提醒你。只读。",
  },
  {
    id: "service",
    name: "评价与客服专员",
    duty: "定时拉新评价，用小模型分类，出差评马上提醒你，每天汇总买家反映的问题。只读，不回复买家。",
  },
  {
    id: "finance",
    name: "订单与财务专员",
    duty: "用你导入的订单、结算流水、退款表每天对账，归类退款原因。不碰支付宝，不动钱。",
  },
  {
    id: "ops",
    name: "商品运营",
    duty: "每天给商品体检；给还没上架的商品写标题，你批准后填进发布页保存草稿（不发布）。",
  },
  {
    id: "price",
    name: "价格与活动专员",
    duty: "你在下面填改价单，批准后去商品编辑页改价并读回核对；只改可动商品清单里的商品，一次最多 ±10%，不低于底价。提醒活动报名截止。",
  },
  {
    id: "design",
    name: "美工设计",
    duty: "把「主图·详情」里出的图传到商品的空图片位（不覆盖原图），你批准后才传，传完读回核对。",
  },
];

export const EMPLOYEE_TASKS: readonly EmployeeTaskDef[] = [
  {
    id: "manager.briefing",
    employee: "manager",
    title: "早会简报",
    description: "汇总过去 24 小时各岗位做了什么、哪些失败、哪些要你处理，推送到群。",
    trigger: { kind: "daily", time: "08:30" },
    tier: "auto",
    steps: ["schedule", "rule", "llm", "push"],
  },
  {
    id: "manager.weekly",
    employee: "manager",
    title: "周绩效",
    description: "统计这一周每个岗位完成、失败、要人处理的次数，推送到群。",
    trigger: { kind: "weekly", weekday: 5, time: "18:00" },
    tier: "auto",
    steps: ["schedule", "rule", "push"],
  },
  {
    id: "analyst.collect",
    employee: "analyst",
    title: "采集昨日数据",
    description:
      "在后台打开每个淘宝 / 天猫店铺的生意参谋首页，读核心指标存进数据库。登录过期就停下来等你扫码。",
    trigger: { kind: "daily", time: "07:00" },
    tier: "auto",
    steps: ["schedule", "shop", "rule"],
  },
  {
    id: "analyst.report",
    employee: "analyst",
    title: "日报和诊断",
    description:
      "采集完后生成昨天的日报，算告警和异常；接了 Claude 就让它写几句诊断和建议，然后推送到群。",
    trigger: { kind: "after", taskId: "analyst.collect" },
    tier: "auto",
    steps: ["event", "rule", "llm", "push"],
  },
  {
    id: "analyst.patrol",
    employee: "analyst",
    title: "告警巡检",
    description: "营业时间每 2 小时按告警规则检查一遍，有新的告警就推送（同一条只推一次）。",
    trigger: { kind: "interval", minutes: 120, from: "09:00", to: "22:00" },
    tier: "auto",
    steps: ["schedule", "rule", "push"],
  },
  {
    id: "competitor.patrol",
    employee: "competitor",
    title: "竞品巡检",
    description:
      "在后台逐个打开关注的竞品商品页读价格、销量（每个之间隔几秒，最多 20 个）；降价超过告警比例就推送。",
    trigger: { kind: "interval", minutes: 120, from: "09:00", to: "21:00" },
    tier: "remind",
    steps: ["schedule", "shop", "rule", "push"],
  },
  {
    id: "competitor.weekly",
    employee: "competitor",
    title: "竞品周报",
    description: "每周一汇总关注竞品的价格和销量变化；接了 Claude 就让它写几句趋势，推送到群。",
    trigger: { kind: "weekly", weekday: 1, time: "09:30" },
    tier: "auto",
    steps: ["schedule", "rule", "llm", "push"],
  },
  {
    id: "service.collect",
    employee: "service",
    title: "拉取新评价",
    description:
      "营业时间每 30 分钟在后台打开每个淘宝 / 天猫店的评价管理页，读评价原文、评价结果和商品（不存买家昵称）。",
    trigger: { kind: "interval", minutes: 30, from: "09:00", to: "22:00" },
    tier: "auto",
    steps: ["schedule", "shop", "rule"],
  },
  {
    id: "service.classify",
    employee: "service",
    title: "评价分类和差评预警",
    description:
      "新评价交给小模型分成物流 / 质量 / 描述不符 / 服务 / 价格 / 好评；出现差评或负面评价马上推送提醒（同一条只提醒一次）。",
    trigger: { kind: "after", taskId: "service.collect" },
    tier: "remind",
    steps: ["event", "small_model", "rule", "push"],
  },
  {
    id: "service.digest",
    employee: "service",
    title: "问题汇总",
    description: "每天晚上按类别统计当天的评价，列出买家反映最多的问题，推送到群。",
    trigger: { kind: "daily", time: "21:30" },
    tier: "auto",
    steps: ["schedule", "small_model", "rule", "push"],
  },
  {
    id: "finance.reconcile",
    employee: "finance",
    title: "每日对账",
    description:
      "用导入的订单、结算流水（支付宝账务明细）、退款表，对昨天的账，并检查近 30 天订单有没有漏入账、金额对不上、退款超额。",
    trigger: { kind: "daily", time: "10:00" },
    tier: "auto",
    steps: ["schedule", "rule", "push"],
  },
  {
    id: "finance.refunds",
    employee: "finance",
    title: "退款原因分析",
    description: "对账后把近 7 天退款的原因交给小模型归类，统计哪类最多、涉及多少钱，推送到群。",
    trigger: { kind: "after", taskId: "finance.reconcile" },
    tier: "auto",
    steps: ["event", "small_model", "rule", "push"],
  },
  {
    id: "manager.execute",
    employee: "manager",
    title: "执行已批准的操作",
    description:
      "你在审批收件箱批准后马上去店铺窗口做：填好内容、读回核对、点最后那一下、再读回确认。试用期只填好不点，窗口留着给你看。只在 09:00–22:00 做，每小时最多 20 次。",
    trigger: { kind: "interval", minutes: 5, from: "09:00", to: "22:00" },
    tier: "ask",
    steps: ["event", "shop", "rule", "push"],
  },
  {
    id: "service.reply",
    employee: "service",
    title: "差评回复草稿",
    description:
      "分类后给要回复的负面评价写回复草稿（本机 Claude，没有时用小模型），查违禁词和联系方式，放进审批收件箱等你批。",
    trigger: { kind: "after", taskId: "service.classify" },
    tier: "ask",
    steps: ["event", "llm", "rule", "push"],
  },
  {
    id: "ops.health",
    employee: "ops",
    title: "商品体检",
    description: "每天用导入的商品表检查：标题太短、标题有违禁词、库存低、零销量，列清单推送。",
    trigger: { kind: "daily", time: "11:00" },
    tier: "remind",
    steps: ["schedule", "rule", "push"],
  },
  {
    id: "ops.titles",
    employee: "ops",
    title: "上新标题和草稿",
    description:
      "给商品表里还没上架（仓库中 / 待上架）的商品提炼卖点、写 3 个标题并查违禁词，放进审批收件箱；你选一个批准后，填进发布页的标题和价格，点「保存草稿」（不发布）。",
    trigger: { kind: "daily", time: "11:30" },
    tier: "ask",
    steps: ["schedule", "small_model", "rule", "shop"],
  },
  {
    id: "price.calendar",
    employee: "price",
    title: "活动日历",
    description: "每天看你登记的活动，报名截止前 3 天内提醒，推送到群。",
    trigger: { kind: "daily", time: "09:30" },
    tier: "remind",
    steps: ["schedule", "rule", "push"],
  },
  {
    id: "price.floor",
    employee: "price",
    title: "底价巡检",
    description:
      "每天用导入的商品表对照可动商品清单：现价低于底价的、清单里在商品表找不到的，列出来推送。",
    trigger: { kind: "daily", time: "10:30" },
    tier: "remind",
    steps: ["schedule", "rule", "push"],
  },
];

/** 发布商品页的默认地址；页面不对时可以在值守台换成你店里发布页的地址。 */
export const DEFAULT_PUBLISH_URL = "https://item.upload.taobao.com/sell/publish.htm";
/** 店铺语气（写差评回复用）最多几个字。 */
export const MAX_REPLY_TONE = 300;

/** 评价管理页的默认地址（千牛卖家中心）；页面不对时可以在值守台换成你店里评价页的地址。 */
export const DEFAULT_REVIEW_URL = "https://myseller.taobao.com/home.htm/comment-manage/list";

/** 评价页地址只允许淘宝 / 天猫自己的 https 域名。 */
export function isAllowedReviewUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(^|\.)(taobao|tmall)\.com$/.test(url.hostname);
  } catch {
    return false;
  }
}

export function employeeTask(id: EmployeeTaskId): EmployeeTaskDef {
  const def = EMPLOYEE_TASKS.find((task) => task.id === id);
  if (!def) throw new Error(`unknown employee task ${id}`);
  return def;
}

export function isEmployeeTaskId(value: unknown): value is EmployeeTaskId {
  return typeof value === "string" && (EMPLOYEE_TASK_IDS as readonly string[]).includes(value);
}

const WEEKDAY_LABELS = ["", "一", "二", "三", "四", "五", "六", "日"];

/** 触发规则的中文说明。 */
export function describeTrigger(trigger: TaskTrigger): string {
  switch (trigger.kind) {
    case "daily":
      return `每天 ${trigger.time}`;
    case "weekly":
      return `每周${WEEKDAY_LABELS[trigger.weekday] ?? "?"} ${trigger.time}`;
    case "interval": {
      const every =
        trigger.minutes % 60 === 0 ? `${trigger.minutes / 60} 小时` : `${trigger.minutes} 分钟`;
      return `${trigger.from}–${trigger.to} 每 ${every}`;
    }
    case "after":
      return `「${employeeTask(trigger.taskId).title}」完成后`;
  }
}

/** 每个任务的开关：enabled = 上岗；trial = 试用期（只在值守台看结果，不推送到群）。 */
export interface EmployeeTaskSetting {
  enabled: boolean;
  trial: boolean;
}

export interface EmployeeSettings {
  /** 一键全部暂停：到点不自动运行（手动「立即执行」仍可用）。 */
  paused: boolean;
  tasks: Record<EmployeeTaskId, EmployeeTaskSetting>;
  /** 评价管理页地址（拉取新评价用）。 */
  reviewUrl: string;
  /** 发布商品页地址（上新草稿用）。 */
  publishUrl: string;
  /** 店铺语气、不能承诺的事（写差评回复用）。 */
  replyTone: string;
  /** 商品编辑页地址模板（改价、传图用），{itemId} 换成商品编号。 */
  itemEditUrl: string;
  /** 可动商品清单：只有这些商品能改价、传图。 */
  allowedItems: AllowedItem[];
  /** 活动日历。 */
  promos: Promo[];
}

export function defaultEmployeeSettings(): EmployeeSettings {
  const tasks = {} as Record<EmployeeTaskId, EmployeeTaskSetting>;
  for (const id of EMPLOYEE_TASK_IDS) tasks[id] = { enabled: false, trial: true };
  return {
    paused: false,
    tasks,
    reviewUrl: DEFAULT_REVIEW_URL,
    publishUrl: DEFAULT_PUBLISH_URL,
    replyTone: "",
    itemEditUrl: DEFAULT_ITEM_EDIT_URL,
    allowedItems: [],
    promos: [],
  };
}

/** 读回来的设置（可能是旧版本或被改坏）补齐成完整的。 */
export function normalizeEmployeeSettings(raw: unknown): EmployeeSettings {
  const settings = defaultEmployeeSettings();
  if (typeof raw !== "object" || raw === null) return settings;
  const data = raw as {
    paused?: unknown;
    tasks?: Record<string, unknown>;
    reviewUrl?: unknown;
    publishUrl?: unknown;
    replyTone?: unknown;
    itemEditUrl?: unknown;
    allowedItems?: unknown;
    promos?: unknown;
  };
  settings.paused = data.paused === true;
  if (typeof data.reviewUrl === "string" && isAllowedReviewUrl(data.reviewUrl))
    settings.reviewUrl = data.reviewUrl;
  if (typeof data.publishUrl === "string" && isAllowedReviewUrl(data.publishUrl))
    settings.publishUrl = data.publishUrl;
  if (typeof data.replyTone === "string")
    settings.replyTone = data.replyTone.slice(0, MAX_REPLY_TONE);
  if (typeof data.itemEditUrl === "string" && isAllowedEditUrlTemplate(data.itemEditUrl))
    settings.itemEditUrl = data.itemEditUrl;
  settings.allowedItems = normalizeAllowedItems(data.allowedItems);
  settings.promos = normalizePromos(data.promos);
  for (const id of EMPLOYEE_TASK_IDS) {
    const item = data.tasks?.[id];
    if (typeof item !== "object" || item === null) continue;
    const t = item as { enabled?: unknown; trial?: unknown };
    settings.tasks[id] = { enabled: t.enabled === true, trial: t.trial !== false };
  }
  return settings;
}

/** 北京时间某天某时刻的时间点。 */
function beijingInstant(day: string, time: string): number {
  return Date.parse(`${day}T${time}:00+08:00`);
}

/** 北京时间的星期几（1 = 周一 … 7 = 周日）。 */
export function beijingWeekday(now: Date): number {
  const day = new Date(now.getTime() + 8 * 3_600_000).getUTCDay();
  return day === 0 ? 7 : day;
}

/** 补跑窗口：错过的定时任务最多晚多久还补（电脑刚打开时）。 */
const CATCH_UP_MS = 12 * 3_600_000;

/** 这个任务按定时规则现在是否该跑（after 类型由引擎在上一个任务完成后启动，这里总是 false）。 */
export function isTaskDue(trigger: TaskTrigger, now: Date, lastRun: string | undefined): boolean {
  const nowMs = now.getTime();
  const last = lastRun ? Date.parse(lastRun) : Number.NaN;
  switch (trigger.kind) {
    case "daily": {
      if (!scheduleTimeRe.test(trigger.time)) return false;
      const slot = beijingInstant(beijingDay(now, 0), trigger.time);
      return nowMs >= slot && nowMs - slot < CATCH_UP_MS && !(last >= slot);
    }
    case "weekly": {
      if (!scheduleTimeRe.test(trigger.time)) return false;
      const back = (beijingWeekday(now) - trigger.weekday + 7) % 7;
      const slot = beijingInstant(beijingDay(now, -back), trigger.time);
      return nowMs >= slot && nowMs - slot < CATCH_UP_MS && !(last >= slot);
    }
    case "interval": {
      const time = beijingTime(now);
      if (time < trigger.from || time >= trigger.to) return false;
      return !(nowMs - last < trigger.minutes * 60_000);
    }
    case "after":
      return false;
  }
}

/** 现在该自动启动的任务（全部暂停、没上岗的不算）。 */
export function dueEmployeeTasks(input: {
  now: Date;
  settings: EmployeeSettings;
  lastRuns: Partial<Record<EmployeeTaskId, string>>;
}): EmployeeTaskId[] {
  if (input.settings.paused) return [];
  return EMPLOYEE_TASKS.filter(
    (task) =>
      input.settings.tasks[task.id].enabled &&
      isTaskDue(task.trigger, input.now, input.lastRuns[task.id]),
  ).map((task) => task.id);
}

/** 上一个任务完成后要接着启动的任务（已上岗的）。 */
export function followUpTasks(done: EmployeeTaskId, settings: EmployeeSettings): EmployeeTaskId[] {
  if (settings.paused) return [];
  return EMPLOYEE_TASKS.filter(
    (task) =>
      task.trigger.kind === "after" &&
      task.trigger.taskId === done &&
      settings.tasks[task.id].enabled,
  ).map((task) => task.id);
}

export type EmployeeRunStatus = "running" | "ok" | "failed" | "needs_human" | "skipped";

export const EMPLOYEE_RUN_STATUS_LABELS: Record<EmployeeRunStatus, string> = {
  running: "进行中",
  ok: "完成",
  failed: "失败",
  needs_human: "要你处理",
  skipped: "跳过",
};

export interface EmployeeRunStep {
  label: string;
  kind: WorkKind;
  ok: boolean;
  note?: string;
}

/** 一次执行记录。 */
export interface EmployeeRun {
  id: string;
  taskId: EmployeeTaskId;
  employee: EmployeeId;
  trigger: "schedule" | "after" | "manual";
  /** 这次是不是试用期（试用期不推送到群）。 */
  trial: boolean;
  startedAt: string;
  finishedAt?: string;
  status: EmployeeRunStatus;
  /** 一句话结果。 */
  summary: string;
  /** 详细内容（日报摘要、诊断、竞品变化等 Markdown），最多 4000 字。 */
  detail?: string;
  steps: EmployeeRunStep[];
}

export const MAX_RUN_DETAIL = 4000;

/** 值守台的总数（今天，北京时间）。 */
export function countRuns(
  runs: readonly EmployeeRun[],
  now: Date,
): {
  doneToday: number;
  failedToday: number;
  needsHuman: number;
  running: number;
} {
  const today = beijingDay(now, 0);
  const isToday = (iso: string) => beijingDay(new Date(iso), 0) === today;
  const latest = new Map<EmployeeTaskId, EmployeeRun>();
  for (const run of runs) if (!latest.has(run.taskId)) latest.set(run.taskId, run);
  return {
    doneToday: runs.filter((r) => r.status === "ok" && isToday(r.startedAt)).length,
    failedToday: runs.filter((r) => r.status === "failed" && isToday(r.startedAt)).length,
    // 每个任务只看最近一次：后来成功了就不再算「要你处理」。
    needsHuman: [...latest.values()].filter((r) => r.status === "needs_human").length,
    running: runs.filter((r) => r.status === "running").length,
  };
}

function employeeName(id: EmployeeId): string {
  return EMPLOYEES.find((e) => e.id === id)?.name ?? id;
}

/** 早会简报（规则汇总，不经过 AI）：runs 为过去 24 小时的记录，新的在前。 */
export function buildBriefing(
  runs: readonly EmployeeRun[],
  now: Date,
): { title: string; text: string; needsHuman: number; failed: number } {
  const finished = runs.filter((r) => r.status !== "running" && r.taskId !== "manager.briefing");
  const title = `${PRODUCT_DISPLAY_NAME} 早会简报 ${beijingDay(now, 0)}`;
  const lines = [`### ${title}`, ""];
  if (finished.length === 0) {
    lines.push("过去 24 小时各岗位没有执行记录。");
    return { title, text: lines.join("\n"), needsHuman: 0, failed: 0 };
  }
  for (const employee of EMPLOYEES) {
    const mine = finished.filter((r) => r.employee === employee.id);
    if (mine.length === 0) continue;
    const ok = mine.filter((r) => r.status === "ok").length;
    lines.push(`**${employee.name}**：完成 ${ok} 次，共 ${mine.length} 次`);
    const latestByTask = new Map<EmployeeTaskId, EmployeeRun>();
    for (const r of mine) if (!latestByTask.has(r.taskId)) latestByTask.set(r.taskId, r);
    for (const r of latestByTask.values())
      lines.push(
        `- ${employeeTask(r.taskId).title}（${EMPLOYEE_RUN_STATUS_LABELS[r.status]}）：${r.summary}`,
      );
    lines.push("");
  }
  const latest = new Map<EmployeeTaskId, EmployeeRun>();
  for (const r of finished) if (!latest.has(r.taskId)) latest.set(r.taskId, r);
  const human = [...latest.values()].filter((r) => r.status === "needs_human");
  const failed = [...latest.values()].filter((r) => r.status === "failed");
  if (human.length > 0) {
    lines.push("**要你处理**");
    for (const r of human) lines.push(`- ${employeeTask(r.taskId).title}：${r.summary}`);
    lines.push("");
  }
  if (failed.length > 0) {
    lines.push("**失败**");
    for (const r of failed) lines.push(`- ${employeeTask(r.taskId).title}：${r.summary}`);
    lines.push("");
  }
  lines.push(`详情：${PRODUCT_DISPLAY_NAME} →「数字员工」`);
  return { title, text: lines.join("\n"), needsHuman: human.length, failed: failed.length };
}

/** 周绩效：runs 为过去 7 天的记录。 */
export function buildWeeklyReview(
  runs: readonly EmployeeRun[],
  now: Date,
): { title: string; text: string } {
  const title = `${PRODUCT_DISPLAY_NAME} 周绩效 ${shiftDate(beijingDay(now, 0), -6)} ~ ${beijingDay(now, 0)}`;
  const lines = [
    `### ${title}`,
    "",
    "| 岗位 | 完成 | 失败 | 要人处理 | 跳过 |",
    "|---|---|---|---|---|",
  ];
  for (const employee of EMPLOYEES) {
    const mine = runs.filter((r) => r.employee === employee.id && r.taskId !== "manager.weekly");
    const n = (s: EmployeeRunStatus) => mine.filter((r) => r.status === s).length;
    lines.push(
      `| ${employeeName(employee.id)} | ${n("ok")} | ${n("failed")} | ${n("needs_human")} | ${n("skipped")} |`,
    );
  }
  lines.push("", `详情：${PRODUCT_DISPLAY_NAME} →「数字员工」`);
  return { title, text: lines.join("\n") };
}

/** 截断详细内容。 */
export function clipDetail(text: string): string {
  return text.length > MAX_RUN_DETAIL ? `${text.slice(0, MAX_RUN_DETAIL - 1)}…` : text;
}

/** 值守台看到的一个任务。 */
export interface EmployeeTaskView extends EmployeeTaskDef {
  triggerText: string;
  setting: EmployeeTaskSetting;
  lastRun: EmployeeRun | null;
}

export interface EmployeesView {
  paused: boolean;
  /** 写诊断、简报用哪家模型；null = 只用规则汇总。 */
  thinker: EmployeeModelName | null;
  /** 小模型通道现在用哪家（评价分类、退款原因）；null = 只用关键词规则。 */
  classifier: EmployeeModelName | null;
  reviewUrl: string;
  publishUrl: string;
  replyTone: string;
  itemEditUrl: string;
  allowedItems: AllowedItem[];
  promos: Promo[];
  /** 审批收件箱（M5-3），新的在前。 */
  approvals: ApprovalView[];
  employees: Array<EmployeeDef & { tasks: EmployeeTaskView[] }>;
  runs: EmployeeRun[];
  counts: ReturnType<typeof countRuns>;
}
