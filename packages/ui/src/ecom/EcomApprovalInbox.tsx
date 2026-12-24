// EcomPilot：值守台里的「审批收件箱」和「动手设置」（M5-3）。
// 等批的单子：看背景、改回复或选标题、批准 / 拒绝；处理过的：看结果、每一步、截图数。
// M5-4：一键全部批准（每张用默认内容）、没做成 / 过期的重新批准、点开看截图。
import type { ApprovalDecision, ApprovalView, EmployeesView, ShopsBridgeResult } from "@ecom/core";
import { canRevertPrice } from "@ecom/core";
import { useEffect, useState } from "react";
import { getEcomShopsBridge } from "./shopsBridge.js";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { Textarea } from "@/components/ui/textarea.js";
import { type ApprovalText, approvalText } from "./approvalText.js";

type Act = (work: () => Promise<ShopsBridgeResult<EmployeesView>>, done?: string) => Promise<void>;

const STATUS_CLASS: Record<ApprovalView["status"], string> = {
  pending: "text-amber-600",
  approved: "text-sky-600",
  running: "text-sky-600",
  filled: "text-amber-600",
  done: "text-emerald-600",
  failed: "text-destructive",
  rejected: "text-muted-foreground",
  expired: "text-muted-foreground",
};

export function EcomApprovalInbox({
  view,
  locale,
  pending,
  act,
  decide,
}: {
  view: EmployeesView;
  locale: string;
  pending: boolean;
  act: Act;
  decide(decision: ApprovalDecision): Promise<ShopsBridgeResult<EmployeesView>>;
}) {
  const t = approvalText(locale);
  const waiting = view.approvals.filter((a) => a.status === "pending");
  const handled = view.approvals.filter((a) => a.status !== "pending").slice(0, 20);
  return (
    <section className="rounded-xl border border-border bg-card p-4" data-testid="ecom-approvals">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-ui-base font-semibold text-foreground">{t.title}</h3>
        {waiting.length > 0 ? (
          <span className="text-ui-sm text-amber-600" data-testid="ecom-approvals-count">
            {t.pendingCount(waiting.length)}
          </span>
        ) : null}
        {waiting.length > 1 ? (
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            disabled={pending}
            onClick={() =>
              void act(async () => {
                let last: ShopsBridgeResult<EmployeesView> = { ok: false, message: t.empty };
                for (const item of waiting) {
                  last = await decide(
                    item.kind === "review_reply"
                      ? { id: item.id, decision: "approve", text: item.options[0] }
                      : { id: item.id, decision: "approve", choice: 0 },
                  );
                  if (!last.ok) break;
                }
                return last;
              }, t.approvedAll(waiting.length))
            }
            data-testid="ecom-approval-approve-all"
          >
            {t.approveAll}
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-ui-xs text-muted-foreground">{t.hint}</p>
      {waiting.length === 0 ? (
        <p className="mt-2 text-ui-sm text-muted-foreground">{t.empty}</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {waiting.map((item) => (
            <PendingItem
              key={item.id}
              item={item}
              t={t}
              pending={pending}
              onDecide={(decision, done) => void act(() => decide(decision), done)}
            />
          ))}
        </ul>
      )}
      {handled.length > 0 ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-ui-sm text-muted-foreground">{t.history}</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {handled.map((item) => (
              <HandledItem
                key={item.id}
                item={item}
                t={t}
                pending={pending}
                onRetry={() =>
                  void act(() => decide({ id: item.id, decision: "retry" }), t.approved)
                }
                onRevert={
                  canRevertPrice(item, view.approvals)
                    ? () => {
                        const bridge = getEcomShopsBridge();
                        if (bridge)
                          void act(
                            () =>
                              bridge.approvalCreate({ kind: "price_revert", approvalId: item.id }),
                            t.reverted,
                          );
                      }
                    : undefined
                }
              />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function PendingItem({
  item,
  t,
  pending,
  onDecide,
}: {
  item: ApprovalView;
  t: ApprovalText;
  pending: boolean;
  onDecide(decision: ApprovalDecision, done: string): void;
}) {
  const [text, setText] = useState(item.options[0] ?? "");
  const [choice, setChoice] = useState(0);
  const isReply = item.kind === "review_reply";
  return (
    <li className="rounded-lg border border-border p-3" data-testid={`ecom-approval-${item.id}`}>
      <p className="text-ui-sm font-medium text-foreground">
        {item.shopName} · {item.title}
      </p>
      <p className="mt-1 whitespace-pre-wrap text-ui-xs text-muted-foreground">
        {t.context}：{item.context}
      </p>
      {isReply ? (
        <div className="mt-2 flex flex-col gap-1">
          <label className="text-ui-xs font-medium" htmlFor={`ecom-approval-text-${item.id}`}>
            {t.replyLabel}
          </label>
          <Textarea
            id={`ecom-approval-text-${item.id}`}
            value={text}
            maxLength={300}
            onChange={(event) => setText(event.target.value)}
            data-testid="ecom-approval-text"
          />
        </div>
      ) : (
        <fieldset className="mt-2 flex flex-col gap-1">
          <legend className="text-ui-xs font-medium">
            {item.kind === "price_change"
              ? t.newPrice
              : item.kind === "image_upload"
                ? t.uploadImage
                : t.pickTitle}
          </legend>
          {item.options.map((option, index) => (
            <label key={option} className="flex items-center gap-2 text-ui-sm">
              <input
                type="radio"
                name={`ecom-approval-choice-${item.id}`}
                checked={choice === index}
                onChange={() => setChoice(index)}
                data-testid="ecom-approval-choice"
              />
              {option}
            </label>
          ))}
        </fieldset>
      )}
      <p className="mt-2 text-ui-xs text-muted-foreground">{t.finalStep(item.finalLabel)}</p>
      <div className="mt-2 flex gap-2">
        <Button
          size="sm"
          disabled={pending || (isReply && !text.trim())}
          onClick={() =>
            onDecide(
              isReply
                ? { id: item.id, decision: "approve", text: text.trim() }
                : { id: item.id, decision: "approve", choice },
              t.approved,
            )
          }
          data-testid="ecom-approval-approve"
        >
          {t.approve}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => onDecide({ id: item.id, decision: "reject" }, t.rejected)}
          data-testid="ecom-approval-reject"
        >
          {t.reject}
        </Button>
      </div>
    </li>
  );
}

function HandledItem({
  item,
  t,
  pending,
  onRetry,
  onRevert,
}: {
  item: ApprovalView;
  t: ApprovalText;
  pending: boolean;
  onRetry(): void;
  /** 能改回原价时才有。 */
  onRevert?(): void;
}) {
  return (
    <li className="text-ui-sm" data-testid="ecom-approval-handled">
      <span className={cn("font-medium", STATUS_CLASS[item.status])}>{item.statusText}</span>{" "}
      {item.shopName} · {item.title}
      {item.finalText ? (
        <p className="text-ui-xs text-muted-foreground">「{item.finalText}」</p>
      ) : null}
      {item.result ? (
        <p className="text-ui-xs text-muted-foreground">
          {t.result}：{item.result}
        </p>
      ) : null}
      {item.steps && item.steps.length > 0 ? (
        <ol className="ml-4 list-decimal text-ui-xs text-muted-foreground">
          {item.steps.map((step, index) => (
            <li key={index} className={step.ok ? undefined : "text-destructive"}>
              {step.label}
              {step.note ? `：${step.note}` : ""}
            </li>
          ))}
        </ol>
      ) : null}
      {item.shots && item.shots.length > 0 ? <Shots id={item.id} shots={item.shots} t={t} /> : null}
      {item.status === "failed" || item.status === "expired" ? (
        <Button
          size="sm"
          variant="outline"
          className="mt-1"
          disabled={pending}
          onClick={onRetry}
          data-testid="ecom-approval-retry"
        >
          {t.retry}
        </Button>
      ) : null}
      {onRevert && item.beforePrice ? (
        <Button
          size="sm"
          variant="outline"
          className="mt-1"
          disabled={pending}
          onClick={onRevert}
          data-testid="ecom-approval-revert"
        >
          {t.revert(item.beforePrice)}
        </Button>
      ) : null}
    </li>
  );
}

/** 截图：默认收起，点开才读图。 */
function Shots({ id, shots, t }: { id: string; shots: string[]; t: ApprovalText }) {
  const [open, setOpen] = useState(false);
  const [urls, setUrls] = useState<Array<string | null>>([]);
  useEffect(() => {
    const bridge = getEcomShopsBridge();
    if (!open || !bridge) return;
    let alive = true;
    void Promise.all(shots.map((name) => bridge.approvalShot(id, name))).then((results) => {
      if (alive) setUrls(results.map((r) => (r.ok ? r.value : null)));
    });
    return () => {
      alive = false;
    };
  }, [id, shots, open]);
  return (
    <div className="mt-1">
      <button
        type="button"
        className="text-ui-xs text-muted-foreground underline"
        onClick={() => setOpen(!open)}
        data-testid="ecom-approval-shots"
      >
        {open ? t.hideShots : t.shots(shots.length)}
      </button>
      {open ? (
        <div className="mt-1 flex flex-wrap gap-2">
          {urls.map((url, index) =>
            url ? (
              <img
                key={shots[index]}
                src={url}
                alt={shots[index]}
                className="max-h-60 rounded-lg border border-border"
              />
            ) : null,
          )}
        </div>
      ) : null}
    </div>
  );
}

/** 商品运营卡片里的发布页地址、客服卡片里的店铺语气。 */
export function DutyOptionField({
  id,
  label,
  hint,
  placeholder,
  value,
  multiline,
  locale,
  pending,
  onSave,
}: {
  id: string;
  label: string;
  hint?: string;
  placeholder?: string;
  value: string;
  multiline?: boolean;
  locale: string;
  pending: boolean;
  onSave(value: string): void;
}) {
  const t = approvalText(locale);
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <div className="mt-3 flex flex-col gap-1">
      <label className="text-ui-xs font-medium" htmlFor={id}>
        {label}
      </label>
      <div className="flex flex-wrap items-start gap-2">
        {multiline ? (
          <Textarea
            id={id}
            className="min-w-0 flex-1"
            value={draft}
            maxLength={300}
            placeholder={placeholder}
            onChange={(event) => setDraft(event.target.value)}
            data-testid={id}
          />
        ) : (
          <Input
            id={id}
            className="min-w-0 flex-1"
            value={draft}
            placeholder={placeholder}
            onChange={(event) => setDraft(event.target.value)}
            data-testid={id}
          />
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={pending || draft.trim() === value}
          onClick={() => onSave(draft.trim())}
          data-testid={`${id}-save`}
        >
          {t.save}
        </Button>
      </div>
      {hint ? <p className="text-ui-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
