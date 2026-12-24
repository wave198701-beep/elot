// EcomPilot 本地数据库：店铺、登录状态、采集记录、数据。
// 规则：写入前按 ecom-core 的 schema 校验；采集失败只记一条采集记录、不写数据；每行数据带溯源。
import type { DatabaseSync } from "node:sqlite";
import {
  type CollectFailure,
  type CollectRequest,
  type CollectSuccess,
  type CreateShopInput,
  type DailyTotals,
  collectRequestSchema,
  collectResultSchema,
  createShopInputSchema,
  type LoginStatus,
  type Provenance,
  provenanceSchema,
  type ReasonCode,
  type Shop,
  type ShopLoginState,
  shopIdSchema,
  shopLoginStateSchema,
  shopSchema,
  type UpdateShopInput,
  updateShopInputSchema,
  bizDateSchema,
  validateCollected,
  type ValidationIssue,
} from "@ecom/core";
import {
  ensureSqliteSchemaMigrationTable,
  applySqliteSchemaMigration,
} from "@zcode/shared/sqlite-migrations";
import type { z } from "zod";
import { ECOM_STORE_MIGRATIONS } from "./migrations.js";

export type DatasetRegistry = Readonly<Record<string, z.ZodType>>;

export interface EcomStoreOptions {
  /** 允许入库的数据集及其 schema。没登记的数据集一律拒绝（之后的查询也只认这张白名单）。 */
  datasets: DatasetRegistry;
  now?: () => Date;
  /** 生成 ID 的随机部分（桌面端用 crypto.randomUUID）。 */
  randomId: () => string;
  appVersion?: string;
}

export interface RecordInput {
  /** 同一店铺、同一数据集内唯一，用来去重，如商品 ID 或"日期+指标"。 */
  recordKey: string;
  /** 业务日期 YYYY-MM-DD（按北京时间），按天的指标必填。 */
  bizDate?: string;
  data: unknown;
}

export type WriteRecordsResult =
  | { ok: true; inserted: number; updated: number; unchanged: number }
  | { ok: false; reason: ReasonCode; message: string; issues: ValidationIssue[] };

export interface StoredRecord {
  id: number;
  shopId: string;
  dataset: string;
  recordKey: string;
  bizDate: string | null;
  data: unknown;
  provenance: Provenance;
  runId: string | null;
  updatedAt: string;
}

export interface RecordQuery {
  dataset: string;
  shopId?: string;
  /** 业务日期范围（含两端）。 */
  fromDate?: string;
  toDate?: string;
  /** 默认 200，最多 1000。 */
  limit?: number;
  /** 按业务日期从新到旧（默认从旧到新）。只要最近几天时用它，避免条数上限截掉最新的数据。 */
  newestFirst?: boolean;
}

/** 按天汇总的查询（M2-1）：数值字段求和、按「字段包含文字」计数。 */
export interface DailyTotalsQuery {
  dataset: string;
  shopId?: string;
  fromDate: string;
  toDate: string;
  sumFields: string[];
  countContains?: { field: string; text: string };
}

/** 某个店铺某个数据集里有多少数据、覆盖哪些日期、最后什么时候更新。 */
export interface RecordSummary {
  shopId: string;
  dataset: string;
  count: number;
  firstDate: string | null;
  lastDate: string | null;
  lastUpdatedAt: string;
}

export class EcomStoreError extends Error {
  public constructor(
    public readonly code: "shop_not_found" | "invalid_input" | "unknown_dataset",
    message: string,
  ) {
    super(message);
    this.name = "EcomStoreError";
  }
}

const MAX_RECORDS_PER_WRITE = 5000;
const MAX_QUERY_LIMIT = 1000;

interface ShopRow {
  id: string;
  name: string;
  platform: string;
  note: string;
  proxy: string | null;
  created_at: string;
  updated_at: string;
}

interface RecordRow {
  id: number;
  shop_id: string;
  dataset: string;
  record_key: string;
  biz_date: string | null;
  data_json: string;
  provenance_json: string;
  run_id: string | null;
  updated_at: string;
}

export function migrateEcomStore(db: DatabaseSync, appVersion = "4.2.0"): void {
  db.exec("PRAGMA foreign_keys = ON");
  ensureSqliteSchemaMigrationTable(db);
  withTransaction(db, () => {
    for (const migration of ECOM_STORE_MIGRATIONS) {
      applySqliteSchemaMigration(db, {
        ...migration,
        appVersion: migration.appVersion || appVersion,
      });
    }
  });
}

function withTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function toShop(row: ShopRow): Shop {
  return shopSchema.parse({
    id: row.id,
    name: row.name,
    platform: row.platform,
    note: row.note,
    proxy: row.proxy,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

function sourceColumns(p: Provenance): { ref: string; id: string; version: string; at: string } {
  switch (p.kind) {
    case "page":
      return { ref: p.url, id: p.adapterId, version: p.adapterVersion, at: p.collectedAt };
    case "api":
      return { ref: p.endpoint, id: p.adapterId, version: p.adapterVersion, at: p.collectedAt };
    case "file":
      return { ref: p.fileName, id: p.importerId, version: p.importerVersion, at: p.importedAt };
  }
}

export function createEcomStore(db: DatabaseSync, options: EcomStoreOptions) {
  const now = () => (options.now ?? (() => new Date()))().toISOString();
  migrateEcomStore(db, options.appVersion);

  function requireShop(shopId: string): Shop {
    const row = db.prepare("SELECT * FROM shops WHERE id = ? AND deleted_at IS NULL").get(shopId) as
      | ShopRow
      | undefined;
    if (!row) throw new EcomStoreError("shop_not_found", `找不到店铺 ${shopId}`);
    return toShop(row);
  }

  function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      throw new EcomStoreError(
        "invalid_input",
        parsed.error.issues.map((i) => i.message).join("；"),
      );
    }
    return parsed.data;
  }

  /** 校验并写入一批数据；任何一行不合格则整批不写（调用方负责先剔除坏行并记原因）。必须在事务内调用。 */
  function writeRecordsInTx(
    shopId: string,
    dataset: string,
    records: readonly RecordInput[],
    provenance: Provenance,
    runId: string | null,
  ): WriteRecordsResult {
    const schema = options.datasets[dataset];
    if (!schema)
      throw new EcomStoreError("unknown_dataset", `数据集 ${dataset} 没有登记，不能入库`);
    if (records.length > MAX_RECORDS_PER_WRITE) {
      throw new EcomStoreError("invalid_input", `一次最多写入 ${MAX_RECORDS_PER_WRITE} 条`);
    }
    if (provenance.shopId !== shopId) {
      throw new EcomStoreError("invalid_input", "溯源里的店铺和写入的店铺不一致");
    }
    const issues: ValidationIssue[] = [];
    let reason: ReasonCode | null = null;
    const prepared: { recordKey: string; bizDate: string | null; json: string }[] = [];
    records.forEach((record, index) => {
      if (
        typeof record.recordKey !== "string" ||
        record.recordKey.length === 0 ||
        record.recordKey.length > 200
      ) {
        reason = "schema_invalid";
        issues.push({ path: `${index}.recordKey`, message: "recordKey 必须是 1～200 个字符" });
        return;
      }
      if (record.bizDate !== undefined && !bizDateSchema.safeParse(record.bizDate).success) {
        reason = "schema_invalid";
        issues.push({ path: `${index}.bizDate`, message: "日期格式应为 YYYY-MM-DD" });
        return;
      }
      const checked = validateCollected(schema, record.data);
      if (!checked.ok) {
        // 越界和缺字段同时存在时按 schema_invalid 报。
        reason =
          reason === "schema_invalid" || checked.reason !== "value_out_of_range"
            ? "schema_invalid"
            : checked.reason;
        for (const issue of checked.issues) {
          issues.push({
            path: `${index}${issue.path ? `.${issue.path}` : ""}`,
            message: issue.message,
          });
        }
        return;
      }
      prepared.push({
        recordKey: record.recordKey,
        bizDate: record.bizDate ?? null,
        json: JSON.stringify(checked.data),
      });
    });
    if (reason) {
      return {
        ok: false,
        reason,
        message: `${issues.length} 处不符合要求，整批未入库`,
        issues: issues.slice(0, 50),
      };
    }
    const src = sourceColumns(provenance);
    const provenanceJson = JSON.stringify(provenance);
    const at = now();
    const select = db.prepare(
      "SELECT id, data_json FROM records WHERE shop_id = ? AND dataset = ? AND record_key = ?",
    );
    const insert = db.prepare(
      `INSERT INTO records (shop_id, dataset, record_key, biz_date, data_json, source_kind, source_ref, source_id,
        source_version, collected_at, provenance_json, run_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const update = db.prepare(
      `UPDATE records SET biz_date = ?, data_json = ?, source_kind = ?, source_ref = ?, source_id = ?,
        source_version = ?, collected_at = ?, provenance_json = ?, run_id = ?, updated_at = ? WHERE id = ?`,
    );
    let inserted = 0;
    let updated = 0;
    let unchanged = 0;
    for (const record of prepared) {
      const existing = select.get(shopId, dataset, record.recordKey) as
        | { id: number; data_json: string }
        | undefined;
      if (!existing) {
        insert.run(
          shopId,
          dataset,
          record.recordKey,
          record.bizDate,
          record.json,
          provenance.kind,
          src.ref,
          src.id,
          src.version,
          src.at,
          provenanceJson,
          runId,
          at,
          at,
        );
        inserted += 1;
      } else if (existing.data_json === record.json) {
        unchanged += 1;
      } else {
        // 数据变了才更新，溯源随之换成最新来源。
        update.run(
          record.bizDate,
          record.json,
          provenance.kind,
          src.ref,
          src.id,
          src.version,
          src.at,
          provenanceJson,
          runId,
          at,
          existing.id,
        );
        updated += 1;
      }
    }
    return { ok: true, inserted, updated, unchanged };
  }

  return {
    createShop(input: CreateShopInput): Shop {
      const parsed = parseInput(createShopInputSchema, input);
      const at = now();
      const shop = shopSchema.parse({
        id: `shop_${options
          .randomId()
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "")
          .slice(0, 32)}`,
        name: parsed.name,
        platform: parsed.platform,
        note: parsed.note ?? "",
        proxy: parsed.proxy ?? null,
        createdAt: at,
        updatedAt: at,
      });
      db.prepare(
        "INSERT INTO shops (id, name, platform, note, proxy, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(
        shop.id,
        shop.name,
        shop.platform,
        shop.note,
        shop.proxy,
        shop.createdAt,
        shop.updatedAt,
      );
      return shop;
    },

    updateShop(input: UpdateShopInput): Shop {
      const parsed = parseInput(updateShopInputSchema, input);
      const current = requireShop(parsed.id);
      const next = shopSchema.parse({
        ...current,
        name: parsed.name ?? current.name,
        platform: parsed.platform ?? current.platform,
        note: parsed.note ?? current.note,
        proxy: parsed.proxy === undefined ? current.proxy : parsed.proxy,
        updatedAt: now(),
      });
      db.prepare(
        "UPDATE shops SET name = ?, platform = ?, note = ?, proxy = ?, updated_at = ? WHERE id = ?",
      ).run(next.name, next.platform, next.note, next.proxy, next.updatedAt, next.id);
      return next;
    },

    /** 删除店铺：只标记删除，已入库的数据和采集记录保留，溯源仍可查。 */
    deleteShop(shopId: string): void {
      requireShop(shopIdSchema.parse(shopId));
      db.prepare("UPDATE shops SET deleted_at = ? WHERE id = ?").run(now(), shopId);
    },

    getShop(shopId: string): Shop | null {
      try {
        return requireShop(shopId);
      } catch (error) {
        if (error instanceof EcomStoreError) return null;
        throw error;
      }
    },

    listShops(): Shop[] {
      const rows = db
        .prepare("SELECT * FROM shops WHERE deleted_at IS NULL ORDER BY created_at, id")
        .all() as unknown as ShopRow[];
      return rows.map(toShop);
    },

    getLoginState(shopId: string): ShopLoginState {
      requireShop(shopId);
      const row = db.prepare("SELECT * FROM shop_login_state WHERE shop_id = ?").get(shopId) as
        | {
            status: LoginStatus;
            checked_at: string | null;
            last_login_at: string | null;
            detail: string;
          }
        | undefined;
      if (!row)
        return { shopId, status: "never_opened", checkedAt: null, lastLoginAt: null, detail: "" };
      return shopLoginStateSchema.parse({
        shopId,
        status: row.status,
        checkedAt: row.checked_at,
        lastLoginAt: row.last_login_at,
        detail: row.detail,
      });
    },

    setLoginState(state: ShopLoginState): void {
      const parsed = parseInput(shopLoginStateSchema, state);
      requireShop(parsed.shopId);
      db.prepare(
        `INSERT INTO shop_login_state (shop_id, status, checked_at, last_login_at, detail) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(shop_id) DO UPDATE SET status = excluded.status, checked_at = excluded.checked_at,
           last_login_at = excluded.last_login_at, detail = excluded.detail`,
      ).run(parsed.shopId, parsed.status, parsed.checkedAt, parsed.lastLoginAt, parsed.detail);
    },

    /**
     * 记录一次采集。失败：只写采集记录（原因码、字段问题），不写数据。
     * 成功：数据按数据集 schema 再校验一遍，合格才和采集记录一起写入；不合格时整次改记为失败。
     */
    recordCollect(
      request: CollectRequest,
      result: CollectSuccess | CollectFailure,
      records: { dataset: string; items: readonly RecordInput[] } | null,
    ): { runId: string; ok: boolean; reason: ReasonCode | null; write: WriteRecordsResult | null } {
      const req = parseInput(collectRequestSchema, request);
      const res = parseInput(collectResultSchema, result);
      if (res.requestId !== req.requestId || res.shopId !== req.shopId) {
        throw new EcomStoreError("invalid_input", "采集结果和请求对不上");
      }
      requireShop(req.shopId);
      const runId = `run_${options
        .randomId()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 32)}`;
      return withTransaction(db, () => {
        let ok = res.ok;
        let reason: ReasonCode | null = res.ok ? null : res.reason;
        let message = res.ok ? "" : res.message;
        let issues: ValidationIssue[] = res.ok ? [] : res.issues;
        let write: WriteRecordsResult | null = null;
        const insertRun = (recordCount: number) =>
          db
            .prepare(
              `INSERT INTO collect_runs (id, request_id, shop_id, trigger, resource_id, url, adapter_id, adapter_version,
              ok, reason, message, issues_json, record_count, duration_ms, requested_at, finished_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              runId,
              req.requestId,
              req.shopId,
              req.trigger,
              req.resourceId,
              req.expectedUrl,
              res.ok ? res.adapterId : null,
              res.ok ? res.adapterVersion : null,
              ok ? 1 : 0,
              reason,
              message,
              JSON.stringify(issues),
              recordCount,
              res.durationMs,
              req.requestedAt,
              now(),
            );
        if (res.ok) {
          if (!records) throw new EcomStoreError("invalid_input", "采集成功时必须给出要入库的数据");
          // 先登记采集记录（数据行引用它），数据不合格时再改成失败。
          insertRun(0);
          write = writeRecordsInTx(
            req.shopId,
            records.dataset,
            records.items,
            res.provenance,
            runId,
          );
          if (write.ok) {
            db.prepare("UPDATE collect_runs SET record_count = ? WHERE id = ?").run(
              records.items.length,
              runId,
            );
          } else {
            ok = false;
            reason = write.reason;
            message = write.message;
            issues = write.issues;
            db.prepare(
              "UPDATE collect_runs SET ok = 0, reason = ?, message = ?, issues_json = ? WHERE id = ?",
            ).run(reason, message, JSON.stringify(issues), runId);
          }
        } else {
          insertRun(0);
        }
        return { runId, ok, reason, write };
      });
    },

    /** 直接写入一批数据（文件导入用）。整批校验，不合格整批不写。 */
    writeRecords(
      shopId: string,
      dataset: string,
      records: readonly RecordInput[],
      provenance: Provenance,
    ): WriteRecordsResult {
      requireShop(shopId);
      const p = parseInput(provenanceSchema, provenance);
      return withTransaction(db, () => writeRecordsInTx(shopId, dataset, records, p, null));
    },

    /** 按数据集查数据，带溯源。数据集必须登记过（白名单），参数全部绑定，不拼 SQL。 */
    queryRecords(query: RecordQuery): StoredRecord[] {
      if (!options.datasets[query.dataset]) {
        throw new EcomStoreError("unknown_dataset", `数据集 ${query.dataset} 没有登记`);
      }
      for (const date of [query.fromDate, query.toDate]) {
        if (date !== undefined && !bizDateSchema.safeParse(date).success) {
          throw new EcomStoreError("invalid_input", "日期格式应为 YYYY-MM-DD");
        }
      }
      if (query.shopId !== undefined) shopIdSchema.parse(query.shopId);
      const limit = Math.min(Math.max(Math.trunc(query.limit ?? 200), 1), MAX_QUERY_LIMIT);
      const rows = db
        .prepare(
          `SELECT id, shop_id, dataset, record_key, biz_date, data_json, provenance_json, run_id, updated_at
           FROM records
           WHERE dataset = ?
             AND (? IS NULL OR shop_id = ?)
             AND (? IS NULL OR biz_date >= ?)
             AND (? IS NULL OR biz_date <= ?)
           ORDER BY ${query.newestFirst ? "biz_date DESC" : "biz_date"}, shop_id, record_key
           LIMIT ?`,
        )
        .all(
          query.dataset,
          query.shopId ?? null,
          query.shopId ?? null,
          query.fromDate ?? null,
          query.fromDate ?? null,
          query.toDate ?? null,
          query.toDate ?? null,
          limit,
        ) as unknown as RecordRow[];
      return rows.map((row) => ({
        id: row.id,
        shopId: row.shop_id,
        dataset: row.dataset,
        recordKey: row.record_key,
        bizDate: row.biz_date,
        data: JSON.parse(row.data_json) as unknown,
        provenance: provenanceSchema.parse(JSON.parse(row.provenance_json)),
        runId: row.run_id,
        updatedAt: row.updated_at,
      }));
    },

    /** 每个（未删除的）店铺、每个登记过的数据集各有多少数据。 */
    /**
     * 按店铺、按天汇总（M2-1 指标计算用）：条数、数值字段合计、满足「字段包含某段文字」的条数、来源。
     * 字段名只能是字母数字（白名单数据集里的字段），作为 JSON 路径参数绑定，不拼 SQL。
     */
    dailyTotals(query: DailyTotalsQuery): DailyTotals[] {
      if (!options.datasets[query.dataset]) {
        throw new EcomStoreError("unknown_dataset", `数据集 ${query.dataset} 没有登记`);
      }
      for (const date of [query.fromDate, query.toDate]) {
        if (!bizDateSchema.safeParse(date).success) {
          throw new EcomStoreError("invalid_input", "日期格式应为 YYYY-MM-DD");
        }
      }
      if (query.shopId !== undefined) shopIdSchema.parse(query.shopId);
      const fieldOk = (f: string) => /^[A-Za-z][A-Za-z0-9]{0,40}$/.test(f);
      if (
        !query.sumFields.every(fieldOk) ||
        (query.countContains && !fieldOk(query.countContains.field))
      ) {
        throw new EcomStoreError("invalid_input", "字段名不合法");
      }
      const where = `r.dataset = ? AND (? IS NULL OR r.shop_id = ?) AND r.biz_date >= ? AND r.biz_date <= ?
        AND s.deleted_at IS NULL`;
      const params = [
        query.dataset,
        query.shopId ?? null,
        query.shopId ?? null,
        query.fromDate,
        query.toDate,
      ];
      const sumCols = query.sumFields
        .map((_, i) => `SUM(json_extract(r.data_json, ?)) AS s${i}`)
        .join(", ");
      const contains = query.countContains;
      const matchedCol = contains
        ? `, SUM(CASE WHEN json_extract(r.data_json, ?) IS NULL THEN NULL
             WHEN instr(json_extract(r.data_json, ?), ?) > 0 THEN 1 ELSE 0 END) AS matched`
        : "";
      const rows = db
        .prepare(
          `SELECT r.shop_id AS shopId, r.biz_date AS date, COUNT(*) AS count
             ${sumCols ? `, ${sumCols}` : ""}${matchedCol}
           FROM records r JOIN shops s ON s.id = r.shop_id
           WHERE ${where} AND r.biz_date IS NOT NULL
           GROUP BY r.shop_id, r.biz_date
           ORDER BY r.shop_id, r.biz_date`,
        )
        .all(
          ...query.sumFields.map((f) => `$.${f}`),
          ...(contains ? [`$.${contains.field}`, `$.${contains.field}`, contains.text] : []),
          ...params,
        ) as unknown as Array<Record<string, number | string | null>>;
      // 每店每天的来源（去掉行号后去重，每天最多 5 个）。
      const sourceRows = db
        .prepare(
          `SELECT DISTINCT r.shop_id AS shopId, r.biz_date AS date,
             json_remove(r.provenance_json, '$.rowNumber') AS p
           FROM records r JOIN shops s ON s.id = r.shop_id
           WHERE ${where}
           LIMIT 5000`,
        )
        .all(...params) as unknown as Array<{ shopId: string; date: string; p: string }>;
      const sources = new Map<string, Provenance[]>();
      for (const row of sourceRows) {
        const key = `${row.shopId}|${row.date}`;
        const list = sources.get(key) ?? [];
        if (list.length < 5) list.push(provenanceSchema.parse(JSON.parse(row.p)));
        sources.set(key, list);
      }
      return rows.map((row) => ({
        shopId: String(row.shopId),
        date: String(row.date),
        count: Number(row.count),
        sums: Object.fromEntries(
          query.sumFields.map((f, i) => {
            const v = row[`s${i}`];
            return [f, v == null ? null : Number(v)];
          }),
        ),
        matched: contains ? (row.matched == null ? null : Number(row.matched)) : null,
        sources: sources.get(`${row.shopId}|${row.date}`) ?? [],
      }));
    },

    summarizeRecords(): RecordSummary[] {
      const rows = db
        .prepare(
          `SELECT r.shop_id AS shopId, r.dataset AS dataset, COUNT(*) AS count,
             MIN(r.biz_date) AS firstDate, MAX(r.biz_date) AS lastDate, MAX(r.updated_at) AS lastUpdatedAt
           FROM records r JOIN shops s ON s.id = r.shop_id
           WHERE s.deleted_at IS NULL
           GROUP BY r.shop_id, r.dataset
           ORDER BY r.shop_id, r.dataset`,
        )
        .all() as unknown as RecordSummary[];
      return rows.filter((row) => options.datasets[row.dataset] !== undefined);
    },

    /**
     * 增量读一个店的数据（M3-9 回传团队服务器用）：按（更新时间, id）翻页，只读登记过的数据集。
     * after 为上一页最后一行的游标；不传从头读。
     */
    listRecordsChangedSince(
      shopId: string,
      after: { updatedAt: string; id: number } | null,
      limit = 500,
    ): StoredRecord[] {
      requireShop(shopId);
      const datasets = Object.keys(options.datasets);
      if (datasets.length === 0) return [];
      const rows = db
        .prepare(
          `SELECT id, shop_id, dataset, record_key, biz_date, data_json, provenance_json, run_id, updated_at
           FROM records
           WHERE shop_id = ?
             AND dataset IN (${datasets.map(() => "?").join(", ")})
             AND (? IS NULL OR updated_at > ? OR (updated_at = ? AND id > ?))
           ORDER BY updated_at, id
           LIMIT ?`,
        )
        .all(
          shopId,
          ...datasets,
          after?.updatedAt ?? null,
          after?.updatedAt ?? null,
          after?.updatedAt ?? null,
          after?.id ?? 0,
          Math.min(Math.max(Math.trunc(limit), 1), MAX_QUERY_LIMIT),
        ) as unknown as RecordRow[];
      return rows.map((row) => ({
        id: row.id,
        shopId: row.shop_id,
        dataset: row.dataset,
        recordKey: row.record_key,
        bizDate: row.biz_date,
        data: JSON.parse(row.data_json) as unknown,
        provenance: provenanceSchema.parse(JSON.parse(row.provenance_json)),
        runId: row.run_id,
        updatedAt: row.updated_at,
      }));
    },

    listCollectRuns(shopId: string, limit = 50) {
      requireShop(shopId);
      return db
        .prepare(
          `SELECT id, request_id AS requestId, resource_id AS resourceId, url, adapter_id AS adapterId,
             adapter_version AS adapterVersion, ok, reason, message, record_count AS recordCount,
             duration_ms AS durationMs, finished_at AS finishedAt
           FROM collect_runs WHERE shop_id = ? ORDER BY finished_at DESC, id LIMIT ?`,
        )
        .all(shopId, Math.min(Math.max(Math.trunc(limit), 1), 500))
        .map((row) => ({ ...row, ok: row.ok === 1 }));
    },
  };
}

export type EcomStore = ReturnType<typeof createEcomStore>;
