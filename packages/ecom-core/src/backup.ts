// 店铺数据备份（1.0 试用）：备份的编号、保留规则和给界面看的内容。真正读写文件在主进程 backup.ts。

/** auto：每天自动；manual：人点的；before：恢复之前先存的一份。 */
export type BackupKind = "auto" | "manual" | "before";

export interface BackupItem {
  id: string;
  kind: BackupKind;
  /** ISO 时间。 */
  createdAt: string;
  sizeBytes: number;
}

export interface BackupView {
  /** 新的在前。 */
  items: BackupItem[];
  /** 已选好、等下次打开软件时恢复的备份。 */
  pendingRestoreId: string | null;
  /** 最近一次备份没成功的原因；成功后清空。 */
  lastError: string | null;
  /** 最近一次恢复的结果。 */
  lastRestore: { at: string; ok: boolean; message: string } | null;
}

/** 每种备份最多留几份。 */
export const BACKUP_KEEP: Readonly<Record<BackupKind, number>> = {
  auto: 14,
  manual: 10,
  before: 3,
};

const ID = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(auto|manual|before)$/;

/** 编号里的时间是北京时间。 */
export function backupId(at: Date, kind: BackupKind): string {
  const stamp = new Date(at.getTime() + 8 * 3_600_000).toISOString().slice(0, 19);
  return `${stamp.replace(/[-:]/g, "").replace("T", "-")}-${kind}`;
}

export function parseBackupId(
  id: unknown,
): { kind: BackupKind; createdAt: string; day: string } | null {
  const m = typeof id === "string" ? ID.exec(id) : null;
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  const at = new Date(`${day}T${m[4]}:${m[5]}:${m[6]}+08:00`);
  if (Number.isNaN(at.getTime())) return null;
  return { kind: m[7] as BackupKind, createdAt: at.toISOString(), day };
}

/** 该删哪些：同一种只留最新的几份；认不出的编号不碰。 */
export function backupsToDelete(ids: readonly string[]): string[] {
  const out: string[] = [];
  for (const kind of ["auto", "manual", "before"] as const) {
    const same = ids
      .filter((id) => parseBackupId(id)?.kind === kind)
      .sort()
      .reverse();
    out.push(...same.slice(BACKUP_KEEP[kind]));
  }
  return out;
}

/** 今天（北京时间）还没有自动备份。 */
export function autoBackupDue(ids: readonly string[], now: Date): boolean {
  const today = parseBackupId(backupId(now, "auto"))?.day;
  return !ids.some((id) => {
    const parsed = parseBackupId(id);
    return parsed?.kind === "auto" && parsed.day === today;
  });
}
