// M5-2 数字员工第 2 步：评价与客服专员、订单与财务专员的 5 个任务。全部只读：不回复买家、不碰支付宝、不动钱。
// - 评价：店铺窗口在后台读评价管理页 → 小模型分类 → 差评预警 → 每天问题汇总。
// - 财务：用导入的订单、结算流水、退款表对账；退款原因交给小模型归类。
import {
  beijingDay,
  type ClassifyItem,
  type ClassifyKind,
  classifyLabelText,
  RECONCILE_LOOKBACK_DAYS,
  type ReconcileOrder,
  type ReconcileRefund,
  type ReconcileSettlement,
  type ServiceFinanceTaskId,
  reconcile,
  renderReconcile,
  REFUND_REASON_LABELS,
  REVIEW_CATEGORY_LABELS,
  reviewLevel,
  type Shop,
  type ShopLoginState,
  shiftDate,
  PRODUCT_DISPLAY_NAME,
} from "@ecom/core";
import type { TaskContext, TaskImpl, TaskOutcome } from "./employeeEngine.js";
import { type CollectAtResult, pushStep } from "./employeeTasks.js";
import type { StoredLabel } from "./employeeStore.js";
import type { ClassifierName, ClassifyOutcome } from "./smallModel.js";

/** 一次最多分类多少条（防止第一次拉到很多旧评价时跑太久）。 */
export const MAX_CLASSIFY_PER_RUN = 200;
/** 差评预警一次最多列几条。 */
const MAX_ALERT_LINES = 10;

export interface ServiceFinanceDeps {
  now(): Date;
  shops(): Array<{ shop: Shop; login: ShopLoginState }>;
  collectAt(shopId: string, url: string, resourceId: string): Promise<CollectAtResult>;
  reviewUrl(): Promise<string>;
  /** 某店某数据集业务日期在 [from, to] 的记录。 */
  records(
    dataset: string,
    shopId: string,
    from: string,
    to: string,
  ): Array<{ recordKey: string; data: Record<string, unknown> }>;
  classify(kind: ClassifyKind, items: readonly ClassifyItem[]): Promise<ClassifyOutcome>;
  labels(kind: ClassifyKind, keys: readonly string[]): Promise<Map<string, StoredLabel>>;
  saveLabels(kind: ClassifyKind, entries: ReadonlyMap<string, StoredLabel>): Promise<void>;
  push(message: {
    title: string;
    text: string;
  }): Promise<Array<{ name: string; ok: boolean; message: string }>>;
}

const CLASSIFIER_TEXT: Record<ClassifierName, string> = {
  bailian: "百炼小模型",
  ark: "方舟小模型",
  glm: "GLM 小模型",
  custom: "自定义模型",
  claude: "本机 Claude 快速档",
};

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const clip = (text: string, n: number) => (text.length > n ? `${text.slice(0, n)}…` : text);

interface Labeled {
  shop: Shop;
  key: string;
  data: Record<string, unknown>;
  label: StoredLabel;
  fresh: boolean;
}

/** 给没分过类的记录分类并存下；返回全部（含以前分过的）。 */
async function labelAll(
  ctx: TaskContext,
  deps: ServiceFinanceDeps,
  kind: ClassifyKind,
  rows: Array<{ shop: Shop; key: string; data: Record<string, unknown>; item: ClassifyItem }>,
): Promise<{ all: Labeled[]; fresh: number; skipped: number; by: ClassifierName | null }> {
  const known = await deps.labels(
    kind,
    rows.map((r) => r.key),
  );
  const todo = rows.filter((r) => !known.has(r.key));
  const now = deps.now().toISOString();
  const picked = todo.slice(0, MAX_CLASSIFY_PER_RUN);
  let by: ClassifierName | null = null;
  const fresh = new Map<string, StoredLabel>();
  if (picked.length > 0) {
    await ctx.step(kind === "review" ? "给评价分类" : "归类退款原因", "small_model", async () => {
      const outcome = await deps.classify(
        kind,
        picked.map((r) => r.item),
      );
      by = outcome.by;
      picked.forEach((r, i) => fresh.set(r.key, { ...outcome.labels[i]!, at: now }));
      await deps.saveLabels(kind, fresh);
      const uncertain = [...fresh.values()].filter((l) => l.uncertain).length;
      const who = outcome.by ? CLASSIFIER_TEXT[outcome.by] : "关键词规则（没有可用的小模型）";
      const parts = [`分了 ${picked.length} 条，用${who}`];
      if (uncertain > 0) parts.push(`${uncertain} 条拿不准（按规则归类）`);
      if (outcome.errors.length > 0) parts.push(`模型出错 ${outcome.errors.length} 次，改用规则`);
      return parts.join("；");
    });
  }
  const all: Labeled[] = [];
  for (const r of rows) {
    const label = fresh.get(r.key) ?? known.get(r.key);
    if (label) all.push({ shop: r.shop, key: r.key, data: r.data, label, fresh: fresh.has(r.key) });
  }
  return { all, fresh: fresh.size, skipped: todo.length - picked.length, by };
}

