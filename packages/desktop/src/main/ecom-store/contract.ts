/**
 * ecom-store 对外契约：EcomPilot 本地数据库（node:sqlite，同步 API，仅主进程使用）。
 *
 * - openEcomDatabase(dataDir)：打开 <dataDir>/ecom/ecom.db（WAL、外键开启）。
 * - createEcomStore(db, { datasets, randomId })：执行未跑过的迁移后返回仓库对象。迁移幂等；已发布迁移的 SQL 被改动会抛错。
 * - 店铺：createShop / updateShop / deleteShop（只标记删除，数据保留）/ getShop / listShops。
 * - 登录状态：getLoginState（没记录过为 never_opened）/ setLoginState。
 * - recordCollect(request, result, records)：一次采集一个事务。失败只记采集记录；成功的数据按数据集 schema 再校验，
 *   不合格整次改记失败（原因码 + 字段问题），不写任何数据。
 * - writeRecords(shopId, dataset, items, provenance)：文件导入用，整批校验、整批写；按 (店铺, 数据集, recordKey) 去重，
 *   内容没变记 unchanged，变了才更新并换成新溯源。
 * - queryRecords({ dataset, shopId, fromDate, toDate, limit, newestFirst })：只认登记过的数据集，参数绑定，每行带溯源。
 * - summarizeRecords()：每个未删除店铺、每个登记数据集的条数、日期范围、最后更新时间。
 * - listRecordsChangedSince(shopId, after, limit)：按（更新时间, id）增量翻页读一个店的数据（M3-9 回传服务器用）。
 */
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
