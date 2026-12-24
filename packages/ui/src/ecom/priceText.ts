// EcomPilot：值守台「价格与活动专员」「美工设计」卡片（M5-4）的界面文字。
const ZH = {
  allowedTitle: "可动商品清单",
  allowedHint:
    "只有清单里的商品能改价、传图。设了底价的才能改价，改价不会低于底价，一次最多涨 / 降 10%。",
  allowedEmpty: "清单是空的：先加商品。",
  shop: "店铺",
  itemId: "商品编号",
  itemIdPlaceholder: "商品链接里 id= 后面的数字",
  itemTitle: "叫什么（自己认得就行）",
  floor: "底价（元，不填 = 不能改价）",
  add: "加进清单",
  remove: "移出",
  floorText: (v: string) => `底价 ${v} 元`,
  noFloor: "没设底价，只能传图",
  added: "已加进清单",
  priceTitle: "填改价单",
  pickItem: "选商品",
  newPrice: "新价格（元）",
  submitPrice: "放进审批收件箱",
  requested: "已放进审批收件箱，批准后才会去改",
  promoTitle: "活动日历",
  promoHint: "登记要报名的活动，截止前 3 天内每天 09:30 提醒（「活动日历」任务上岗后）。",
  promoEmpty: "还没登记活动。",
  promoName: "活动名",
  promoDeadline: "报名截止",
  promoNote: "备注（要准备什么）",
  promoAdd: "登记",
  promoSaved: "活动已登记",
  uploadTitle: "传图到商品",
  uploadHint: "从「主图·详情」最近出的图里选一张，放进商品主图区的空图片位（不覆盖原图）。",
  noImages: "还没有出过图：先到「主图·详情」出图。",
  pickImage: "选图",
  submitUpload: "放进审批收件箱",
  noShops: "还没有淘宝或天猫店铺。",
};

export type PriceText = typeof ZH;

const EN: PriceText = {
  allowedTitle: "Editable items",
  allowedHint:
    "Only items on this list can have prices changed or images uploaded. Price changes need a floor price, never go below it and move at most 10% at a time.",
  allowedEmpty: "The list is empty: add items first.",
  shop: "Shop",
  itemId: "Item ID",
  itemIdPlaceholder: "The digits after id= in the item link",
  itemTitle: "Name (for you)",
  floor: "Floor price (empty = no price changes)",
  add: "Add",
  remove: "Remove",
  floorText: (v: string) => `floor ${v}`,
  noFloor: "no floor, images only",
  added: "Added",
  priceTitle: "Price change",
  pickItem: "Item",
  newPrice: "New price",
  submitPrice: "Send to inbox",
  requested: "Sent to the approval inbox; nothing changes until you approve",
  promoTitle: "Campaign calendar",
  promoHint:
    "Reminders start 3 days before the deadline, daily at 09:30 (when the task is on duty).",
  promoEmpty: "No campaigns yet.",
  promoName: "Campaign",
  promoDeadline: "Deadline",
  promoNote: "Note",
  promoAdd: "Add",
  promoSaved: "Campaign added",
  uploadTitle: "Upload image to item",
  uploadHint:
    "Pick a recent image from Images & Detail; it goes into an empty main image slot (never replaces).",
  noImages: "No images yet: generate some in Images & Detail first.",
  pickImage: "Image",
  submitUpload: "Send to inbox",
  noShops: "No Taobao or Tmall shops yet.",
};

export function priceText(locale: string): PriceText {
  return locale.toLowerCase().startsWith("zh") ? ZH : EN;
}
