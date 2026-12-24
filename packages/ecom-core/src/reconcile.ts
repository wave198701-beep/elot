// M5-2 每日对账（纯规则）：订单、结算流水、退款三方对上。
// 数据来自导入的表格（订单、结算流水、退款）；这里不碰网络和文件。
// 金额差 1 分以内算对上。

/** 对账往回看几天的订单（结算一般在确认收货后，可能晚两周）。 */
export const RECONCILE_LOOKBACK_DAYS = 30;
/** 报告里最多列几条差异。 */
export const RECONCILE_MAX_LISTED = 20;

export interface ReconcileOrder {
  orderId: string;
  createdAt: string;
  paidAmount: number;
  status?: string;
}
export interface ReconcileSettlement {
  occurredAt: string;
  orderId?: string;
  income?: number;
  expense?: number;
  bizType?: string;
}
export interface ReconcileRefund {
  refundId: string;
  orderId: string;
  amount: number;
  status?: string;
  appliedAt?: string;
}

export type ReconcileIssueKind =
  | "success_not_settled"
  | "amount_mismatch"
  | "refund_over_paid"
  | "settled_unknown_order";

export const RECONCILE_ISSUE_LABELS: Record<ReconcileIssueKind, string> = {
  success_not_settled: "交易成功但没见入账",
  amount_mismatch: "入账金额对不上",
  refund_over_paid: "退款超过实付",
  settled_unknown_order: "入账了但订单表里没有",
};

export interface ReconcileIssue {
  kind: ReconcileIssueKind;
  orderId: string;
  message: string;
}

export interface ReconcileResult {
  date: string;
  /** 这一天（按北京时间）：下单数、实付合计、入账收入、支出（服务费等）、退款申请金额。 */
  day: { orders: number; paid: number; income: number; expense: number; refunded: number };
  /** 参与对账的数据条数（看数据够不够）。 */
  coverage: { orders: number; settlements: number; refunds: number };
  issues: ReconcileIssue[];
}

const cents = (n: number) => Math.round(n * 100);
const yuan = (c: number) => (c / 100).toFixed(2);

/** 结算流水里的订单号（如支付宝的 T200P1234567890）→ 订单编号（取最后一段 10 位以上的数字）。 */
export function normalizeOrderId(raw: string | undefined): string | null {
  if (!raw) return null;
  const runs = raw.match(/\d{10,}/g);
  return runs ? runs[runs.length - 1]! : null;
}

/** 退款是不是已经退了钱（退款关闭、拒绝的不算）。 */
export function refundCounts(status: string | undefined): boolean {
  if (!status) return true;
  return !/关闭|拒绝|撤销|取消/.test(status);
}

export function reconcile(input: {
  date: string;
  orders: readonly ReconcileOrder[];
  settlements: readonly ReconcileSettlement[];
  refunds: readonly ReconcileRefund[];
}): ReconcileResult {
  const { date } = input;
  const day = { orders: 0, paid: 0, income: 0, expense: 0, refunded: 0 };
  const orders = new Map<string, ReconcileOrder>();
  for (const o of input.orders) {
    orders.set(normalizeOrderId(o.orderId) ?? o.orderId, o);
    if (o.createdAt.slice(0, 10) === date) {
      day.orders += 1;
      day.paid += cents(o.paidAmount);
    }
  }
  const income = new Map<string, number>();
  const settledUnknown = new Map<string, number>();
  for (const s of input.settlements) {
    if (s.occurredAt.slice(0, 10) === date) {
      day.income += cents(s.income ?? 0);
      day.expense += cents(s.expense ?? 0);
    }
    const id = normalizeOrderId(s.orderId);
    if (!id || !s.income) continue;
    income.set(id, (income.get(id) ?? 0) + cents(s.income));
  }
  const refunded = new Map<string, number>();
  for (const r of input.refunds) {
    if (!refundCounts(r.status)) continue;
    if (r.appliedAt?.slice(0, 10) === date) day.refunded += cents(r.amount);
    const id = normalizeOrderId(r.orderId) ?? r.orderId;
    refunded.set(id, (refunded.get(id) ?? 0) + cents(r.amount));
  }

  const issues: ReconcileIssue[] = [];
  for (const [id, o] of orders) {
    const paid = cents(o.paidAmount);
    const back = refunded.get(id) ?? 0;
    const got = income.get(id);
    if (back > paid) {
      issues.push({
        kind: "refund_over_paid",
        orderId: id,
        message: `实付 ${yuan(paid)} 元，退款 ${yuan(back)} 元`,
      });
    }
    if (got === undefined) {
      if (o.status && /交易成功/.test(o.status) && back < paid)
        issues.push({
          kind: "success_not_settled",
          orderId: id,
          message: `实付 ${yuan(paid)} 元，结算流水里没找到`,
        });
      continue;
    }
    const expected = Math.max(0, paid - back);
    if (Math.abs(got - expected) > 1)
      issues.push({
        kind: "amount_mismatch",
        orderId: id,
        message: `应入账 ${yuan(expected)} 元（实付 ${yuan(paid)} − 退款 ${yuan(back)}），实际入账 ${yuan(got)} 元`,
      });
  }
  for (const [id, got] of income) if (!orders.has(id)) settledUnknown.set(id, got);
  for (const [id, got] of settledUnknown)
    issues.push({
      kind: "settled_unknown_order",
      orderId: id,
      message: `入账 ${yuan(got)} 元；可能是更早的订单，或订单表没导全`,
    });

  return {
    date,
    day: {
      orders: day.orders,
      paid: day.paid / 100,
      income: day.income / 100,
      expense: day.expense / 100,
      refunded: day.refunded / 100,
    },
    coverage: {
      orders: input.orders.length,
      settlements: input.settlements.length,
      refunds: input.refunds.length,
    },
    issues,
  };
}

/** 对账结果 → 推送和值守台用的 Markdown。 */
export function renderReconcile(result: ReconcileResult, shopName: string): string {
  const d = result.day;
  const lines = [
    `#### ${shopName} · ${result.date} 对账`,
    "",
    `- 下单 ${d.orders} 笔，实付 ${d.paid.toFixed(2)} 元`,
    `- 入账收入 ${d.income.toFixed(2)} 元，支出（服务费等）${d.expense.toFixed(2)} 元，到手 ${(d.income - d.expense).toFixed(2)} 元`,
    `- 退款申请 ${d.refunded.toFixed(2)} 元`,
  ];
  if (result.issues.length === 0) {
    lines.push("", `近 ${RECONCILE_LOOKBACK_DAYS} 天的订单和入账都对上了。`);
  } else {
    const counts = new Map<ReconcileIssueKind, number>();
    for (const i of result.issues) counts.set(i.kind, (counts.get(i.kind) ?? 0) + 1);
    lines.push(
      "",
      `**差异 ${result.issues.length} 条**：${[...counts]
        .map(([kind, n]) => `${RECONCILE_ISSUE_LABELS[kind]} ${n}`)
        .join("，")}`,
    );
    for (const i of result.issues.slice(0, RECONCILE_MAX_LISTED))
      lines.push(`- ${RECONCILE_ISSUE_LABELS[i.kind]}：订单 ${i.orderId}，${i.message}`);
    if (result.issues.length > RECONCILE_MAX_LISTED)
      lines.push(`- ……还有 ${result.issues.length - RECONCILE_MAX_LISTED} 条`);
  }
  lines.push(
    "",
    `数据：订单 ${result.coverage.orders} 条、结算流水 ${result.coverage.settlements} 条、退款 ${result.coverage.refunds} 条（来自导入的表格）`,
  );
  return lines.join("\n");
}
