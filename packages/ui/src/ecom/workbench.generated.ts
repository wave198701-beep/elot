// 由 branding/scripts/apply-brand.mjs 根据 branding/brand.json 生成，不要手改。
import type { EcomWorkbench } from "./workbenchTypes.js";

export const ECOM_WORKBENCH: EcomWorkbench = {
  "title": {
    "cn": "电商工作台",
    "en": "Commerce workbench"
  },
  "subtitle": {
    "cn": "选一个任务开始，提示词会填进输入框，可以先改再发送",
    "en": "Pick a task to start. The prompt goes into the input box so you can edit it before sending."
  },
  "groups": [
    {
      "id": "orders",
      "icon": "receipt",
      "title": {
        "cn": "订单与财务",
        "en": "Orders & finance"
      },
      "items": [
        {
          "id": "ecom-merge-orders",
          "label": {
            "cn": "订单对账表",
            "en": "Order reconciliation"
          },
          "hint": {
            "cn": "多个订单表合并，按店铺汇总",
            "en": "Merge order sheets, total by store"
          },
          "prompt": {
            "cn": "把这个文件夹里的订单表格合并成一张对账表，按店铺汇总订单数、数量和金额，单独列出已退款订单。先用两三个文件试跑，把结果给我看，确认后再处理全部文件。",
            "en": "Merge the order spreadsheets in this folder into one reconciliation sheet, totaling order count, quantity and amount by store, with refunded orders listed separately. Try two or three files first and show me before processing all files."
          }
        },
        {
          "id": "ecom-profit-check",
          "label": {
            "cn": "利润核算",
            "en": "Profit check"
          },
          "hint": {
            "cn": "按商品算毛利、找出亏本款",
            "en": "Margin per product, find loss makers"
          },
          "prompt": {
            "cn": "根据这个文件夹里的订单表和成本表，按商品算出销售额、成本、平台扣点和毛利率，标出毛利率低于 10% 或亏本的商品。缺成本的商品单独列出，不要估算。",
            "en": "Using the order and cost sheets in this folder, compute revenue, cost, platform fees and gross margin per product, and flag products under 10% margin or losing money. List products with missing cost separately; do not estimate."
          }
        },
        {
          "id": "ecom-margin-calculator",
          "label": {
            "cn": "定价计算器",
            "en": "Pricing calculator"
          },
          "hint": {
            "cn": "可改参数的毛利率计算表",
            "en": "Editable margin calculator"
          },
          "prompt": {
            "cn": "做一个可改参数的定价计算器（Excel），输入进价、运费、平台扣点、推广费率和目标毛利率，自动算出建议售价和保本价，并附一行示例。",
            "en": "Build an editable pricing calculator in Excel: inputs are unit cost, shipping, platform fee, ad cost rate and target margin; it outputs the suggested price and break-even price, with one example row."
          }
        }
      ]
    },
    {
      "id": "products",
      "icon": "image",
      "title": {
        "cn": "商品与素材",
        "en": "Products & assets"
      },
      "items": [
        {
          "id": "ecom-resize-images",
          "label": {
            "cn": "商品图批处理",
            "en": "Batch product images"
          },
          "hint": {
            "cn": "统一 800×800、按 SKU 命名",
            "en": "800×800, rename by SKU"
          },
          "prompt": {
            "cn": "把这批商品图统一改成 800×800（白底补边，不拉伸），按 SKU 重命名，输出到新文件夹。先处理几张给我看效果，原图保留不动，确认后再全部处理。",
            "en": "Resize this batch of product images to 800×800 (pad with white, no stretching), rename by SKU and save to a new folder. Do a few first so I can check, keep the originals untouched, then process the rest after I confirm."
          }
        },
        {
          "id": "ecom-listing-copy",
          "label": {
            "cn": "标题与卖点",
            "en": "Titles & selling points"
          },
          "hint": {
            "cn": "按商品资料写标题和五点卖点",
            "en": "Titles and key points from product info"
          },
          "prompt": {
            "cn": "根据这个文件夹里的商品资料，为每个商品写 3 个备选标题（30 字以内）和 5 条卖点。只用资料里有的参数，不要编造功效或认证；可能违反广告法的词（如“最”“第一”）不要用。",
            "en": "From the product info in this folder, write 3 candidate titles (under 30 characters) and 5 selling points per product. Use only specs in the files, invent no claims or certifications, and avoid absolute advertising terms."
          }
        },
        {
          "id": "ecom-sku-cleanup",
          "label": {
            "cn": "商品表整理",
            "en": "Product sheet cleanup"
          },
          "hint": {
            "cn": "查重复 SKU、缺字段、价格异常",
            "en": "Duplicates, missing fields, odd prices"
          },
          "prompt": {
            "cn": "检查这个商品表：找出重复 SKU、必填字段为空、价格为 0 或明显异常的行，输出一份问题清单和一份整理后的新表。原表不要改。",
            "en": "Check this product sheet for duplicate SKUs, empty required fields, and zero or abnormal prices. Output a list of issues and a cleaned copy; leave the original untouched."
          }
        }
      ]
    },
    {
      "id": "operations",
      "icon": "trending",
      "title": {
        "cn": "店铺运营",
        "en": "Store operations"
      },
      "items": [
        {
          "id": "ecom-sales-decline",
          "label": {
            "cn": "销量下滑分析",
            "en": "Sales decline"
          },
          "hint": {
            "cn": "找出下滑最多的商品和原因线索",
            "en": "Biggest drops and possible causes"
          },
          "prompt": {
            "cn": "对比这个文件夹里最近两周的销售数据，找出销量下滑最多的 10 个商品，列出下滑幅度，并结合表里已有的访客、转化、价格字段给出可能原因。表里没有的数据写“未获取”。",
            "en": "Compare the last two weeks of sales data in this folder, find the 10 products with the largest drop, show the change, and suggest causes using visitor, conversion and price columns that exist. Mark missing data as not available."
          }
        },
        {
          "id": "ecom-compare-competitors",
          "label": {
            "cn": "竞品对比",
            "en": "Competitor comparison"
          },
          "hint": {
            "cn": "价格、卖点、评价做成对比表",
            "en": "Price, selling points, reviews"
          },
          "prompt": {
            "cn": "根据我提供的竞品资料（截图或表格），把我的商品和竞品的价格、规格、卖点、评价关键词做成对比表，最后给 3 条可执行的改进建议。只用资料里的信息。",
            "en": "Using the competitor material I provide (screenshots or sheets), build a comparison of price, specs, selling points and review keywords between my product and competitors, then give 3 actionable suggestions. Use only the provided information."
          }
        },
        {
          "id": "ecom-promo-checklist",
          "label": {
            "cn": "大促准备清单",
            "en": "Campaign checklist"
          },
          "hint": {
            "cn": "备货、价格、推广、客服逐项排期",
            "en": "Stock, price, ads, service timeline"
          },
          "prompt": {
            "cn": "帮我写一份大促准备清单，按备货、价格与优惠、推广、页面、客服、发货六类列出事项、负责人和截止日期（以活动开始日倒推），输出成表格。",
            "en": "Write a campaign preparation checklist grouped into stock, pricing and coupons, ads, pages, customer service and shipping, with owner and due date counted back from the start date, as a table."
          }
        }
      ]
    },
    {
      "id": "service",
      "icon": "headset",
      "title": {
        "cn": "客服与售后",
        "en": "Service & after-sales"
      },
      "items": [
        {
          "id": "ecom-reply-templates",
          "label": {
            "cn": "客服话术库",
            "en": "Reply templates"
          },
          "hint": {
            "cn": "常见问题的标准回复",
            "en": "Standard replies to common questions"
          },
          "prompt": {
            "cn": "根据这个文件夹里的商品资料和售后规则，整理一份客服话术库：按售前咨询、物流、退换货、质量问题分类，每类 5 条常见问题和标准回复，语气礼貌简洁，不承诺规则以外的补偿。",
            "en": "From the product info and after-sales policy in this folder, build a reply library grouped into pre-sales, shipping, returns and quality issues, 5 common questions with standard replies each, polite and brief, promising nothing beyond policy."
          }
        },
        {
          "id": "ecom-review-insights",
          "label": {
            "cn": "评价分析",
            "en": "Review insights"
          },
          "hint": {
            "cn": "差评归类、找出主要问题",
            "en": "Group bad reviews, top issues"
          },
          "prompt": {
            "cn": "分析这个评价表：把中差评按问题类型归类（质量、尺码、物流、描述不符、服务等），统计每类数量和占比，各摘 2 条原文，最后给出优先处理的 3 个问题。",
            "en": "Analyze this review sheet: group negative and neutral reviews by issue type (quality, sizing, shipping, not as described, service), count and share per type, quote 2 originals each, and name the top 3 issues to fix first."
          }
        },
        {
          "id": "ecom-refund-summary",
          "label": {
            "cn": "退款原因汇总",
            "en": "Refund reasons"
          },
          "hint": {
            "cn": "按商品和原因统计退款",
            "en": "Refunds by product and reason"
          },
          "prompt": {
            "cn": "根据这个文件夹里的退款或售后表，按商品和退款原因统计退款单数和金额，找出退款率最高的商品，输出汇总表。",
            "en": "From the refund or after-sales sheets in this folder, count refund orders and amounts by product and reason, find the products with the highest refund rate, and output a summary table."
          }
        }
      ]
    }
  ]
};
