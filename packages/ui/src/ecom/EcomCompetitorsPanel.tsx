// EcomPilot：「店铺」页里的「竞品」标签（M2-7）。关注竞品商品，看最近 30 天的价格、销量变化。
// 数据来自店铺窗口里采集的商品页 / 搜索页；这里不会自己去打开或抓取网页。
import type { CompetitorSummary } from "@ecom/core";
import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import type { Text } from "./shopsText.js";
import { useEcomShops } from "./useEcomShops.js";

type Group = { shopId: string; shop: string; items: CompetitorSummary[] };

export function EcomCompetitorsPanel({ t }: { t: Text }) {
  const bridge = getEcomShopsBridge();
  const { items: shops } = useEcomShops();
  const [groups, setGroups] = useState<Group[]>([]);
  const [shopId, setShopId] = useState<string>("");
  const [item, setItem] = useState("");
  const [label, setLabel] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  const reload = useCallback(async () => {
    if (!bridge) return;
    const result = await bridge.competitorList();
    if (result.ok) setGroups(result.value);
  }, [bridge]);
  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    if (!shopId && shops && shops[0]) setShopId(shops[0].shop.id);
  }, [shops, shopId]);

  if (!bridge) return <p className="text-ui-sm text-muted-foreground">{t.unavailable}</p>;
  if (shops && shops.length === 0)
    return <p className="text-ui-sm text-muted-foreground">{t.competitorNoShop}</p>;

  const act = async (
    work: () => Promise<{ ok: true; value: unknown } | { ok: false; message: string }>,
    done: string,
  ) => {
    setPending(true);
    setMessage(null);
    try {
      const result = await work();
      setMessage(result.ok ? { ok: true, text: done } : { ok: false, text: result.message });
      if (result.ok) await reload();
      return result.ok;
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="ecom-competitors">
      <section className="rounded-xl border border-border bg-card p-4">
        <h3 className="text-ui-base font-semibold text-foreground">{t.competitorAddTitle}</h3>
        <p className="mt-1 text-ui-xs text-muted-foreground">{t.competitorHint}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Select value={shopId} onValueChange={setShopId}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder={t.competitorShop} />
            </SelectTrigger>
            <SelectContent>
              {(shops ?? []).map((s) => (
                <SelectItem key={s.shop.id} value={s.shop.id}>
                  {s.shop.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            className="min-w-60 flex-1"
            placeholder={t.competitorItem}
            value={item}
            onChange={(event) => setItem(event.target.value)}
            data-testid="ecom-competitor-item"
          />
          <Input
            className="w-40"
            placeholder={t.competitorLabel}
            maxLength={40}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
          <Button
            size="lg"
            disabled={pending || !shopId || item.trim() === ""}
            onClick={() =>
              void act(() => bridge.competitorAdd({ shopId, item, label }), t.competitorAdded).then(
                (ok) => {
                  if (ok) {
                    setItem("");
                    setLabel("");
                  }
                },
              )
            }
            data-testid="ecom-competitor-add"
          >
            {t.competitorAdd}
          </Button>
        </div>
        {message ? (
          <p
            role={message.ok ? "status" : "alert"}
            className={cn(
              "mt-2 text-ui-sm",
              message.ok ? "text-muted-foreground" : "text-destructive",
            )}
            data-testid="ecom-competitor-message"
          >
            {message.text}
          </p>
        ) : null}
      </section>

      {groups.every((g) => g.items.length === 0) ? (
        <p className="text-ui-sm text-muted-foreground">{t.competitorEmpty}</p>
      ) : (
        groups
          .filter((g) => g.items.length > 0)
          .map((group) => (
            <section key={group.shopId} className="rounded-xl border border-border bg-card p-4">
              <h3 className="text-ui-base font-semibold text-foreground">{group.shop}</h3>
              <ul className="mt-2 flex flex-col gap-2">
                {group.items.map((c) => (
                  <li
                    key={c.itemId}
                    className="flex items-start gap-2 text-ui-sm"
                    data-testid="ecom-competitor-row"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-medium">{c.label || c.title || c.itemId}</span>
                        <span className="text-ui-xs text-muted-foreground">{c.itemId}</span>
                        {c.latestPrice !== null ? <span>{c.latestPrice} 元</span> : null}
                        {c.priceChangePct !== null ? (
                          <span
                            className={
                              c.priceChangePct < 0 ? "text-destructive" : "text-muted-foreground"
                            }
                          >
                            {c.priceChangePct > 0 ? "+" : ""}
                            {c.priceChangePct}%
                          </span>
                        ) : null}
                        {c.stale ? (
                          <span className="text-ui-xs text-amber-600">{t.competitorStale}</span>
                        ) : null}
                      </div>
                      <p className="text-ui-xs text-muted-foreground">{c.summary}</p>
                    </div>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t.competitorRemove}
                      disabled={pending}
                      onClick={() =>
                        void act(
                          () => bridge.competitorRemove(group.shopId, c.itemId),
                          t.competitorRemoved,
                        )
                      }
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))
      )}
    </div>
  );
}
