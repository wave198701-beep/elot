// M5-1 数字员工的 7 个自动任务。全部只读：采集、算日报和告警、看竞品、写简报、推送到群。
// 店铺窗口、日报、推送、Claude 都通过 deps 传进来，测试里换成假的。
import {
  type Alert,
  beijingDay,
  buildBriefing,
  buildWeeklyReview,
  type ChatTier,
  type CompetitorSummary,
  type CompetitorWatch,
  type DailyReport,
  type EmployeeRun,
  type EmployeeTaskId,
  renderReportMarkdown,
  renderReportPush,
  type ActionTaskId,
  type ServiceFinanceTaskId,
  type Shop,
  type ShopLoginState,
  shiftDate,
  PRODUCT_DISPLAY_NAME,
} from "@ecom/core";
import type { TaskContext, TaskImpl, TaskOutcome } from "./employeeEngine.js";
import { StepError } from "./employeeEngine.js";

export type CollectAtResult =
  | { ok: true; count: number }
  | { ok: false; needsLogin: boolean; message: string };

export interface EmployeeTaskDeps {
  now(): Date;
  shops(): Array<{ shop: Shop; login: ShopLoginState }>;
  /** 在后台（不显示）打开店铺窗口到 url，采集 resourceId，采完关掉。 */
  collectAt(shopId: string, url: string, resourceId: string): Promise<CollectAtResult>;
  generateReport(date: string): Promise<DailyReport>;
  alerts(date: string): Alert[];
  competitors(): Promise<Array<{ shopId: string; shop: string; items: CompetitorSummary[] }>>;
  watches(): Promise<CompetitorWatch[]>;
  /** 推到所有打开的群；没有目标时返回空数组。 */
  push(message: {
    title: string;
    text: string;
  }): Promise<Array<{ name: string; ok: boolean; message: string }>>;
  /** 让模型写一段话（本机 Claude 或模型中心里的那家，不给任何工具）；没有可用的或出错时返回 null。 */
  think(prompt: string, tier: ChatTier): Promise<string | null>;
  runsSince(iso: string): Promise<EmployeeRun[]>;
  /** 竞品降价提醒的比例（%），和告警的「市场商品降价」用同一个设置。 */
  dropPercent(): number;
  unseen(keys: readonly string[]): Promise<string[]>;
  remember(keys: readonly string[], at: string): Promise<void>;
  sleep(ms: number): Promise<void>;
}

/** 生意参谋首页（核心指标页），带上日期让它显示那一天。 */
export function sycmHomeUrl(date: string): string {
  return `https://sycm.taobao.com/portal/home.htm?dateType=day&dateRange=${date}%7C${date}`;
}

export function taobaoItemUrl(itemId: string): string {
  return `https://item.taobao.com/item.htm?id=${encodeURIComponent(itemId)}`;
}

/** 竞品巡检一次最多看几个、每个之间隔多久（淘宝同站采集限速 5 秒）。 */
export const COMPETITOR_PATROL_MAX = 20;
export const COMPETITOR_PATROL_GAP_MS = 6000;

const ANSWER_RULES =
  "只能用下面给的数字和事实，不要编造；用中文，不用标题，不超过 250 字；分 3～5 条短句，每条以「- 」开头。";

/** 推送一步：试用期不推，只记下来。返回给人看的结果。 */
export async function pushStep(
  ctx: TaskContext,
  deps: Pick<EmployeeTaskDeps, "push">,
  message: { title: string; text: string },
): Promise<string> {
  if (ctx.trial) {
    ctx.note("推送到群", "push", true, "试用期，没推送（转正后才推）");
    return "试用期没推送";
  }
  let results: Awaited<ReturnType<EmployeeTaskDeps["push"]>> = [];
  await ctx.step("推送到群", "push", async () => {
    results = await deps.push(message);
    if (results.length === 0) return "没有打开的群推送目标（在「日报」标签里添加）";
    const failed = results.filter((r) => !r.ok);
    if (failed.length === results.length)
      throw new StepError(failed.map((r) => `${r.name}：${r.message}`).join("；"));
    return results.map((r) => `${r.name}：${r.ok ? "已推送" : r.message}`).join("；");
  });
  if (results.length === 0) return "没有推送目标";
  return `推送了 ${results.filter((r) => r.ok).length} 个群`;
}

