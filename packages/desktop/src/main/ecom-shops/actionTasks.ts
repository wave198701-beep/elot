// M5-3 数字员工第 3 步的 4 个任务：执行已批准的操作、差评回复草稿、商品体检、上新标题和草稿。
// 会动店铺的只有「执行已批准的操作」，而且只做你在审批收件箱批准过的；试用期只填好不点。
// M5-4：再加活动日历、底价巡检（都只提醒）。
import {
  type ActionTaskId,
  type AllowedItem,
  daysLeftText,
  duePromos,
  type Promo,
  type ApprovalItem,
  beijingDay,
  buildListingPrompt,
  buildReplyPrompt,
  canWriteNow,
  type ClassifyKind,
  classifyLabelText,
  cleanReply,
  findBannedWords,
  parseListingOutput,
  type Shop,
  type ShopLoginState,
  shiftDate,
  taobaoTitleWidth,
  PRODUCT_DISPLAY_NAME,
} from "@ecom/core";
import type { ApprovalStore } from "./approvalStore.js";
import type { TaskContext, TaskImpl, TaskOutcome } from "./employeeEngine.js";
import { pushStep } from "./employeeTasks.js";
import type { StoredLabel } from "./employeeStore.js";
import type { ActionRunResult } from "./shopActionRunner.js";

/** 一次最多写几条回复草稿、几个商品的标题（大模型调用比较慢）。 */
export const MAX_REPLY_DRAFTS_PER_RUN = 5;
export const MAX_LISTINGS_PER_RUN = 3;
/** 体检清单最多列几条。 */
const MAX_HEALTH_LINES = 20;
/** 未上架的商品状态。 */
const UNLISTED = /仓库|待上架|未上架|下架|草稿/;

