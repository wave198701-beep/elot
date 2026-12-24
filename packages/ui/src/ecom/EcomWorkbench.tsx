// EcomPilot：首页电商工作台。上方按场景切换分组，下方一行任务卡；点卡片把提示词填进输入框（不自动发送）。
// 只占一行卡片的高度，首页在 1366×768 这类小屏上也不用滚动就能看到。
import { ArrowUpRight, Headset, ImageIcon, Receipt, TrendingUp, X } from "lucide-react";
import { type ComponentType, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { resolveDraftSuggestedPromptText } from "@/v4/draftSuggestedPromptItems.js";
import type { EcomWorkbench as EcomWorkbenchData, EcomWorkbenchItem } from "./workbenchTypes.js";

const GROUP_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  receipt: Receipt,
  image: ImageIcon,
  trending: TrendingUp,
  headset: Headset,
};

export function EcomWorkbench({
  data,
  locale,
  onSelect,
  onClose,
  disabled = false,
  className,
}: {
  data: EcomWorkbenchData;
  locale: string;
  onSelect: (item: EcomWorkbenchItem) => void;
  onClose?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const [activeGroupId, setActiveGroupId] = useState(data.groups[0]?.id);
  const activeGroup = data.groups.find((g) => g.id === activeGroupId) ?? data.groups[0];
  const text = (value: EcomWorkbenchItem["label"]) =>
    resolveDraftSuggestedPromptText(value, locale);
  if (!activeGroup) return null;
  return (
    <section
      data-ecom-workbench="true"
      aria-label={text(data.title)}
      className={cn("w-full", className)}
    >
      <div className="mb-2 flex items-center gap-1">
        <div
          role="tablist"
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto scrollbar-hide"
        >
          {data.groups.map((group) => {
            const Icon = GROUP_ICONS[group.icon] ?? Receipt;
            const active = group.id === activeGroup.id;
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-ecom-workbench-group={group.id}
                onClick={() => setActiveGroupId(group.id)}
                className={cn(
                  "flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-ui-sm transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ecom-accent-ring)]",
                  active
                    ? "bg-[var(--ecom-accent-soft)] text-[var(--ecom-accent-strong)]"
                    : "text-foreground-subtle hover:bg-hover hover:text-foreground",
                )}
              >
                <Icon className="size-3.5" />
                {text(group.title)}
              </button>
            );
          })}
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            disabled={disabled}
            aria-label={locale.startsWith("zh") ? "收起工作台" : "Hide workbench"}
            className="flex size-7 shrink-0 items-center justify-center rounded-lg text-foreground-subtlest transition-colors hover:bg-hover hover:text-foreground disabled:opacity-50"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>
      <ul role="tabpanel" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {activeGroup.items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              disabled={disabled}
              data-ecom-workbench-item={item.id}
              onClick={() => onSelect(item)}
              className={cn(
                "group flex h-full w-full flex-col items-start gap-1 rounded-xl border border-border bg-card px-3 py-2.5 text-left shadow-[var(--ecom-card-shadow)] transition-colors",
                "hover:border-[var(--ecom-accent-ring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ecom-accent-ring)]",
                "disabled:cursor-default disabled:opacity-60",
              )}
            >
              <span className="flex w-full items-center gap-1">
                <span className="min-w-0 flex-1 truncate text-ui-caption font-medium text-foreground">
                  {text(item.label)}
                </span>
                <ArrowUpRight className="size-3.5 shrink-0 text-foreground-subtlest transition-colors group-hover:text-[var(--ecom-accent)]" />
              </span>
              <span className="line-clamp-2 text-ui-sm text-foreground-subtlest">
                {text(item.hint)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
