// ecom-store 入口：EcomPilot 本地数据库。
export { ECOM_STORE_MIGRATIONS } from "./migrations.js";
export { ECOM_DB_DIR_NAME, ECOM_DB_FILE_NAME, openEcomDatabase } from "./openDatabase.js";
export { createEcomStore, EcomStoreError, migrateEcomStore } from "./store.js";
export type {
  DatasetRegistry,
  EcomStore,
  EcomStoreOptions,
  RecordInput,
  RecordQuery,
  DailyTotalsQuery,
  RecordSummary,
  StoredRecord,
  WriteRecordsResult,
} from "./store.js";
