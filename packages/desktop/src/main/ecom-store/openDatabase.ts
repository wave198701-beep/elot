// 打开 EcomPilot 本地数据库文件（<数据目录>/ecom/ecom.db）。
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";

const nodeRequire = createRequire(import.meta.url);

export const ECOM_DB_DIR_NAME = "ecom";
export const ECOM_DB_FILE_NAME = "ecom.db";

export function openEcomDatabase(dataDir: string): DatabaseSyncType {
  // tsup/esbuild 会把 import("node:sqlite") 改写成 import("sqlite")，Electron 里会找不到模块；
  // 与 chromeCookieManager 一样用 createRequire 保留 node: 协议。
  const { DatabaseSync } = nodeRequire("node:sqlite") as typeof import("node:sqlite");
  const dir = join(dataDir, ECOM_DB_DIR_NAME);
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, ECOM_DB_FILE_NAME));
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA busy_timeout = 5000");
  return db;
}
