// EcomPilot 本地数据库的结构迁移。已发布的迁移 SQL 不能再改（账本按内容校验），要改结构就加新的迁移。
import type { SqliteSchemaMigration } from "@zcode/shared/sqlite-migrations";

export const ECOM_STORE_MIGRATIONS: readonly SqliteSchemaMigration[] = [
  {
    id: "ecom_0001_init",
    appVersion: "4.2.0",
    sql: `
      CREATE TABLE shops (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        platform TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        proxy TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE TABLE shop_login_state (
        shop_id TEXT PRIMARY KEY REFERENCES shops(id),
        status TEXT NOT NULL,
        checked_at TEXT,
        last_login_at TEXT,
        detail TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE collect_runs (
        id TEXT PRIMARY KEY,
        request_id TEXT NOT NULL UNIQUE,
        shop_id TEXT NOT NULL REFERENCES shops(id),
        trigger TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        url TEXT NOT NULL,
        adapter_id TEXT,
        adapter_version TEXT,
        ok INTEGER NOT NULL,
        reason TEXT,
        message TEXT NOT NULL DEFAULT '',
        issues_json TEXT NOT NULL DEFAULT '[]',
        record_count INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL,
        requested_at TEXT NOT NULL,
        finished_at TEXT NOT NULL
      );
      CREATE INDEX collect_runs_shop_time ON collect_runs(shop_id, finished_at);

      -- 每行数据都带溯源：来源种类、来源（页面地址或文件名）、适配器/导入器及版本、采集时间、完整溯源 JSON。
      CREATE TABLE records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        shop_id TEXT NOT NULL REFERENCES shops(id),
        dataset TEXT NOT NULL,
        record_key TEXT NOT NULL,
        biz_date TEXT,
        data_json TEXT NOT NULL,
        source_kind TEXT NOT NULL,
        source_ref TEXT NOT NULL,
        source_id TEXT NOT NULL,
        source_version TEXT NOT NULL,
        collected_at TEXT NOT NULL,
        provenance_json TEXT NOT NULL,
        run_id TEXT REFERENCES collect_runs(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (shop_id, dataset, record_key)
      );
      CREATE INDEX records_dataset_date ON records(dataset, shop_id, biz_date);
    `,
  },
];