/** 让 Claude 写一段；拿不到就记一步说明，不算失败。 */
async function thinkStep(
  ctx: TaskContext,
  deps: EmployeeTaskDeps,
  label: string,
  prompt: string,
  tier: ChatTier,
): Promise<string | null> {
  const text = await deps.think(prompt, tier).catch(() => null);
  ctx.note(label, "llm", true, text ? "AI 已写好" : "没有可用的模型，只用规则汇总");
  return text;
}

async function analystCollect(ctx: TaskContext, deps: EmployeeTaskDeps): Promise<TaskOutcome> {
  const date = beijingDay(ctx.now(), -1);
  const shops = deps
    .shops()
    .filter((s) => s.shop.platform === "taobao" || s.shop.platform === "tmall");
  if (shops.length === 0) return { status: "skipped", summary: "没有淘宝 / 天猫店铺" };
  const needLogin: string[] = [];
  const failed: string[] = [];
  let collected = 0;
  for (const { shop, login } of shops) {
    if (login.status !== "logged_in") {
      needLogin.push(shop.name);
      ctx.note(
        `「${shop.name}」生意参谋`,
        "shop",
        false,
        "没登录或登录已过期：请打开店铺窗口登录（可扫码）",
      );
      continue;
    }
    const result = await deps.collectAt(shop.id, sycmHomeUrl(date), "core-metrics");
    if (result.ok) {
      collected += 1;
      ctx.note(`「${shop.name}」生意参谋`, "shop", true, `读到 ${result.count} 条`);
    } else {
      (result.needsLogin ? needLogin : failed).push(shop.name);
      ctx.note(`「${shop.name}」生意参谋`, "shop", false, result.message);
    }
  }
  const parts = [`采集了 ${collected} / ${shops.length} 家`];
  if (needLogin.length > 0) parts.push(`要重新登录：${needLogin.map((n) => `「${n}」`).join("")}`);
  if (failed.length > 0) parts.push(`失败：${failed.map((n) => `「${n}」`).join("")}`);
  const summary = parts.join("；");
  if (needLogin.length > 0) return { status: "needs_human", summary, continue: collected > 0 };
  if (collected === 0) return { status: "failed", summary };
  return { status: "ok", summary };
}

async function analystReport(ctx: TaskContext, deps: EmployeeTaskDeps): Promise<TaskOutcome> {
  const date = beijingDay(ctx.now(), -1);
  let report!: DailyReport;
  await ctx.step(`生成 ${date} 日报`, "rule", async () => {
    report = await deps.generateReport(date);
    return `告警：红 ${report.alertCount.alert}、黄 ${report.alertCount.warn}`;
  });
  const keys = report.shops.flatMap((s) => s.alerts.map((a) => `alert:${a.key}`));
  const base = renderReportPush(report);
  const diagnosis = await thinkStep(
    ctx,
    deps,
    "写诊断和建议",
    `你是电商数据分析师。根据下面的日报，先说最要紧的告警和异常，再说整体，最后给能做的事。${ANSWER_RULES}\n\n${renderReportMarkdown(report).slice(0, 6000)}`,
    "balanced",
  );
  const text = diagnosis ? `${base.text}\n\n**AI 诊断**\n${diagnosis}` : base.text;
  const pushed = await pushStep(ctx, deps, { title: base.title, text });
  if (!ctx.trial) await deps.remember(keys, ctx.now().toISOString());
  return {
    status: "ok",
    summary: `${date} 日报：红 ${report.alertCount.alert}、黄 ${report.alertCount.warn}；${pushed}`,
    detail: text,
  };
}

