// EcomPilot：值守台里「价格与活动专员」「美工设计」卡片的表单（M5-4）：可动商品清单、改价单、活动日历、传图单。
// 改价单、传图单只是放进审批收件箱；主进程先查护栏（清单、底价、±10%、图片位置和大小），批准后才会去店铺窗口做。
import type { EmployeesView, ShopListItem, ShopsBridgeResult, VisualJob } from "@ecom/core";
import { useEffect, useState } from "react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { type PriceText, priceText } from "./priceText.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import { useVisualImage } from "./visualShared.js";

type Act = (work: () => Promise<ShopsBridgeResult<EmployeesView>>, done?: string) => Promise<void>;

const selectClass =
  "h-8 rounded-lg border border-border bg-background px-2 text-ui-sm text-foreground";

function useTaobaoShops(): ShopListItem[] {
  const bridge = getEcomShopsBridge();
  const [shops, setShops] = useState<ShopListItem[]>([]);
  useEffect(() => {
    if (!bridge) return;
    void bridge.list().then((result) => {
      if (result.ok)
        setShops(
          result.value.filter((s) => s.shop.platform === "taobao" || s.shop.platform === "tmall"),
        );
    });
  }, [bridge]);
  return shops;
}

const itemKey = (i: { shopId: string; itemId: string }) => `${i.shopId}:${i.itemId}`;

export function PriceCard({
  view,
  locale,
  pending,
  act,
}: {
  view: EmployeesView;
  locale: string;
  pending: boolean;
  act: Act;
}) {
  const t = priceText(locale);
  const bridge = getEcomShopsBridge();
  const shops = useTaobaoShops();
  if (!bridge) return null;
  const shopName = (id: string) => shops.find((s) => s.shop.id === id)?.shop.name ?? id;
  return (
    <div className="mt-3 flex flex-col gap-4" data-testid="ecom-price-card">
      <AllowedItems
        view={view}
        t={t}
        shops={shops}
        shopName={shopName}
        pending={pending}
        act={act}
      />
      <PriceForm view={view} t={t} shopName={shopName} pending={pending} act={act} />
      <Promos view={view} t={t} pending={pending} act={act} />
    </div>
  );
}