function taobaoShops(deps: ServiceFinanceDeps) {
  return deps.shops().filter((s) => s.shop.platform === "taobao" || s.shop.platform === "tmall");
}

/** 评价（采集的和导入的都算，所以看全部店铺）。 */
function reviewRows(deps: ServiceFinanceDeps, from: string, to: string) {
  return deps.shops().flatMap(({ shop }) =>
    deps.records("reviews", shop.id, from, to).map((r) => ({
      shop,
      key: `${shop.id}:${r.recordKey}`,
      data: r.data,
      item: {
        id: `${shop.id}:${r.recordKey}`,
        text: str(r.data.content),
        ...(str(r.data.rating) ? { rating: str(r.data.rating) } : {}),
      },
    })),
  );
}

function reviewLine(r: Labeled): string {
  const level = reviewLevel(str(r.data.rating));
  const tag = `${level === "bad" ? "差评" : level === "neutral" ? "中评" : "负面"} · ${classifyLabelText("review", r.label.label)}`;
  const item = str(r.data.itemTitle) || (str(r.data.itemId) ? `商品 ${str(r.data.itemId)}` : "");
  return `- 「${r.shop.name}」${item ? `${clip(item, 20)}：` : ""}${clip(str(r.data.content), 60)}（${tag}）`;
}

async function serviceCollect(ctx: TaskContext, deps: ServiceFinanceDeps): Promise<TaskOutcome> {
  const shops = taobaoShops(deps);
  if (shops.length === 0) return { status: "skipped", summary: "没有淘宝 / 天猫店铺" };
  const url = await deps.reviewUrl();
  const needLogin: string[] = [];
  const failed: string[] = [];
  let collected = 0;
  for (const { shop, login } of shops) {
    const label = `「${shop.name}」评价管理页`;
    if (login.status !== "logged_in") {
      needLogin.push(shop.name);
      ctx.note(label, "shop", false, "没登录或登录已过期：请打开店铺窗口登录（可扫码）");
      continue;
    }
    const result = await deps.collectAt(shop.id, url, "reviews");
    if (result.ok) {
      collected += 1;
      ctx.note(label, "shop", true, `读到 ${result.count} 条`);
    } else {
      (result.needsLogin ? needLogin : failed).push(shop.name);
      ctx.note(label, "shop", false, result.message);
    }
  }
  const parts = [`读了 ${collected} / ${shops.length} 家的评价`];
  if (needLogin.length > 0) parts.push(`要重新登录：${needLogin.map((n) => `「${n}」`).join("")}`);
  if (failed.length > 0)
    parts.push(
      `失败：${failed.map((n) => `「${n}」`).join("")}（页面认不出时，在「数字员工」→「评价与客服专员」里把评价页地址换成你店里评价管理页的地址）`,
    );
  const summary = parts.join("；");
  if (needLogin.length > 0) return { status: "needs_human", summary, continue: collected > 0 };
  if (collected === 0) return { status: "failed", summary };
  return { status: "ok", summary };
}