async function analystPatrol(ctx: TaskContext, deps: EmployeeTaskDeps): Promise<TaskOutcome> {
  const today = beijingDay(ctx.now(), 0);
  let alerts: Alert[] = [];
  await ctx.step("按告警规则检查", "rule", async () => {
    // 今天的数据还没采时「数据缺失」一定会报，不算。
    alerts = [
      ...deps.alerts(shiftDate(today, -1)),
      ...deps.alerts(today).filter((a) => a.rule !== "data_missing"),
    ];
    return `共 ${alerts.length} 条`;
  });
  const fresh = new Set(await deps.unseen(alerts.map((a) => `alert:${a.key}`)));
  const news = alerts.filter((a) => fresh.has(`alert:${a.key}`));
  if (alerts.length === 0) return { status: "ok", summary: "没有告警" };
  if (news.length === 0)
    return { status: "ok", summary: `没有新告警（共 ${alerts.length} 条，都推过了）` };
  const title = `${PRODUCT_DISPLAY_NAME} 新告警 ${news.length} 条`;
  const text = [
    `### ${title}`,
    "",
    ...news
      .slice(0, 15)
      .map((a) => `- ${a.level === "alert" ? "🔴" : "🟡"} ${a.title}：${a.detail}`),
  ].join("\n");
  const pushed = await pushStep(ctx, deps, { title, text });
  if (!ctx.trial)
    await deps.remember(
      news.map((a) => `alert:${a.key}`),
      ctx.now().toISOString(),
    );
  return { status: "ok", summary: `新告警 ${news.length} 条；${pushed}`, detail: text };
}

async function competitorPatrol(ctx: TaskContext, deps: EmployeeTaskDeps): Promise<TaskOutcome> {
  const watches = (await deps.watches()).slice(0, COMPETITOR_PATROL_MAX);
  if (watches.length === 0)
    return { status: "skipped", summary: "还没有关注的竞品（在「竞品」标签里添加）" };
  const shops = new Map(deps.shops().map((s) => [s.shop.id, s.shop]));
  let collected = 0;
  for (const [index, watch] of watches.entries()) {
    const label = `竞品 ${watch.label || watch.itemId}`;
    if (!shops.has(watch.shopId)) {
      ctx.note(label, "shop", false, "所属店铺已删除");
      continue;
    }
    const result = await deps.collectAt(watch.shopId, taobaoItemUrl(watch.itemId), "item-detail");
    if (result.ok) collected += 1;
    ctx.note(label, "shop", result.ok, result.ok ? "已读到价格、销量" : result.message);
    if (index < watches.length - 1) await deps.sleep(COMPETITOR_PATROL_GAP_MS);
  }
  if (collected === 0) return { status: "failed", summary: `${watches.length} 个竞品都没读到` };
  const today = beijingDay(ctx.now(), 0);
  const limit = deps.dropPercent();
  const drops = (await deps.competitors()).flatMap((group) =>
    group.items
      .filter(
        (item) =>
          item.lastSeen === today && item.priceChangePct !== null && item.priceChangePct <= -limit,
      )
      .map((item) => ({
        group,
        item,
        key: `drop:${group.shopId}:${item.itemId}:${today}:${item.latestPrice}`,
      })),
  );
  const fresh = new Set(await deps.unseen(drops.map((d) => d.key)));
  const news = drops.filter((d) => fresh.has(d.key));
  const summary = `看了 ${collected} / ${watches.length} 个竞品`;
  if (news.length === 0) return { status: "ok", summary: `${summary}；没有新的降价超过 ${limit}%` };
  const title = `${PRODUCT_DISPLAY_NAME} 竞品降价 ${news.length} 个`;
  const text = [
    `### ${title}`,
    "",
    ...news.map(
      (d) =>
        `- 「${d.group.shop}」关注的 ${d.item.label || d.item.title || d.item.itemId}：${d.item.summary}`,
    ),
    "",
    "改不改价由你决定；这里只提醒，不会改你的店铺。",
  ].join("\n");
  const pushed = await pushStep(ctx, deps, { title, text });
  if (!ctx.trial)
    await deps.remember(
      news.map((d) => d.key),
      ctx.now().toISOString(),
    );
  return { status: "ok", summary: `${summary}；降价 ${news.length} 个；${pushed}`, detail: text };
}

