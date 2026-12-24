// EcomPilot M1-6：表格导入（解码、CSV、认表头、逐行校验、去重）。
import { describe, expect, it } from "vitest";
import {
  analyzeTable,
  type Cell,
  convertCell,
  decodeTableText,
  IMPORT_DATASET_SCHEMAS,
  ORDERS_DATASET,
  parseCsv,
  SHOP_DAILY_DATASET,
  type TableAnalysis,
} from "../src/index.js";

function analyzed(rows: Cell[][]): TableAnalysis {
  const result = analyzeTable(rows);
  if (!result.ok) throw new Error(result.message);
  return result;
}

describe("解码与 CSV", () => {
  it("UTF-8（带或不带 BOM）和 GBK 都能读", () => {
    const utf8 = new TextEncoder().encode("日期,访客数\n");
    expect(decodeTableText(utf8)).toBe("日期,访客数\n");
    expect(decodeTableText(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]))).toBe("日期,访客数\n");
    // "日期" 的 GBK 编码
    expect(decodeTableText(new Uint8Array([0xc8, 0xd5, 0xc6, 0xda]))).toBe("日期");
  });

  it("引号、引号内逗号和换行、转义引号、CRLF、制表符分隔", () => {
    expect(parseCsv('a,"b,1","c ""q""\nx"\r\n1,2,3')).toEqual([
      ["a", "b,1", 'c "q"\nx'],
      ["1", "2", "3"],
    ]);
    expect(parseCsv("日期\t访客数\n2026-12-13\t5")).toEqual([
      ["日期", "访客数"],
      ["2026-12-13", "5"],
    ]);
  });
});

describe("认表格种类", () => {
  it("生意参谋式：前几行是标题说明，表头带单位 → 店铺每日指标；没用上的列列出来", () => {
    const rows = parseCsv(
      [
        "店铺整体数据,,,",
        "统计时间：2026-12-01 ~ 2026-12-02,,,",
        "统计日期,访客数,支付金额（元）,支付转化率,收藏人数",
        '2026-12-01,1200,"35,600.50",3.25%,40',
        "2026/12/02,980,28000,2.9%,-",
      ].join("\n"),
    );
    const result = analyzed(rows);
    expect(result).toMatchObject({
      datasetId: "shop_daily",
      datasetLabel: "店铺每日指标",
      ignored: ["收藏人数"],
      totalRows: 2,
      badRowCount: 0,
    });
    expect(result.columns.map((c) => c.field)).toEqual([
      "日期",
      "访客数",
      "支付金额",
      "支付转化率",
    ]);
    expect(result.records).toEqual([
      {
        recordKey: "2026-12-01",
        bizDate: "2026-12-01",
        data: { date: "2026-12-01", visitors: 1200, payAmount: 35600.5, conversionRate: 3.25 },
      },
      {
        recordKey: "2026-12-02",
        bizDate: "2026-12-02",
        data: { date: "2026-12-02", visitors: 980, payAmount: 28000, conversionRate: 2.9 },
      },
    ]);
  });

  it('订单表：买家昵称、手机、地址这些列不保存；长订单号用 ="…" 包装也能读', () => {
    const result = analyzed([
      [
        "订单编号",
        "买家会员名",
        "买家实际支付金额",
        "订单状态",
        "订单创建时间",
        "收货地址",
        "联系手机",
      ],
      [
        '="4012345678901234567"',
        "张三",
        "99.90",
        "交易成功",
        "2026-12-13 10:20:30",
        "某地某路",
        "13800000000",
      ],
    ]);
    expect(result.datasetId).toBe("orders");
    expect(result.ignored).toEqual(["买家会员名", "收货地址", "联系手机"]);
    expect(result.records[0]).toEqual({
      recordKey: "4012345678901234567",
      bizDate: "2026-12-13",
      data: {
        orderId: "4012345678901234567",
        paidAmount: 99.9,
        status: "交易成功",
        createdAt: "2026-12-13T10:20:30+08:00",
      },
    });
    expect(JSON.stringify(result.records)).not.toMatch(/张三|13800000000|某地/);
  });

  it("商品表；认不出的表给出支持的种类和必需列", () => {
    expect(
      analyzed([
        ["宝贝ID", "宝贝标题", "一口价", "总库存"],
        ["123", "毛衣", "199", "50"],
      ]).datasetId,
    ).toBe("products");
    const unknown = analyzeTable([
      ["姓名", "年龄"],
      ["a", "1"],
    ]);
    expect(unknown).toMatchObject({ ok: false });
    expect(!unknown.ok && unknown.message).toContain("订单（需要：订单编号、下单时间、实付金额）");
    // 只有日期一列，不能当成指标表
    expect(analyzeTable([["日期"], ["2026-12-01"]]).ok).toBe(false);
  });
});

describe("逐行校验", () => {
  it("坏行跳过并写行号和原因；空行忽略；文件内重复只留第一行", () => {
    const result = analyzed([
      ["日期", "访客数", "支付金额"],
      ["2026-12-01", "100", "50"],
      ["", "", ""],
      ["2026-13-01", "100", "50"],
      ["2026-12-02", "abc", "50"],
      ["2026-12-03", "1.5", "50"],
      ["2026-12-04", "100", "-5"],
      ["", "100", "5"],
      ["2026-12-01", "200", "60"],
      ["2026-12-05", "100", "50.123"],
    ]);
    expect(result.records.map((r) => r.recordKey)).toEqual(["2026-12-01"]);
    expect(result.totalRows).toBe(8);
    expect(result.badRowCount).toBe(7);
    expect(result.badRows).toEqual([
      { line: 4, message: "日期「2026-13-01」不是有效的日期" },
      { line: 5, message: "访客数「abc」不是数字" },
      { line: 6, message: "访客数「1.5」应为整数" },
      { line: 7, message: "支付金额不能小于 0" },
      { line: 8, message: "缺少日期" },
      { line: 9, message: "和第 2 行重复（日期相同），已跳过" },
      { line: 10, message: expect.stringContaining("金额最多两位小数") },
    ]);
  });

  it("Excel 数字单元格：日期序列号、百分比小数、被存成数字的长编号", () => {
    const date = SHOP_DAILY_DATASET.fields[0]!;
    expect(convertCell(date, 46004)).toEqual({ ok: true, value: "2025-12-13" });
    const rate = SHOP_DAILY_DATASET.fields.find((f) => f.key === "conversionRate")!;
    expect(convertCell(rate, 0.0325)).toEqual({ ok: true, value: 3.25 });
    expect(convertCell(rate, "3.25")).toEqual({ ok: true, value: 3.25 });
    const createdAt = ORDERS_DATASET.fields.find((f) => f.key === "createdAt")!;
    expect(convertCell(createdAt, 46004.5)).toEqual({
      ok: true,
      value: "2025-12-13T12:00:00+08:00",
    });
    expect(convertCell(createdAt, "2026年12月13日")).toEqual({
      ok: true,
      value: "2026-12-13T00:00:00+08:00",
    });
    const orderId = ORDERS_DATASET.fields[0]!;
    expect(convertCell(orderId, Number("4012345678901234567"))).toMatchObject({ ok: false });
    expect(convertCell(orderId, 123456)).toEqual({ ok: true, value: "123456" });
  });

  it("数据集白名单包含六种表格", () => {
    // M5-2 加了结算流水、退款、评价。
    expect(Object.keys(IMPORT_DATASET_SCHEMAS).sort()).toEqual([
      "orders",
      "products",
      "refunds",
      "reviews",
      "settlements",
      "shop_daily",
    ]);
  });
});
