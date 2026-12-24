// EcomPilot M1-6：表格导入服务（CSV/GBK/xlsx → 预览 → 确认入库，带文件溯源）与接入点。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { ECOM_DATASET_SCHEMAS, ECOM_SHOPS_CHANNELS, IMPORT_DATASET_SCHEMAS } from "@ecom/core";
import { createEcomStore } from "../src/main/ecom-store/index.js";
import { createImportService, readXlsx } from "../src/main/ecom-import/index.js";

const repo = join(__dirname, "..", "..", "..");
const read = (p: string) => readFileSync(join(repo, p), "utf8");

function setup() {
  const db = new DatabaseSync(":memory:");
  let seq = 0;
  const randomId = () => `id${String(++seq).padStart(10, "0")}`;
  const store = createEcomStore(db, { datasets: IMPORT_DATASET_SCHEMAS, randomId });
  const shop = store.createShop({ name: "甲", platform: "taobao" });
  let clock = Date.parse("2026-12-15T02:00:00.000Z");
  const service = createImportService({
    getStore: () => store,
    randomId,
    now: () => new Date(clock),
  });
  return { store, shop, service, advance: (ms: number) => (clock += ms) };
}

const utf8 = (text: string) => new TextEncoder().encode(text);

/** 最小的 .xlsx（不压缩的 zip）：工作簿 + 关系 + 共享字符串 + 若干工作表。 */
function makeXlsx(sheets: Array<{ name: string; xml: string }>, shared: string[] = []): Uint8Array {
  const files: Array<[string, string]> = [
    [
      "xl/workbook.xml",
      `<workbook xmlns:r="r"><sheets>${sheets
        .map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("")}</sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `<Relationships>${sheets
        .map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join("")}</Relationships>`,
    ],
    ["xl/sharedStrings.xml", `<sst>${shared.map((s) => `<si><t>${s}</t></si>`).join("")}</sst>`],
    ...sheets.map(
      (s, i) =>
        [
          `xl/worksheets/sheet${i + 1}.xml`,
          `<worksheet><sheetData>${s.xml}</sheetData></worksheet>`,
        ] as [string, string],
    ),
  ];
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const nameBuf = Buffer.from(name);
    const data = Buffer.from(text);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    dir.writeUInt16LE(20, 6);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(nameBuf.length, 28);
    dir.writeUInt32LE(offset, 42);
    parts.push(local, nameBuf, data);
    central.push(dir, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, centralBuf, end]));
}

describe("表格导入服务", () => {
  it("CSV 预览不写库；确认后入库，带文件溯源；重复导入同一文件记为未变", async () => {
    const { store, shop, service } = setup();
    const csv = utf8("统计日期,访客数,支付金额（元）\n2026-12-13,100,50.5\n2026-12-14,abc,10\n");
    const preview = await service.preview(shop.id, "店铺日报.csv", csv);
    expect(preview).toMatchObject({
      fileName: "店铺日报.csv",
      datasetLabel: "店铺每日指标",
      totalRows: 2,
      goodRows: 1,
      badRowCount: 1,
      badRows: [{ line: 3, message: "访客数「abc」不是数字" }],
    });
    expect(store.queryRecords({ dataset: "shop_daily", shopId: shop.id })).toHaveLength(0);

    expect(service.commit(preview.token)).toEqual({
      datasetLabel: "店铺每日指标",
      inserted: 1,
      updated: 0,
      unchanged: 0,
      skipped: 1,
    });
    const [row] = store.queryRecords({ dataset: "shop_daily", shopId: shop.id });
    expect(row).toMatchObject({
      recordKey: "2026-12-13",
      bizDate: "2026-12-13",
      data: { visitors: 100, payAmount: 50.5 },
    });
    expect(row?.provenance).toMatchObject({
      kind: "file",
      fileName: "店铺日报.csv",
      importerId: "table-import",
      importerVersion: "1.0.0",
      fileSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
    });

    const again = await service.preview(shop.id, "店铺日报.csv", csv);
    expect(service.commit(again.token)).toMatchObject({ inserted: 0, unchanged: 1 });
  });

  it("token 只能用一次、10 分钟后过期", async () => {
    const { shop, service, advance } = setup();
    const csv = utf8("日期,访客数\n2026-12-13,1\n");
    const first = await service.preview(shop.id, "a.csv", csv);
    service.commit(first.token);
    expect(() => service.commit(first.token)).toThrow("预览已过期，请重新选择文件");
    const second = await service.preview(shop.id, "a.csv", csv);
    advance(10 * 60 * 1000);
    expect(() => service.commit(second.token)).toThrow("预览已过期");
  });

  it("GBK 编码的订单表；手机号等列不入库", async () => {
    const { store, shop, service } = setup();
    // 表头用 GBK 字节写（TextEncoder 只能编码 UTF-8）。
    // 订单编号,下单时间,实付金额,联系手机（GBK 编码）
    const header = Buffer.from(
      "b6a9b5a5b1e0bac52ccfc2b5a5cab1bce42ccab5b8b6bdf0b6ee2cc1aacfb5cad6bbfa0a",
      "hex",
    );
    const bytes = new Uint8Array(
      Buffer.concat([header, Buffer.from("123456789,2026-12-14 09:00:00,88,13800000000\n")]),
    );
    const preview = await service.preview(shop.id, "订单.csv", bytes);
    expect(preview).toMatchObject({ datasetLabel: "订单", goodRows: 1, ignored: ["联系手机"] });
    service.commit(preview.token);
    const rows = store.queryRecords({ dataset: "orders", shopId: shop.id });
    expect(rows[0]?.data).toEqual({
      orderId: "123456789",
      createdAt: "2026-12-14T09:00:00+08:00",
      paidAmount: 88,
    });
    expect(JSON.stringify(rows)).not.toContain("13800000000");
  });

  it("xlsx：跳过认不出的工作表，用第一张能认出的；共享字符串、数字、日期序列号", async () => {
    const { shop, service } = setup();
    const bytes = makeXlsx(
      [
        {
          name: "说明",
          xml: '<row r="1"><c r="A1" t="inlineStr"><is><t>导出说明</t></is></c></row>',
        },
        {
          name: "商品",
          xml:
            '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>' +
            '<row r="2"><c r="A2" t="str"><v>1001</v></c><c r="B2" t="s"><v>3</v></c><c r="C2"><v>199.5</v></c></row>' +
            '<row r="4"><c r="A4"><v>1002</v></c><c r="B4" t="inlineStr"><is><r><t>围</t></r><r><t>巾</t></r></is></c></row>',
        },
      ],
      ["商品ID", "商品标题", "价格", "毛衣 &amp; 外套"],
    );
    const preview = await service.preview(shop.id, "商品.xlsx", bytes);
    expect(preview).toMatchObject({
      sheetName: "商品",
      datasetLabel: "商品",
      goodRows: 2,
      badRowCount: 0,
    });
    const sheets = await readXlsx(bytes);
    expect(sheets[1]?.rows[1]).toEqual(["1001", "毛衣 & 外套", 199.5]);
    expect(sheets[1]?.rows[3]).toEqual([1002, "围巾"]);
  });

  it("不支持的文件给出中文说明", async () => {
    const { shop, service } = setup();
    await expect(
      service.preview(shop.id, "a.xls", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1])),
    ).rejects.toThrow("暂不支持旧版 .xls");
    await expect(service.preview(shop.id, "a.pdf", utf8("%PDF"))).rejects.toThrow(
      "只支持 .csv 和 .xlsx",
    );
    await expect(
      service.preview(shop.id, "a.xlsx", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0])),
    ).rejects.toThrow("不是有效的 .xlsx");
    await expect(service.preview(shop.id, "a.csv", new Uint8Array())).rejects.toThrow("文件是空的");
    await expect(service.preview(shop.id, "a.csv", utf8("姓名,年龄\na,1"))).rejects.toThrow(
      "认不出这是哪种表格",
    );
    await expect(service.preview("shop_notexist00", "a.csv", utf8("日期,访客数"))).rejects.toThrow(
      "找不到这个店铺",
    );
  });
});

describe("表格导入接入点", () => {
  it("每个界面调用的频道主进程都有处理、preload 都有转发", () => {
    // M4-11 起 Claude API Key 的频道单独放在 claudeApiIpc.ts（register.ts 接近 800 行上限）。
    const register = [
      read("packages/desktop/src/main/ecom-shops/register.ts"),
      read("packages/desktop/src/main/ecom-shops/claudeApiIpc.ts"),
      // M4-14 起出图方式和团队出图账户的频道在 teamVisual.ts。
      read("packages/desktop/src/main/ecom-shops/teamVisual.ts"),
      // M5-1 数字员工的频道在 employeeIpc.ts。
      read("packages/desktop/src/main/ecom-shops/employeeIpc.ts"),
      // 1.0-F 模型中心的频道在 modelCenter.ts。
      read("packages/desktop/src/main/ecom-shops/modelCenter.ts"),
      // 1.0 试用：问题报告、页面样本的频道在各自的文件里。
      read("packages/desktop/src/main/ecom-shops/problemReport.ts"),
      read("packages/desktop/src/main/ecom-shops/sampleSaver.ts"),
      read("packages/desktop/src/main/ecom-shops/webhookIpc.ts"),
      read("packages/desktop/src/main/ecom-shops/backup.ts"),
    ].join("\n");
    const preload = read("packages/desktop/src/preload/ecomShopsBridge.ts");
    for (const [key, channel] of Object.entries(ECOM_SHOPS_CHANNELS)) {
      expect(channel.startsWith("ecom:shops:")).toBe(true);
      // 主进程主动推送的频道（店铺变化、对话事件、出图进度、AI 出图草稿）：要有 send，不用 handle。
      if (key === "changed") continue;
      if (key === "externalChatEvent" || key === "visualProgress" || key === "visualDraft") {
        expect(register, key).toMatch(new RegExp(`\\.send\\(\\s*ECOM_SHOPS_CHANNELS\\.${key}\\b`));
        expect(preload, key).toContain(`ECOM_SHOPS_CHANNELS.${key}`);
        continue;
      }
      expect(register, key).toMatch(
        new RegExp(`ipcMain\\.handle\\(\\s*ECOM_SHOPS_CHANNELS\\.${key}\\b`),
      );
      expect(preload, key).toContain(`ECOM_SHOPS_CHANNELS.${key}`);
    }
    // M1-8 起数据库用 ECOM_DATASET_SCHEMAS（导入的三种 + 采集的市场商品），必须包含所有可导入的数据集。
    expect(register).toContain("datasets: ECOM_DATASET_SCHEMAS");
    for (const id of Object.keys(IMPORT_DATASET_SCHEMAS)) {
      expect(ECOM_DATASET_SCHEMAS[id]).toBe(IMPORT_DATASET_SCHEMAS[id]);
    }
  });
});
