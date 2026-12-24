// 店铺数据备份与恢复（1.0 试用）。备份放在 <数据目录>/ecom-backups/<编号>/，和 ecom 目录分开。
// - 备份：数据库用 VACUUM INTO 存一份完整快照，检查没坏才算数；坏了就报错，不动以前的好备份。
// - 恢复：运行中数据库开着，不能直接换文件；先记下选了哪份，下次启动、打开数据库之前再换。
// - 换下来的文件挪到 ecom-backups/replaced-<时间>/，不删。
// - 审批单、团队登录不备份：旧审批单恢复回来可能让人把同一件事再批一次。
// - 恢复后数字员工全部暂停，由人看过再开。
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import {
  autoBackupDue,
  backupId,
  type BackupItem,
  type BackupKind,
  backupsToDelete,
  type BackupView,
  ECOM_SHOPS_CHANNELS,
  parseBackupId,
  type ShopsBridgeResult,
} from "@ecom/core";
import type { IpcMain } from "electron";

const nodeRequire = createRequire(import.meta.url);

const DATABASES = ["ecom.db", "visual.db"] as const;
const FILES = [
  "automation.json",
  "claude-api.json",
  "competitors.json",
  "employees.json",
  "employee-runs.json",
  "employee-labels.json",
  "model-center.json",
  "visual-route.json",
  "visual-settings.json",
  "webhooks.json",
] as const;
const REPORTS = "reports";
const KEEP_REPLACED = 2;

export class BackupError extends Error {}
const DAMAGED = "店铺数据文件已损坏，这次没有备份。以前的备份还在，可以选一份恢复";

type Log = { info(message: string): void; warn(message: string, error?: unknown): void };
interface State {
  pendingRestoreId?: string;
  lastRestore?: BackupView["lastRestore"];
}

const backupsDir = (dataDir: string) => join(dataDir, "ecom-backups");
const ecomDir = (dataDir: string) => join(dataDir, "ecom");
const stateFile = (dataDir: string) => join(backupsDir(dataDir), "state.json");

function readState(dataDir: string): State {
  try {
    const raw: unknown = JSON.parse(readFileSync(stateFile(dataDir), "utf8"));
    return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as State) : {};
  } catch {
    return {};
  }
}
function writeState(dataDir: string, state: State): void {
  mkdirSync(backupsDir(dataDir), { recursive: true });
  const temp = `${stateFile(dataDir)}.tmp`;
  writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  renameSync(temp, stateFile(dataDir));
}