async function serviceClassify(ctx: TaskContext, deps: ServiceFinanceDeps): Promise<TaskOutcome> {
  const today = beijingDay(ctx.now(), 0);
  const rows = reviewRows(deps, shiftDate(today, -2), today);
  ctx.note("找出新评价", "event", true, `近 3 天评价 ${rows.length} 条`);
  if (rows.length === 0) return { status: "ok", summary: "近 3 天没有评价" };
  const { all, fresh, skipped, by } = await labelAll(ctx, deps, "review", rows);
  if (fresh === 0) return { status: "ok", summary: "没有新评价" };
  const bad = all.filter((r) => r.fresh && r.label.negative);
  const who = by ? CLASSIFIER_TEXT[by] : "关键词规则";
  const parts = [`新评价 ${fresh} 条，负面 ${bad.length} 条（${who}）`];
  if (skipped > 0) parts.push(`还有 ${skipped} 条下次再分`);
  if (bad.length === 0) return { status: "ok", summary: parts.join("；") };
  const lines = bad.slice(0, MAX_ALERT_LINES).map(reviewLine);
  if (bad.length > MAX_ALERT_LINES) lines.push(`- ……还有 ${bad.length - MAX_ALERT_LINES} 条`);
  const title = `差评预警：${bad.length} 条负面评价`;
  const text = [
    `### ${title}`,
    "",
    ...lines,
    "",
    `去店铺后台看原评价并回复（${PRODUCT_DISPLAY_NAME}不会替你回复）。`,
  ].join("\n");
  parts.push(await pushStep(ctx, deps, { title, text }));
  return { status: "ok", summary: parts.join("；"), detail: text };
}

async function serviceDigest(ctx: TaskContext, deps: ServiceFinanceDeps): Promise<TaskOutcome> {
  const today = beijingDay(ctx.now(), 0);
  const rows = reviewRows(deps, today, today);
  if (rows.length === 0) return { status: "ok", summary: "今天没有评价" };
  const { all } = await labelAll(ctx, deps, "review", rows);
  const byLabel = new Map<string, Labeled[]>();
  for (const r of all) byLabel.set(r.label.label, [...(byLabel.get(r.label.label) ?? []), r]);
  const negative = all.filter((r) => r.label.negative);
  const problems = [...byLabel]
    .filter(([label]) => label !== "positive")
    .sort((a, b) => b[1].length - a[1].length);
  const title = `评价问题汇总 ${today}`;
  const lines = [
    `### ${title}`,
    "",
    `今天 ${all.length} 条评价，负面 ${negative.length} 条。`,
    "",
    "| 类别 | 条数 |",
    "|---|---|",
    ...[...byLabel]
      .sort((a, b) => b[1].length - a[1].length)
      .map(
        ([label, list]) =>
          `| ${REVIEW_CATEGORY_LABELS[label as keyof typeof REVIEW_CATEGORY_LABELS] ?? label} | ${list.length} |`,
      ),
  ];
  if (problems.length > 0) {
    lines.push("", "**买家反映最多的问题**");
    for (const [label, list] of problems.slice(0, 3)) {
      lines.push(`- ${classifyLabelText("review", label)}（${list.length} 条）`);
      for (const r of list.slice(0, 2)) lines.push(`  - ${clip(str(r.data.content), 50)}`);
    }
  }
  const text = lines.join("\n");
  ctx.note("按类别统计", "rule", true, `${byLabel.size} 类`);
  const pushed = await pushStep(ctx, deps, { title, text });
  return {
    status: "ok",
    summary: `今天 ${all.length} 条，负面 ${negative.length} 条；${pushed}`,
    detail: text,
  };
}

