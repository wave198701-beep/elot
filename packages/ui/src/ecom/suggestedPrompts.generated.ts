// 由 branding/scripts/apply-brand.mjs 根据 branding/brand.json 生成，不要手改。
import type { DraftSuggestedPromptItem } from "@/v4/draftSuggestedPromptItems.js";

export const ECOM_SUGGESTED_PROMPTS: readonly DraftSuggestedPromptItem[] = [
  {
    "id": "ecom-shop-weekly",
    "label": {
      "cn": "看看店铺最近 7 天的经营数据",
      "en": "Review my shop's last 7 days"
    },
    "prompt": {
      "cn": "用电商工具查一下我店铺最近 7 天的每日指标（访客数、支付金额、转化率），整理成表格，指出变化最大的一天并分析可能的原因。每个数字都标明来源；如果还没有数据，告诉我怎么从后台导出表格并导入到「店铺」页面。",
      "en": "Use the shop tools to look up my shop's daily metrics for the last 7 days (visitors, paid amount, conversion rate), put them in a table, point out the day with the biggest change and possible reasons. Cite the source of every number; if there is no data yet, tell me how to export a table from the seller backend and import it on the Shops page."
    }
  },
  {
    "id": "ecom-order-summary",
    "label": {
      "cn": "汇总已导入的订单",
      "en": "Summarize imported orders"
    },
    "prompt": {
      "cn": "用电商工具查我已导入的订单，按天汇总单数和实付金额，列出金额最高的 5 天。每个数字标明来自哪个文件；如果还没有订单数据，告诉我从后台导出订单后怎么拖到「店铺」页面导入。",
      "en": "Use the shop tools to look up my imported orders, summarize order count and paid amount by day, and list the top 5 days by amount. Cite which file each number comes from; if there are no orders yet, tell me how to export them from the seller backend and drop them onto the Shops page."
    }
  },
  {
    "id": "ecom-merge-orders",
    "label": {
      "cn": "把订单 Excel 合并成对账表",
      "en": "Merge order spreadsheets into a reconciliation sheet"
    },
    "prompt": {
      "cn": "把这个文件夹里的订单 Excel 合并成一张对账表，按店铺汇总金额和数量。先用两三个文件试跑，把结果给我看，确认后再处理全部文件。",
      "en": "Merge the order spreadsheets in this folder into one reconciliation sheet, summarizing amount and quantity by store. Try it on two or three files first and show me the result before processing all files."
    }
  },
  {
    "id": "ecom-resize-images",
    "label": {
      "cn": "商品图统一改成 800×800 并按 SKU 命名",
      "en": "Resize product images to 800×800 and rename by SKU"
    },
    "prompt": {
      "cn": "把这批商品图统一改成 800×800，按 SKU 重命名。先处理几张给我看效果，原图保留不动，确认后再全部处理。",
      "en": "Resize this batch of product images to 800×800 and rename them by SKU. Process a few first so I can check, keep the originals untouched, and continue after I confirm."
    }
  },
  {
    "id": "ecom-margin-calculator",
    "label": {
      "cn": "做一个可改参数的毛利率计算器",
      "en": "Build an adjustable gross-margin calculator"
    },
    "prompt": {
      "cn": "帮我算一下这几个商品的毛利率，做成一个可以改参数的计算器页面，参数包括售价、进货价、运费、平台扣点和推广费。",
      "en": "Calculate the gross margin for these products and build a calculator page with adjustable inputs: price, cost, shipping, platform fee and ad spend."
    }
  },
  {
    "id": "ecom-compare-competitors",
    "label": {
      "cn": "对比两个竞品的价格、卖点和评价",
      "en": "Compare two competitors' price, selling points and reviews"
    },
    "prompt": {
      "cn": "对比这两个竞品链接的价格、卖点和评价，整理成表格。页面上读不到的信息写\"未获取\"，不要估算。",
      "en": "Compare price, selling points and reviews of these two competitor links in a table. Write \"not available\" for anything you cannot read from the page; do not estimate."
    }
  },
  {
    "id": "ecom-sales-decline",
    "label": {
      "cn": "找出上周销量下滑最多的 10 个商品",
      "en": "Find the 10 products with the biggest sales drop last week"
    },
    "prompt": {
      "cn": "根据这份销售数据，找出上周销量下滑最多的 10 个商品，并分析可能的原因。结论要标明依据的是哪些数据。",
      "en": "From this sales data, find the 10 products whose sales dropped most last week and analyze likely causes, citing the data behind each conclusion."
    }
  },
  {
    "id": "ecom-promo-checklist",
    "label": {
      "cn": "写一份 618 大促备货和推广检查清单",
      "en": "Write a 618 sale stocking and promotion checklist"
    },
    "prompt": {
      "cn": "帮我写一份 618 大促的备货和推广检查清单，按时间倒排，分成备货、页面、推广、客服、售后几部分。",
      "en": "Write a stocking and promotion checklist for the 618 sale, scheduled backwards from the event and grouped into inventory, listings, ads, customer service and after-sales."
    }
  }
];