function openDb(file: string, readOnly: boolean) {
  const { DatabaseSync } = nodeRequire("node:sqlite") as typeof import("node:sqlite");
  return new DatabaseSync(file, { readOnly });
}
function isHealthy(file: string): boolean {
  try {
    const db = openDb(file, true);
    try {
      const row = db.prepare("PRAGMA quick_check").get() as Record<string, unknown> | undefined;
      return row !== undefined && Object.values(row)[0] === "ok";
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}
function snapshotDb(source: string, target: string): void {
  try {
    const db = openDb(source, false);
    try {
      db.exec("PRAGMA busy_timeout = 5000");
      db.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`);
    } finally {
      db.close();
    }
  } catch (error) {
    // SQLITE_CORRUPT(11) / SQLITE_NOTADB(26) 才是文件坏了；磁盘满、被占用不能说成损坏。
    const code = (error as { errcode?: number }).errcode;
    if (code !== undefined && [11, 26].includes(code & 0xff)) throw new BackupError(DAMAGED);
    throw error;
  }
  if (!isHealthy(target)) throw new BackupError(DAMAGED);
}

function folderSize(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true }))
    if (entry.isFile()) total += statSync(join(entry.parentPath, entry.name)).size;
  return total;
}
function listIds(dataDir: string): string[] {
  try {
    return readdirSync(backupsDir(dataDir), { withFileTypes: true })
      .filter((e) => e.isDirectory() && parseBackupId(e.name))
      .map((e) => e.name)
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

/** 存一份备份；没有任何数据时返回 null。失败时不留半份。 */
export function createBackup(dataDir: string, kind: BackupKind, now: Date): BackupItem | null {
  const source = ecomDir(dataDir);
  const has = (name: string) => existsSync(join(source, name));
  if (![...DATABASES, ...FILES].some(has)) return null;
  const id = backupId(now, kind);
  const target = join(backupsDir(dataDir), id);
  if (existsSync(target)) throw new BackupError("刚刚备份过，请过几秒再试");
  const temp = `${target}.tmp`;
  rmSync(temp, { recursive: true, force: true });
  mkdirSync(temp, { recursive: true });
  try {
    for (const name of DATABASES) if (has(name)) snapshotDb(join(source, name), join(temp, name));
    for (const name of FILES) if (has(name)) copyFileSync(join(source, name), join(temp, name));
    if (has(REPORTS)) cpSync(join(source, REPORTS), join(temp, REPORTS), { recursive: true });
    renameSync(temp, target);
  } catch (error) {
    rmSync(temp, { recursive: true, force: true });
    throw error;
  }
  const pending = readState(dataDir).pendingRestoreId;
  for (const old of backupsToDelete(listIds(dataDir)))
    if (old !== pending) rmSync(join(backupsDir(dataDir), old), { recursive: true, force: true });
  const createdAt = parseBackupId(id)?.createdAt ?? now.toISOString();
  return { id, kind, createdAt, sizeBytes: folderSize(target) };
}

/** 恢复后让数字员工先停着，免得按旧设置自动去改店铺。 */
function pauseEmployees(file: string): void {
  let raw: unknown = {};
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    // 没有或坏了：按默认设置，只加上暂停。
  }
  const state = (raw && typeof raw === "object" ? raw : {}) as { settings?: object };
  const next = { ...state, settings: { ...state.settings, paused: true } };
  writeFileSync(file, JSON.stringify(next, null, 2), "utf8");
}

/**
 * 启动时、打开数据库之前调用：把选好的那份备份换上去。
 * 先把备份复制到临时目录并检查，再逐个换；中途出错就全部换回原来的。
 */
export function applyPendingRestore(dataDir: string, now: Date, logger: Log): void {
  const state = readState(dataDir);
  const id = state.pendingRestoreId;
  if (!id) return;
  const finish = (ok: boolean, message: string) =>
    writeState(dataDir, { lastRestore: { at: now.toISOString(), ok, message } });
  const target = ecomDir(dataDir);
  const staging = join(backupsDir(dataDir), "restore.tmp");
  const replaced = join(backupsDir(dataDir), `replaced-${now.getTime()}`);
  const undo: Array<() => void> = [];
  try {
    const parsed = parseBackupId(id);
    const source = join(backupsDir(dataDir), id);
    if (!parsed || !existsSync(source)) throw new BackupError("这份备份已经不在了");
    rmSync(staging, { recursive: true, force: true });
    cpSync(source, staging, { recursive: true });
    for (const name of DATABASES)
      if (existsSync(join(staging, name)) && !isHealthy(join(staging, name)))
        throw new BackupError("这份备份里的数据文件坏了，请换一份");
    // 备份里没有员工设置（那时还没用过）就沿用现在的，但一样先暂停。
    const staff = join(staging, "employees.json");
    if (!existsSync(staff) && existsSync(join(target, "employees.json")))
      copyFileSync(join(target, "employees.json"), staff);
    pauseEmployees(staff);

    mkdirSync(target, { recursive: true });
    mkdirSync(replaced, { recursive: true });
    for (const name of [...DATABASES, ...FILES, REPORTS]) {
      if (!existsSync(join(staging, name))) continue;
      const isDb = (DATABASES as readonly string[]).includes(name);
      // 数据库旁边的 -wal / -shm 属于旧库，必须一起挪走，否则会被套到恢复回来的库上。
      for (const old of isDb ? [name, `${name}-wal`, `${name}-shm`] : [name]) {
        if (!existsSync(join(target, old))) continue;
        renameSync(join(target, old), join(replaced, old));
        undo.push(() => renameSync(join(replaced, old), join(target, old)));
      }
      renameSync(join(staging, name), join(target, name));
      undo.push(() => rmSync(join(target, name), { recursive: true, force: true }));
    }
    finish(true, "已恢复。数字员工已全部暂停，请看过数据再恢复上岗");
    logger.info(`[ecom-backup] 已恢复 ${id}`);
  } catch (error) {
    let undone = true;
    for (const step of undo.reverse()) {
      try {
        step();
      } catch (undoError) {
        undone = false;
        logger.warn("[ecom-backup] 换回原来的文件失败", undoError);
      }
    }
    const reason = error instanceof BackupError ? error.message : "文件读写出错";
    finish(
      false,
      undone
        ? `没有恢复：${reason}。现在用的还是原来的数据`
        : `恢复中断：${reason}。原来的文件在 ecom-backups 文件夹里，请导出问题报告联系我们`,
    );
    logger.warn("[ecom-backup] 恢复失败", error);
  } finally {
    rmSync(staging, { recursive: true, force: true });
    const olds = readdirSync(backupsDir(dataDir))
      .filter((name) => /^replaced-\d+$/.test(name))
      .sort()
      .reverse();
    for (const name of olds.slice(KEEP_REPLACED))
      rmSync(join(backupsDir(dataDir), name), { recursive: true, force: true });
  }
}

export function createBackupService(options: {
  dataDir(): string;
  now(): Date;
  logger: Log;
  /** 发现数据文件损坏时提醒一次。 */
  onDamaged(message: string): void;
}) {
  let lastError: string | null = null;
  let warned = false;

  function run(kind: BackupKind): BackupItem | null {
    try {
      const item = createBackup(options.dataDir(), kind, options.now());
      lastError = null;
      return item;
    } catch (error) {
      lastError =
        error instanceof BackupError ? error.message : "备份失败：磁盘可能满了或没有写入权限";
      options.logger.warn("[ecom-backup] 备份失败", error);
      if (lastError === DAMAGED && !warned) {
        warned = true;
        options.onDamaged(DAMAGED);
      }
      throw error instanceof BackupError ? error : new BackupError(lastError);
    }
  }
  function view(): BackupView {
    const dataDir = options.dataDir();
    const state = readState(dataDir);
    const items = listIds(dataDir).map((id) => ({
      id,
      kind: parseBackupId(id)?.kind ?? "auto",
      createdAt: parseBackupId(id)?.createdAt ?? "",
      sizeBytes: folderSize(join(backupsDir(dataDir), id)),
    }));
    return {
      items,
      pendingRestoreId: state.pendingRestoreId ?? null,
      lastError,
      lastRestore: state.lastRestore ?? null,
    };
  }

  return {
    view,
    create(): BackupView {
      if (!run("manual")) throw new BackupError("还没有可以备份的数据");
      return view();
    },
    /** 选一份等下次启动恢复；传 null 取消。 */
    requestRestore(input: unknown): BackupView {
      const dataDir = options.dataDir();
      const { pendingRestoreId: _old, ...rest } = readState(dataDir);
      if (input === null) {
        writeState(dataDir, rest);
        return view();
      }
      if (!parseBackupId(input) || !listIds(dataDir).includes(input as string))
        throw new BackupError("这份备份已经不在了");
      // 先登记，再备份当前数据：清理旧备份时不会删掉正要恢复的这份。
      writeState(dataDir, { ...rest, pendingRestoreId: input as string });
      try {
        run("before");
      } catch {
        // 当前数据可能就是坏的才要恢复；换下来的原文件另外会留着。
      }
      return view();
    },
    /** 今天没备份过就备份一次。 */
    tick(): void {
      if (!autoBackupDue(listIds(options.dataDir()), options.now())) return;
      try {
        run("auto");
      } catch {
        // run 里已经记下原因，下一轮再试。
      }
    },
    /** 启动一分钟后开始，之后每半小时看一次。 */
    start(): () => void {
      const first = setTimeout(() => this.tick(), 60_000);
      const timer = setInterval(() => this.tick(), 30 * 60_000);
      first.unref?.();
      timer.unref?.();
      return () => {
        clearTimeout(first);
        clearInterval(timer);
      };
    },
    folder(): string {
      const dir = backupsDir(options.dataDir());
      mkdirSync(dir, { recursive: true });
      return dir;
    },
  };
}

export function registerBackupIpc(options: {
  ipcMain: IpcMain;
  backups: ReturnType<typeof createBackupService>;
  openFolder(path: string): Promise<unknown>;
  logger: Log;
}): void {
  const { ipcMain, backups } = options;
  const guard = async <T>(work: () => T | Promise<T>): Promise<ShopsBridgeResult<T>> => {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      if (error instanceof BackupError) return { ok: false, message: error.message };
      options.logger.warn("[ecom-backup] failed", error);
      return { ok: false, message: "备份操作失败，请重试" };
    }
  };
  ipcMain.handle(ECOM_SHOPS_CHANNELS.backupView, () => guard(() => backups.view()));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.backupCreate, () => guard(() => backups.create()));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.backupRestore, (_event, id: unknown) =>
    guard(() => backups.requestRestore(id)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.backupFolder, () =>
    guard(async () => {
      await options.openFolder(backups.folder());
      return null;
    }),
  );
}