export interface ActionTaskDeps {
  now(): Date;
  shops(): Array<{ shop: Shop; login: ShopLoginState }>;
  settings(): Promise<{
    reviewUrl: string;
    publishUrl: string;
    replyTone: string;
    allowedItems: AllowedItem[];
    promos: Promo[];
  }>;
  records(
    dataset: string,
    shopId: string,
    from: string,
    to: string,
  ): Array<{ recordKey: string; data: Record<string, unknown> }>;
  /** 一个店的商品表（没有业务日期）。 */
  products(shopId: string): Array<{ recordKey: string; data: Record<string, unknown> }>;
  labels(kind: ClassifyKind, keys: readonly string[]): Promise<Map<string, StoredLabel>>;
  approvals: Pick<
    ApprovalStore,
    "list" | "existingKeys" | "add" | "update" | "writes" | "logWrite"
  >;
  runner: { run(item: ApprovalItem, shop: Shop, click: boolean): Promise<ActionRunResult> };
  /** 写回复：本机 Claude（均衡档），没有时用小模型；都没有返回 null。 */
  write(prompt: string): Promise<string | null>;
  /** 小模型通道写一段（标题用）；都没有返回 null。 */
  complete(prompt: string): Promise<string | null>;
  push(message: {
    title: string;
    text: string;
  }): Promise<Array<{ name: string; ok: boolean; message: string }>>;
  randomId(): string;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const clip = (text: string, n: number) => (text.length > n ? `${text.slice(0, n)}…` : text);

async function managerExecute(ctx: TaskContext, deps: ActionTaskDeps): Promise<TaskOutcome> {
  const approved = (await deps.approvals.list())
    .filter((i) => i.status === "approved")
    .sort((a, b) => (a.decidedAt ?? "").localeCompare(b.decidedAt ?? ""));
  if (approved.length === 0) return { status: "ok", summary: "没有待执行的操作" };
  const click = !ctx.trial;
  const counts = { done: 0, filled: 0, failed: 0, human: 0, waiting: 0 };
  const lines: string[] = [];
  let waitReason = "";
  for (const item of approved) {
    const gate = canWriteNow(ctx.now(), await deps.approvals.writes());
    if (!gate.ok) {
      ctx.note("护栏", "rule", false, gate.reason);
      waitReason = gate.reason;
      counts.waiting +=
        approved.length - (counts.done + counts.filled + counts.failed + counts.human);
      break;
    }
    const entry = deps.shops().find((s) => s.shop.id === item.shopId);
    if (!entry) {
      await deps.approvals.update(item.id, (i) => {
        i.status = "failed";
        i.result = "店铺不存在了";
      });
      counts.failed += 1;
      continue;
    }
    await deps.approvals.update(item.id, (i) => {
      i.status = "running";
    });
    const result = await deps.runner.run(item, entry.shop, click);
    if (result.clicked) await deps.approvals.logWrite(ctx.now().toISOString());
    const status =
      result.status === "busy"
        ? "approved"
        : result.status === "needs_human"
          ? "failed"
          : result.status;
    await deps.approvals.update(item.id, (i) => {
      i.status = status;
      i.result = result.message;
      i.steps = result.steps;
      i.shots = result.shots;
      if (result.beforePrice) i.beforePrice = result.beforePrice;
      if (status !== "approved") i.finishedAt = ctx.now().toISOString();
    });
    const label = `「${entry.shop.name}」${item.title}`;
    ctx.note(label, "shop", result.status === "done" || result.status === "filled", result.message);
    if (result.status === "busy") counts.waiting += 1;
    else if (result.status === "needs_human") counts.human += 1;
    else counts[result.status] += 1;
    lines.push(`- ${label}：${result.message}`);
  }
  const parts: string[] = [];
  if (counts.done) parts.push(`做完 ${counts.done} 件`);
  if (counts.filled) parts.push(`试用期填好没点 ${counts.filled} 件`);
  if (counts.failed) parts.push(`没做成 ${counts.failed} 件`);
  if (counts.human) parts.push(`要你处理 ${counts.human} 件`);
  if (counts.waiting)
    parts.push(`还在排队 ${counts.waiting} 件${waitReason ? `（${waitReason}）` : ""}`);
  let summary = parts.join("，") || "没有做任何操作";
  if (lines.length > 0 && (counts.done || counts.failed || counts.human)) {
    const title = "已批准的操作执行结果";
    summary += `；${await pushStep(ctx, deps, { title, text: [`### ${title}`, "", ...lines].join("\n") })}`;
  }
  return {
    status: counts.human > 0 ? "needs_human" : counts.failed > 0 && !counts.done ? "failed" : "ok",
    summary,
    ...(lines.length > 0 ? { detail: lines.join("\n") } : {}),
  };
}

async function serviceReply(ctx: TaskContext, deps: ActionTaskDeps): Promise<TaskOutcome> {
  const today = beijingDay(ctx.now(), 0);
  const settings = await deps.settings();
  const rows = deps.shops().flatMap(({ shop }) =>
    deps.records("reviews", shop.id, shiftDate(today, -2), today).map((r) => ({
      shop,
      key: `${shop.id}:${r.recordKey}`,
      recordKey: r.recordKey,
      data: r.data,
    })),
  );
  const labels = await deps.labels(
    "review",
    rows.map((r) => r.key),
  );
  const existing = await deps.approvals.existingKeys();
  const todo = rows.filter(
    (r) => labels.get(r.key)?.needsReply && !existing.has(`reply:${r.key}`) && str(r.data.content),
  );
  ctx.note("找要回复的评价", "event", true, `要回复、还没写草稿的 ${todo.length} 条`);
  if (todo.length === 0) return { status: "ok", summary: "没有要回复的负面评价" };
  const drafts: ApprovalItem[] = [];
  const problems: string[] = [];
  for (const r of todo.slice(0, MAX_REPLY_DRAFTS_PER_RUN)) {
    const label = labels.get(r.key)!;
    const raw = await deps.write(
      buildReplyPrompt({
        content: str(r.data.content),
        rating: str(r.data.rating) || undefined,
        itemTitle: str(r.data.itemTitle) || undefined,
        category: classifyLabelText("review", label.label),
        tone: settings.replyTone || undefined,
      }),
    );
    if (!raw) {
      problems.push("没有可用的模型：到「模型中心」填一家的 API Key");
      break;
    }
    const cleaned = cleanReply(raw);
    if (!cleaned.ok) {
      problems.push(`「${clip(str(r.data.content), 12)}」的草稿不能用（${cleaned.reason}）`);
      continue;
    }
    drafts.push({
      id: deps.randomId(),
      kind: "review_reply",
      shopId: r.shop.id,
      shopName: r.shop.name,
      title: `回复${str(r.data.rating) || "负面评价"}${str(r.data.itemTitle) ? `（${clip(str(r.data.itemTitle), 16)}）` : ""}`,
      context: `${str(r.data.rating) ? `${str(r.data.rating)}：` : ""}${str(r.data.content)}`,
      options: [cleaned.text],
      dedupeKey: `reply:${r.key}`,
      params: {
        url: settings.reviewUrl,
        content: str(r.data.content),
        ...(str(r.data.reviewId) ? { reviewId: str(r.data.reviewId) } : {}),
      },
      createdAt: ctx.now().toISOString(),
      status: "pending",
    });
  }
  const added = await deps.approvals.add(drafts);
  ctx.note("写回复草稿", "llm", added > 0, problems.join("；") || `写了 ${added} 条`);
  if (added === 0)
    return {
      status: problems.length > 0 ? "failed" : "ok",
      summary: problems.join("；") || "没有新草稿",
    };
  const title = `有 ${added} 条差评回复草稿等你批`;
  const pushed = await pushStep(ctx, deps, {
    title,
    text: `### ${title}\n\n在${PRODUCT_DISPLAY_NAME} →「数字员工」→「审批收件箱」里看、改、批准。`,
  });
  return {
    status: "ok",
    summary: `写了 ${added} 条回复草稿，等你批${problems.length ? `；${problems.join("；")}` : ""}；${pushed}`,
  };
}

async function opsHealth(ctx: TaskContext, deps: ActionTaskDeps): Promise<TaskOutcome> {
  const lines: string[] = [];
  let checked = 0;
  for (const { shop } of deps.shops()) {
    for (const r of deps.products(shop.id)) {
      checked += 1;
      const title = str(r.data.title);
      const issues: string[] = [];
      if (title && taobaoTitleWidth(title) < 30) issues.push("标题太短");
      const banned = findBannedWords(title);
      if (banned.length > 0) issues.push(`标题有违禁词：${banned.join("、")}`);
      const stock = num(r.data.stock);
      if (stock !== undefined && stock <= 5 && !UNLISTED.test(str(r.data.status)))
        issues.push(`库存只剩 ${stock}`);
      if (num(r.data.sales) === 0 && !UNLISTED.test(str(r.data.status))) issues.push("零销量");
      if (issues.length > 0)
        lines.push(
          `- 「${shop.name}」${clip(title || str(r.data.productId), 24)}：${issues.join("，")}`,
        );
    }
  }
  ctx.note("检查商品", "rule", true, `${checked} 个商品，${lines.length} 个有问题`);
  if (checked === 0)
    return { status: "skipped", summary: "还没导入商品表（在「店铺」页导入后才能体检）" };
  if (lines.length === 0) return { status: "ok", summary: `${checked} 个商品都没发现问题` };
  const title = `商品体检：${lines.length} 个商品要看看`;
  const body = lines.slice(0, MAX_HEALTH_LINES);
  if (lines.length > MAX_HEALTH_LINES) body.push(`- ……还有 ${lines.length - MAX_HEALTH_LINES} 个`);
  const text = [`### ${title}`, "", ...body].join("\n");
  const pushed = await pushStep(ctx, deps, { title, text });
  return {
    status: "ok",
    summary: `${checked} 个商品，${lines.length} 个要看看；${pushed}`,
    detail: text,
  };
}

async function opsTitles(ctx: TaskContext, deps: ActionTaskDeps): Promise<TaskOutcome> {
  const settings = await deps.settings();
  const existing = await deps.approvals.existingKeys();
  const todo = deps
    .shops()
    .filter((s) => s.shop.platform === "taobao" || s.shop.platform === "tmall")
    .flatMap(({ shop }) =>
      deps
        .products(shop.id)
        .filter(
          (r) =>
            UNLISTED.test(str(r.data.status)) &&
            str(r.data.title) &&
            num(r.data.price) !== undefined &&
            !existing.has(`listing:${shop.id}:${r.recordKey}`),
        )
        .map((r) => ({ shop, r })),
    );
  ctx.note("找还没上架的商品", "event", true, `${todo.length} 个`);
  if (todo.length === 0)
    return { status: "ok", summary: "没有要上新的商品（商品表里状态是仓库中 / 待上架的才算）" };
  const drafts: ApprovalItem[] = [];
  const problems: string[] = [];
  for (const { shop, r } of todo.slice(0, MAX_LISTINGS_PER_RUN)) {
    const price = num(r.data.price)!;
    const raw = await deps.complete(buildListingPrompt({ title: str(r.data.title), price }));
    if (!raw) {
      problems.push("没有可用的模型：到「模型中心」填一家的 API Key");
      break;
    }
    const parsed = parseListingOutput(raw);
    if (parsed.titles.length === 0) {
      problems.push(`「${clip(str(r.data.title), 12)}」没写出能用的标题`);
      continue;
    }
    const context = [
      `原标题：${str(r.data.title)}`,
      `价格：${price.toFixed(2)} 元`,
      parsed.points.length ? `卖点：${parsed.points.join("；")}` : "",
      parsed.dropped.length ? `去掉的标题：${parsed.dropped.join("；")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    drafts.push({
      id: deps.randomId(),
      kind: "listing_draft",
      shopId: shop.id,
      shopName: shop.name,
      title: `上新草稿：${clip(str(r.data.title), 20)}`,
      context,
      options: parsed.titles,
      dedupeKey: `listing:${shop.id}:${r.recordKey}`,
      params: { url: settings.publishUrl, price: price.toFixed(2), productId: r.recordKey },
      createdAt: ctx.now().toISOString(),
      status: "pending",
    });
  }
  const added = await deps.approvals.add(drafts);
  ctx.note("写标题、查违禁词", "small_model", added > 0, problems.join("；") || `${added} 个商品`);
  if (added === 0)
    return {
      status: problems.length ? "failed" : "ok",
      summary: problems.join("；") || "没有新草稿",
    };
  const title = `有 ${added} 个上新草稿等你选标题`;
  const pushed = await pushStep(ctx, deps, {
    title,
    text: `### ${title}\n\n在${PRODUCT_DISPLAY_NAME} →「数字员工」→「审批收件箱」里选一个标题并批准；批准后只保存草稿，不发布。`,
  });
  return { status: "ok", summary: `${added} 个商品写好标题，等你选；${pushed}` };
}

async function priceCalendar(ctx: TaskContext, deps: ActionTaskDeps): Promise<TaskOutcome> {
  const { promos } = await deps.settings();
  const today = beijingDay(ctx.now(), 0);
  const { soon, past } = duePromos(promos, today);
  ctx.note("看活动日历", "rule", true, `${promos.length} 个活动，${soon.length} 个快截止`);
  if (promos.length === 0)
    return { status: "skipped", summary: "还没登记活动（在「数字员工」→「价格与活动专员」里加）" };
  if (soon.length === 0)
    return {
      status: "ok",
      summary: `没有 3 天内截止的活动${past.length ? `；${past.length} 个已过期，可以删掉` : ""}`,
    };
  const lines = soon.map(
    (p) =>
      `- ${p.name}：${p.deadline} 截止（${daysLeftText(p.deadline, today)}）${p.note ? `，${p.note}` : ""}`,
  );
  const title = `活动报名快截止：${soon.length} 个`;
  const text = [`### ${title}`, "", ...lines].join("\n");
  const pushed = await pushStep(ctx, deps, { title, text });
  return { status: "ok", summary: `${soon.length} 个活动快截止；${pushed}`, detail: text };
}

async function priceFloor(ctx: TaskContext, deps: ActionTaskDeps): Promise<TaskOutcome> {
  const { allowedItems } = await deps.settings();
  const priced = allowedItems.filter((i) => i.floor !== undefined);
  if (priced.length === 0)
    return { status: "skipped", summary: "可动商品清单里还没有设底价的商品" };
  const shops = new Map(deps.shops().map((s) => [s.shop.id, s.shop]));
  const lines: string[] = [];
  let checked = 0;
  const byShop = new Map<string, Map<string, Record<string, unknown>>>();
  for (const item of priced) {
    if (!byShop.has(item.shopId))
      byShop.set(
        item.shopId,
        new Map(
          deps.products(item.shopId).map((r) => [str(r.data.productId) || r.recordKey, r.data]),
        ),
      );
    const shopName = shops.get(item.shopId)?.name ?? "已删除的店铺";
    const row = byShop.get(item.shopId)!.get(item.itemId);
    if (!row) {
      lines.push(`- 「${shopName}」${item.title}（${item.itemId}）：商品表里找不到`);
      continue;
    }
    checked += 1;
    const price = num(row.price);
    if (price !== undefined && Math.round(price * 100) < Math.round(item.floor! * 100))
      lines.push(
        `- 「${shopName}」${item.title}：现价 ${price.toFixed(2)} 低于底价 ${item.floor!.toFixed(2)}`,
      );
  }
  ctx.note("对照底价", "rule", true, `${priced.length} 个商品，${lines.length} 个要看看`);
  if (lines.length === 0) return { status: "ok", summary: `${checked} 个商品都不低于底价` };
  const title = `底价巡检：${lines.length} 个商品要看看`;
  const text = [`### ${title}`, "", ...lines].join("\n");
  const pushed = await pushStep(ctx, deps, { title, text });
  return { status: "ok", summary: `${lines.length} 个商品要看看；${pushed}`, detail: text };
}

export function createActionTasks(deps: ActionTaskDeps): Record<ActionTaskId, TaskImpl> {
  return {
    "price.calendar": (ctx) => priceCalendar(ctx, deps),
    "price.floor": (ctx) => priceFloor(ctx, deps),
    "manager.execute": (ctx) => managerExecute(ctx, deps),
    "service.reply": (ctx) => serviceReply(ctx, deps),
    "ops.health": (ctx) => opsHealth(ctx, deps),
    "ops.titles": (ctx) => opsTitles(ctx, deps),
  };
}
