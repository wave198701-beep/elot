// EcomPilot 1.0 试用：店铺数据备份与恢复、首次使用引导的判断。
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { autoBackupDue, backupId, backupsToDelete, parseBackupId } from "@ecom/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyPendingRestore,
  createBackup,
  createBackupService,
} from "../src/main/ecom-shops/backup.js";
import { startGuideSteps } from "../../ui/src/ecom/startGuide.js";

const at = (iso: string) => new Date(iso);
const T1 = at("2026-12-20T02:00:00Z");
const T2 = at("2026-12-21T02:00:00Z");
const logger = { info: vi.fn(), warn: vi.fn() };
let dir: string;
const ecom = (name: string) => join(dir, "ecom", name);

function setShop(name: string): void {
  const db = new DatabaseSync(ecom("ecom.db"));
  db.exec("PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS shops (name TEXT)");
  db.exec("DELETE FROM shops");
  db.prepare("INSERT INTO shops VALUES (?)").run(name);
  db.close();
}
function readShop(): unknown {
  const db = new DatabaseSync(ecom("ecom.db"));
  try {
    return (db.prepare("SELECT name FROM shops").get() as { name: string }).name;
  } finally {
    db.close();
  }
}
const service = (now: Date, onDamaged = vi.fn()) =>
  createBackupService({ dataDir: () => dir, now: () => now, logger, onDamaged });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ecom-backup-"));
  mkdirSync(join(dir, "ecom"));
  logger.warn.mockClear();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("备份编号和保留", () => {
  it("编号用北京时间，能解回来；乱写的不认", () => {
    const id = backupId(at("2026-12-20T17:00:05Z"), "auto");
    expect(id).toBe("20261221-010005-auto");
    expect(parseBackupId(id)).toMatchObject({ day: "2026-12-21", kind: "auto" });
    expect(parseBackupId("../ecom")).toBeNull();
    expect(parseBackupId("20261221-010005-auto/..")).toBeNull();
  });
  it("自动的留 14 份，不影响手动的；按北京时间一天一次", () => {
    const autos = Array.from({ length: 16 }, (_, i) =>
      backupId(at(`2026-12-${String(i + 1).padStart(2, "0")}T02:00:00Z`), "auto"),
    );
    const manual = backupId(at("2026-01-01T02:00:00Z"), "manual");
    expect(backupsToDelete([...autos, manual, "别人的文件夹"])).toEqual([autos[1], autos[0]]);
    expect(autoBackupDue([backupId(T1, "auto")], T1)).toBe(false);
    expect(autoBackupDue([backupId(T1, "auto")], T2)).toBe(true);
    expect(autoBackupDue([backupId(T2, "manual")], T2)).toBe(true);
  });
});

