// M5-4 人在值守台填的改价单、传图单：查护栏（可动商品清单、底价、一次最多 ±10%、图片只能是出图目录里的 jpg / png、
// 不超过 3MB），过了就做成一张等批的审批单。同一个商品同一种操作还有没做完的单子时不再收。
// 1.0-B ④：「改回原价」按做过的改价单再出一张改价单，护栏和批准都和普通改价一样。
import { basename } from "node:path";
import {
  type ApprovalItem,
  canRevertPrice,
  checkPriceChange,
  checkUploadFile,
  type EmployeeSettings,
  type ItemActionRequest,
  itemEditUrl,
  MAX_PRICE_CHANGE_PCT,
  type Shop,
} from "@ecom/core";

/** 给人看的输入错误（原样显示在界面上）。 */
export class EmployeesInputError extends Error {}

const OPEN_STATUSES = new Set(["pending", "approved", "running"]);

/** 「改回原价」换算成改价：改前价当新价格，上次改成的价格当现价（商品表可能还是旧价，不用它）。 */
export function priceRevertRequest(
  approvalId: string,
  existing: readonly ApprovalItem[],
): { request: ItemActionRequest; currentPrice: number } {
  const source = existing.find((a) => a.id === approvalId);
  if (!source) throw new EmployeesInputError("找不到这张审批单");
  if (!canRevertPrice(source, existing))
    throw new EmployeesInputError("这张单子不能改回原价：没记下改前价格，或者之后又改过价");
  return {
    request: {
      kind: "price_change",
      shopId: source.shopId,
      itemId: source.params.itemId ?? "",
      price: Number(source.beforePrice),
    },
    currentPrice: Number(source.params.price),
  };
}

export function buildActionApproval(input: {
  request: ItemActionRequest;
  /** 这是「改回原价」的单子（只影响标题）。 */
  revert?: boolean;
  settings: EmployeeSettings;
  shop: Shop | undefined;
  /** 商品表里这个商品的现价（没导入时 undefined）。 */
  currentPrice: number | undefined;
  /** 现有审批单（查有没有没做完的同类单子）。 */
  existing: readonly ApprovalItem[];
  /** 出图目录里的绝对路径和大小；不在出图目录里为 null。 */
  file?: { path: string; size: number } | null;
  now: Date;
  randomId(): string;
}): ApprovalItem {
  const { request, settings, shop } = input;
  if (!shop) throw new EmployeesInputError("店铺不存在");
  if (shop.platform !== "taobao" && shop.platform !== "tmall")
    throw new EmployeesInputError("现在只支持淘宝、天猫店铺");
  const allowed = settings.allowedItems.find(
    (i) => i.shopId === request.shopId && i.itemId === request.itemId,
  );
  if (!allowed) throw new EmployeesInputError("这个商品不在可动商品清单里，先把它加进清单");
  const busy = input.existing.find(
    (a) =>
      a.kind === request.kind &&
      a.shopId === request.shopId &&
      a.params.itemId === request.itemId &&
      OPEN_STATUSES.has(a.status),
  );
  if (busy) throw new EmployeesInputError("这个商品还有一张同类的单子没做完，先处理那张");
  const base = {
    id: input.randomId(),
    shopId: shop.id,
    shopName: shop.name,
    createdAt: input.now.toISOString(),
    status: "pending" as const,
  };
  const url = itemEditUrl(settings.itemEditUrl, request.itemId);

  if (request.kind === "price_change") {
    const check = checkPriceChange({
      item: allowed,
      next: request.price,
      current: input.currentPrice,
    });
    if (!check.ok) throw new EmployeesInputError(check.reason);
    const price = request.price.toFixed(2);
    return {
      ...base,
      kind: "price_change",
      title: `${input.revert ? "改回原价" : "改价"}：${allowed.title}`,
      context: [
        `改前：${input.currentPrice !== undefined ? input.currentPrice.toFixed(2) : "商品表里没有，以页面上的为准"} 元`,
        `改后：${price} 元`,
        `底价：${allowed.floor!.toFixed(2)} 元；一次最多 ±${MAX_PRICE_CHANGE_PCT}%，执行时用页面上的现价再查一次`,
      ].join("\n"),
      options: [price],
      dedupeKey: `price:${shop.id}:${request.itemId}:${base.id}`,
      params: { url, itemId: request.itemId, price },
    };
  }

  const file = input.file;
  if (!file) throw new EmployeesInputError("只能传「主图·详情」里出的图");
  const bad = checkUploadFile({ name: file.path, size: file.size });
  if (bad) throw new EmployeesInputError(bad);
  return {
    ...base,
    kind: "image_upload",
    title: `传图：${allowed.title}`,
    context: `放进「${allowed.title}」主图区的空图片位，不覆盖原图。\n图片：${basename(file.path)}（${(file.size / 1024).toFixed(0)} KB）`,
    options: [basename(file.path)],
    dedupeKey: `image:${shop.id}:${request.itemId}:${base.id}`,
    params: { url, itemId: request.itemId, file: file.path },
  };
}