async function competitorWeekly(ctx: TaskContext, deps: EmployeeTaskDeps): Promise<TaskOutcome> {
  const groups = (await deps.competitors()).filter((g) => g.items.length > 0);
  if (groups.length === 0) return { status: "skipped", summary: "还没有关注的竞品" };
  const lines = groups.flatMap((g) => [
    `**${g.shop}**`,
    ...g.items.map((item) => `- ${item.label || item.title || item.itemId}：${item.summary}`),
  ]);
  const trend = await thinkStep(
    ctx,
    deps,
    "写趋势",
    `你是电商竞品分析员。根据下面关注竞品的价格和销量变化，说说这一周的趋势和要注意的地方。${ANSWER_RULES}\n\n${lines.join("\n").slice(0, 6000)}`,
    "quick",
  );
  const title = `${PRODUCT_DISPLAY_NAME} 竞品周报 ${beijingDay(ctx.now(), 0)}`;
  const text = [`### ${title}`, "", ...lines, ...(trend ? ["", "**趋势**", trend] : [])].join("\n");
  const pushed = await pushStep(ctx, deps, { title, text });
  const count = groups.reduce((n, g) => n + g.items.length, 0);
  return { status: "ok", summary: `${count} 个竞品；${pushed}`, detail: text };
}

async function managerBriefing(ctx: TaskContext, deps: EmployeeTaskDeps): Promise<TaskOutcome> {
  const since = new Date(ctx.now().getTime() - 24 * 3_600_000).toISOString();
  const briefing = buildBriefing(await deps.runsSince(since), ctx.now());
  ctx.note("汇总各岗位", "rule", true, `要你处理 ${briefing.needsHuman}，失败 ${briefing.failed}`);
  const advice = await thinkStep(
    ctx,
    deps,
    "写今天的建议",
    `你是电商店长。根据下面的早会简报，说今天最该先做的 2～3 件事。${ANSWER_RULES}\n\n${briefing.text}`,
    "quick",
  );
  const text = advice ? `${briefing.text}\n\n**今天建议先做**\n${advice}` : briefing.text;
  const pushed = await pushStep(ctx, deps, { title: briefing.title, text });
  return {
    status: "ok",
    summary: `要你处理 ${briefing.needsHuman} 件、失败 ${briefing.failed} 件；${pushed}`,
    detail: text,
  };
}

async function managerWeekly(ctx: TaskContext, deps: EmployeeTaskDeps): Promise<TaskOutcome> {
  const since = new Date(ctx.now().getTime() - 7 * 24 * 3_600_000).toISOString();
  const review = buildWeeklyReview(await deps.runsSince(since), ctx.now());
  ctx.note("统计各岗位", "rule", true);
  const pushed = await pushStep(ctx, deps, review);
  return { status: "ok", summary: `周绩效已出；${pushed}`, detail: review.text };
}

export function createEmployeeTasks(
  deps: EmployeeTaskDeps,
): Record<Exclude<EmployeeTaskId, ServiceFinanceTaskId | ActionTaskId>, TaskImpl> {
  return {
    "analyst.collect": (ctx) => analystCollect(ctx, deps),
    "analyst.report": (ctx) => analystReport(ctx, deps),
    "analyst.patrol": (ctx) => analystPatrol(ctx, deps),
    "competitor.patrol": (ctx) => competitorPatrol(ctx, deps),
    "competitor.weekly": (ctx) => competitorWeekly(ctx, deps),
    "manager.briefing": (ctx) => managerBriefing(ctx, deps),
    "manager.weekly": (ctx) => managerWeekly(ctx, deps),
  };
}