function AllowedItems({
  view,
  t,
  shops,
  shopName,
  pending,
  act,
}: {
  view: EmployeesView;
  t: PriceText;
  shops: ShopListItem[];
  shopName(id: string): string;
  pending: boolean;
  act: Act;
}) {
  const bridge = getEcomShopsBridge()!;
  const [shopId, setShopId] = useState("");
  const [itemId, setItemId] = useState("");
  const [title, setTitle] = useState("");
  const [floor, setFloor] = useState("");
  const shop = shopId || shops[0]?.shop.id || "";
  const add = () =>
    void act(
      () =>
        bridge.allowedItemSave({
          shopId: shop,
          itemId: itemId.trim(),
          title: title.trim(),
          ...(floor.trim() ? { floor: Number(floor) } : {}),
        }),
      t.added,
    ).then(() => {
      setItemId("");
      setTitle("");
      setFloor("");
    });
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-ui-sm font-semibold text-foreground">{t.allowedTitle}</h4>
      <p className="text-ui-xs text-muted-foreground">{t.allowedHint}</p>
      {view.allowedItems.length === 0 ? (
        <p className="text-ui-sm text-muted-foreground">{t.allowedEmpty}</p>
      ) : (
        <ul className="flex flex-col gap-1" data-testid="ecom-allowed-items">
          {view.allowedItems.map((item) => (
            <li key={itemKey(item)} className="flex flex-wrap items-center gap-2 text-ui-sm">
              <span className="font-medium">{item.title}</span>
              <span className="text-muted-foreground">
                {shopName(item.shopId)} · {item.itemId} ·{" "}
                {item.floor !== undefined ? t.floorText(item.floor.toFixed(2)) : t.noFloor}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => void act(() => bridge.allowedItemRemove(item.shopId, item.itemId))}
              >
                {t.remove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {shops.length === 0 ? (
        <p className="text-ui-xs text-muted-foreground">{t.noShops}</p>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-ui-xs">
            {t.shop}
            <select
              className={selectClass}
              value={shop}
              onChange={(e) => setShopId(e.target.value)}
            >
              {shops.map((s) => (
                <option key={s.shop.id} value={s.shop.id}>
                  {s.shop.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-ui-xs">
            {t.itemId}
            <Input
              className="w-44"
              value={itemId}
              placeholder={t.itemIdPlaceholder}
              onChange={(e) => setItemId(e.target.value)}
              data-testid="ecom-allowed-item-id"
            />
          </label>
          <label className="flex flex-col gap-1 text-ui-xs">
            {t.itemTitle}
            <Input
              className="w-40"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="ecom-allowed-item-title"
            />
          </label>
          <label className="flex flex-col gap-1 text-ui-xs">
            {t.floor}
            <Input
              className="w-28"
              inputMode="decimal"
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
              data-testid="ecom-allowed-item-floor"
            />
          </label>
          <Button
            size="sm"
            disabled={pending || !itemId.trim() || !title.trim()}
            onClick={add}
            data-testid="ecom-allowed-item-add"
          >
            {t.add}
          </Button>
        </div>
      )}
    </div>
  );
}

function PriceForm({
  view,
  t,
  shopName,
  pending,
  act,
}: {
  view: EmployeesView;
  t: PriceText;
  shopName(id: string): string;
  pending: boolean;
  act: Act;
}) {
  const bridge = getEcomShopsBridge()!;
  const items = view.allowedItems.filter((i) => i.floor !== undefined);
  const [key, setKey] = useState("");
  const [price, setPrice] = useState("");
  if (items.length === 0) return null;
  const selected = items.find((i) => itemKey(i) === key) ?? items[0]!;
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-ui-sm font-semibold text-foreground">{t.priceTitle}</h4>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-ui-xs">
          {t.pickItem}
          <select
            className={selectClass}
            value={itemKey(selected)}
            onChange={(e) => setKey(e.target.value)}
            data-testid="ecom-price-item"
          >
            {items.map((i) => (
              <option key={itemKey(i)} value={itemKey(i)}>
                {i.title}（{shopName(i.shopId)}）
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-ui-xs">
          {t.newPrice}
          <Input
            className="w-28"
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            data-testid="ecom-price-new"
          />
        </label>
        <Button
          size="sm"
          disabled={pending || !(Number(price) > 0)}
          onClick={() =>
            void act(
              () =>
                bridge.approvalCreate({
                  kind: "price_change",
                  shopId: selected.shopId,
                  itemId: selected.itemId,
                  price: Number(price),
                }),
              t.requested,
            ).then(() => setPrice(""))
          }
          data-testid="ecom-price-submit"
        >
          {t.submitPrice}
        </Button>
      </div>
    </div>
  );
}

function Promos({
  view,
  t,
  pending,
  act,
}: {
  view: EmployeesView;
  t: PriceText;
  pending: boolean;
  act: Act;
}) {
  const bridge = getEcomShopsBridge()!;
  const [name, setName] = useState("");
  const [deadline, setDeadline] = useState("");
  const [note, setNote] = useState("");
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-ui-sm font-semibold text-foreground">{t.promoTitle}</h4>
      <p className="text-ui-xs text-muted-foreground">{t.promoHint}</p>
      {view.promos.length === 0 ? (
        <p className="text-ui-sm text-muted-foreground">{t.promoEmpty}</p>
      ) : (
        <ul className="flex flex-col gap-1" data-testid="ecom-promos">
          {view.promos.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 text-ui-sm">
              <span className="font-medium">{p.name}</span>
              <span className="text-muted-foreground">
                {p.deadline}
                {p.note ? ` · ${p.note}` : ""}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => void act(() => bridge.promoRemove(p.id))}
              >
                {t.remove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-ui-xs">
          {t.promoName}
          <Input className="w-36" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-ui-xs">
          {t.promoDeadline}
          <Input
            type="date"
            className="w-40"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-ui-xs">
          {t.promoNote}
          <Input className="w-48" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <Button
          size="sm"
          disabled={pending || !name.trim() || !deadline}
          onClick={() =>
            void act(
              () =>
                bridge.promoSave({
                  id: `promo-${Date.now().toString(36)}`,
                  name: name.trim(),
                  deadline,
                  note: note.trim(),
                }),
              t.promoSaved,
            ).then(() => {
              setName("");
              setDeadline("");
              setNote("");
            })
          }
        >
          {t.promoAdd}
        </Button>
      </div>
    </div>
  );
}

/** 最近出的主图（成功的、jpg / png），最多 24 张。 */
function useRecentImages(): string[] {
  const bridge = getEcomShopsBridge();
  const [files, setFiles] = useState<string[]>([]);
  useEffect(() => {
    if (!bridge) return;
    void bridge.visualJobs().then((result) => {
      if (!result.ok) return;
      const jobs: VisualJob[] = result.value.jobs;
      setFiles(
        jobs
          .filter((j) => j.kind === "main_image" && j.outputs.length > 0)
          .flatMap((j) => j.outputs)
          .filter((f) => /\.(png|jpe?g)$/i.test(f))
          .slice(0, 24),
      );
    });
  }, [bridge]);
  return files;
}

export function DesignCard({
  view,
  locale,
  pending,
  act,
}: {
  view: EmployeesView;
  locale: string;
  pending: boolean;
  act: Act;
}) {
  const t = priceText(locale);
  const bridge = getEcomShopsBridge();
  const files = useRecentImages();
  const [key, setKey] = useState("");
  const [file, setFile] = useState<string | null>(null);
  if (!bridge) return null;
  const items = view.allowedItems;
  const selected = items.find((i) => itemKey(i) === key) ?? items[0];
  return (
    <div className="mt-3 flex flex-col gap-2" data-testid="ecom-design-card">
      <h4 className="text-ui-sm font-semibold text-foreground">{t.uploadTitle}</h4>
      <p className="text-ui-xs text-muted-foreground">{t.uploadHint}</p>
      {items.length === 0 ? (
        <p className="text-ui-sm text-muted-foreground">{t.allowedEmpty}</p>
      ) : files.length === 0 ? (
        <p className="text-ui-sm text-muted-foreground">{t.noImages}</p>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-ui-xs">
            {t.pickItem}
            <select
              className={cn(selectClass, "w-fit")}
              value={selected ? itemKey(selected) : ""}
              onChange={(e) => setKey(e.target.value)}
            >
              {items.map((i) => (
                <option key={itemKey(i)} value={itemKey(i)}>
                  {i.title}
                </option>
              ))}
            </select>
          </label>
          <span className="text-ui-xs">{t.pickImage}</span>
          <div className="flex flex-wrap gap-2" data-testid="ecom-upload-images">
            {files.map((f) => (
              <Thumb key={f} file={f} selected={f === file} onPick={() => setFile(f)} />
            ))}
          </div>
          <Button
            size="sm"
            className="w-fit"
            disabled={pending || !file || !selected}
            onClick={() =>
              selected && file
                ? void act(
                    () =>
                      bridge.approvalCreate({
                        kind: "image_upload",
                        shopId: selected.shopId,
                        itemId: selected.itemId,
                        file,
                      }),
                    t.requested,
                  ).then(() => setFile(null))
                : undefined
            }
            data-testid="ecom-upload-submit"
          >
            {t.submitUpload}
          </Button>
        </>
      )}
    </div>
  );
}

function Thumb({ file, selected, onPick }: { file: string; selected: boolean; onPick(): void }) {
  const url = useVisualImage(file);
  return (
    <button
      type="button"
      onClick={onPick}
      className={cn(
        "h-20 w-20 overflow-hidden rounded-lg border",
        selected ? "border-primary ring-2 ring-primary" : "border-border",
      )}
      aria-pressed={selected}
    >
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : null}
    </button>
  );
}