describe("备份和恢复", () => {
  it("没有数据时不建空备份", () => {
    expect(createBackup(dir, "auto", T1)).toBeNull();
    expect(existsSync(join(dir, "ecom-backups"))).toBe(false);
  });

  it("数据库正开着也能备份；审批单、团队登录不进备份", () => {
    setShop("甲");
    for (const f of ["approvals.json", "team-server.json", "competitors.json"])
      writeFileSync(ecom(f), "{}");
    const open = new DatabaseSync(ecom("ecom.db"));
    open.prepare("INSERT INTO shops VALUES ('还在 WAL 里')").run();
    const item = createBackup(dir, "manual", T1);
    open.close();
    const files = readdirSync(join(dir, "ecom-backups", item!.id)).sort();
    expect(files).toEqual(["competitors.json", "ecom.db"]);
    const copy = new DatabaseSync(join(dir, "ecom-backups", item!.id, "ecom.db"));
    expect(copy.prepare("SELECT count(*) AS n FROM shops").get()).toEqual({ n: 2 });
    copy.close();
  });

  it("选好后下次启动才换；换完数字员工全部暂停，原文件留着，还能换回来", () => {
    setShop("旧");
    writeFileSync(
      ecom("employees.json"),
      JSON.stringify({ settings: { paused: false, replyTone: "亲切" }, lastRuns: {} }),
    );
    const s = service(T1);
    const id = s.create().items[0]!.id;
    setShop("新");
    const later = service(T2);
    const view = later.requestRestore(id);
    expect(view.pendingRestoreId).toBe(id);
    expect(view.items.map((i) => i.kind)).toEqual(["before", "manual"]);
    expect(readShop()).toBe("新");

    applyPendingRestore(dir, T2, logger);
    expect(readShop()).toBe("旧");
    expect(JSON.parse(readFileSync(ecom("employees.json"), "utf8")).settings).toEqual({
      paused: true,
      replyTone: "亲切",
    });
    expect(later.view()).toMatchObject({ pendingRestoreId: null, lastRestore: { ok: true } });
    expect(readdirSync(join(dir, "ecom-backups")).some((n) => n.startsWith("replaced-"))).toBe(
      true,
    );
    // 没有再选，下次启动不会重复恢复。
    setShop("恢复后又改了");
    applyPendingRestore(dir, T2, logger);
    expect(readShop()).toBe("恢复后又改了");

    later.requestRestore(view.items[0]!.id);
    applyPendingRestore(dir, at("2026-12-21T03:00:00Z"), logger);
    expect(readShop()).toBe("新");
  });

  it("可以取消；不存在或乱写的编号不接受", () => {
    setShop("甲");
    const s = service(T1);
    const id = s.create().items[0]!.id;
    const later = service(T2);
    later.requestRestore(id);
    expect(later.requestRestore(null).pendingRestoreId).toBeNull();
    expect(() => later.requestRestore("../../x")).toThrow("不在了");
    expect(() => later.requestRestore(backupId(T2, "auto"))).toThrow("不在了");
    applyPendingRestore(dir, T2, logger);
    expect(readShop()).toBe("甲");
  });

  it("现在的数据库坏了：不备份、提醒一次、旧备份不动，而且能恢复回来", () => {
    setShop("好的");
    const id = service(T1).create().items[0]!.id;
    writeFileSync(ecom("ecom.db"), "x".repeat(8192));
    const onDamaged = vi.fn();
    const s = service(T2, onDamaged);
    s.tick();
    s.tick();
    expect(onDamaged).toHaveBeenCalledTimes(1);
    expect(s.view().lastError).toContain("已损坏");
    expect(s.view().items.map((i) => i.id)).toEqual([id]);
    s.requestRestore(id);
    applyPendingRestore(dir, T2, logger);
    expect(readShop()).toBe("好的");
  });

  it("备份本身坏了：不换，说清楚还是原来的数据", () => {
    setShop("旧");
    const id = service(T1).create().items[0]!.id;
    setShop("新");
    writeFileSync(join(dir, "ecom-backups", id, "ecom.db"), "坏".repeat(4000));
    const s = service(T2);
    s.requestRestore(id);
    applyPendingRestore(dir, T2, logger);
    expect(readShop()).toBe("新");
    expect(s.view().lastRestore).toMatchObject({ ok: false });
    expect(s.view().lastRestore?.message).toContain("还是原来的数据");
    expect(s.view().pendingRestoreId).toBeNull();
  });

  it("换到一半出错：全部换回原来的", () => {
    setShop("旧");
    writeFileSync(ecom("webhooks.json"), "旧推送");
    const id = service(T1).create().items[0]!.id;
    setShop("新");
    writeFileSync(ecom("webhooks.json"), "新推送");
    service(T2).requestRestore(id);
    // 让「换下来的文件」里已经有同名的非空文件夹，挪 webhooks.json 时必然失败。
    const blocker = join(dir, "ecom-backups", `replaced-${T2.getTime()}`, "webhooks.json");
    mkdirSync(blocker, { recursive: true });
    writeFileSync(join(blocker, "x"), "x");
    applyPendingRestore(dir, T2, logger);
    expect(readShop()).toBe("新");
    expect(readFileSync(ecom("webhooks.json"), "utf8")).toBe("新推送");
    expect(service(T2).view().lastRestore?.ok).toBe(false);
  });
});

describe("首次使用引导", () => {
  const models = (hasKey: boolean, employees = "auto") =>
    ({ employees, providers: [{ hasKey }] }) as never;
  const shop = (status: string) => ({ login: { status } }) as never;
  const report = [{}] as never;
  const states = (input: Parameters<typeof startGuideSteps>[0]) =>
    startGuideSteps(input).map((s) => s.state);
  it("按实际情况打勾；没采集到数据的空日报不算做完", () => {
    expect(
      states({ models: models(false), shops: [], reports: report, collected: "skipped" }),
    ).toEqual(["todo", "todo", "todo"]);
    expect(
      states({
        models: models(true),
        shops: [shop("never_opened")],
        reports: report,
        collected: "needs_human",
      }),
    ).toEqual(["done", "half", "todo"]);
    expect(
      states({
        models: models(false, "claude"),
        shops: [shop("expired"), shop("logged_in")],
        reports: report,
        collected: "ok",
      }),
    ).toEqual(["done", "done", "done"]);
  });
});