async function financeReconcile(ctx: TaskContext, deps: ServiceFinanceDeps): Promise<TaskOutcome> {
  const today = beijingDay(ctx.now(), 0);
  const date = shiftDate(today, -1);
  const from = shiftDate(date, -RECONCILE_LOOKBACK_DAYS);
  const sections: string[] = [];
  let issues = 0;
  let checked = 0;
  let missingSettlements = 0;
  for (const { shop } of deps.shops()) {
    const orders = deps.records("orders", shop.id, from, date).map((r) => r.data);
    const settlements = deps.records("settlements", shop.id, from, today).map((r) => r.data);
    const refunds = deps.records("refunds", shop.id, from, today).map((r) => r.data);
    if (orders.length === 0 && settlements.length === 0) continue;
    if (settlements.length === 0) {
      missingSettlements += 1;
      ctx.note(`「${shop.name}」`, "rule", false, "有订单，但还没导入结算流水（支付宝账务明细）");
      continue;
    }
    const result = reconcile({
      date,
      orders: orders as unknown as ReconcileOrder[],
      settlements: settlements as unknown as ReconcileSettlement[],
      refunds: refunds as unknown as ReconcileRefund[],
    });
    checked += 1;
    issues += result.issues.length;
    sections.push(renderReconcile(result, shop.name));
    ctx.note(`「${shop.name}」对账`, "rule", true, `差异 ${result.issues.length} 条`);
  }
  if (checked === 0) {
    return missingSettlements > 0
      ? {
          status: "needs_human",
          summary: "还没导入结算流水：请在「店铺」页导入支付宝账务明细和退款表",
          continue: true,
        }
      : {
          status: "skipped",
          summary: "没有导入过订单和结算流水（在「店铺」页导入表格后才能对账）",
          continue: true,
        };
  }
  const title = `每日对账 ${date}`;
  const text = [`### ${title}`, "", ...sections].join("\n\n");
  const pushed = await pushStep(ctx, deps, { title, text });
  const summary = `对了 ${checked} 家，差异 ${issues} 条；${pushed}`;
  if (missingSettlements > 0)
    return {
      status: "needs_human",
      summary: `${summary}；${missingSettlements} 家缺结算流水`,
      detail: text,
      continue: true,
    };
  return { status: "ok", summary, detail: text };
}

async function financeRefunds(ctx: TaskContext, deps: ServiceFinanceDeps): Promise<TaskOutcome> {
  const today = beijingDay(ctx.now(), 0);
  const from = shiftDate(today, -6);
  const rows = deps.shops().flatMap(({ shop }) =>
    deps
      .records("refunds", shop.id, from, today)
      .filter((r) => str(r.data.reason))
      .map((r) => ({
        shop,
        key: `${shop.id}:${r.recordKey}`,
        data: r.data,
        item: { id: `${shop.id}:${r.recordKey}`, text: str(r.data.reason) },
      })),
  );
  ctx.note("近 7 天退款", "event", true, `有原因的退款 ${rows.length} 条`);
  if (rows.length === 0)
    return { status: "ok", summary: "近 7 天没有带原因的退款（或还没导入退款表）" };
  const { all } = await labelAll(ctx, deps, "refund", rows);
  const stats = new Map<string, { n: number; amount: number }>();
  for (const r of all) {
    const s = stats.get(r.label.label) ?? { n: 0, amount: 0 };
    s.n += 1;
    s.amount += num(r.data.amount);
    stats.set(r.label.label, s);
  }
  const sorted = [...stats].sort((a, b) => b[1].n - a[1].n);
  const total = all.reduce((sum, r) => sum + num(r.data.amount), 0);
  const title = `退款原因 ${from} ~ ${today}`;
  const text = [
    `### ${title}`,
    "",
    `共 ${all.length} 笔，${total.toFixed(2)} 元。`,
    "",
    "| 原因 | 笔数 | 金额（元） |",
    "|---|---|---|",
    ...sorted.map(
      ([label, s]) =>
        `| ${REFUND_REASON_LABELS[label as keyof typeof REFUND_REASON_LABELS] ?? label} | ${s.n} | ${s.amount.toFixed(2)} |`,
    ),
  ].join("\n");
  ctx.note("按原因统计", "rule", true, `${stats.size} 类`);
  const pushed = await pushStep(ctx, deps, { title, text });
  const top = sorted[0]
    ? `最多的是「${classifyLabelText("refund", sorted[0][0])}」${sorted[0][1].n} 笔`
    : "";
  return { status: "ok", summary: `${all.length} 笔退款，${top}；${pushed}`, detail: text };
}

export function createServiceFinanceTasks(
  deps: ServiceFinanceDeps,
): Record<ServiceFinanceTaskId, TaskImpl> {
  return {
    "service.collect": (ctx) => serviceCollect(ctx, deps),
    "service.classify": (ctx) => serviceClassify(ctx, deps),
    "service.digest": (ctx) => serviceDigest(ctx, deps),
    "finance.reconcile": (ctx) => financeReconcile(ctx, deps),
    "finance.refunds": (ctx) => financeRefunds(ctx, deps),
  };
}
