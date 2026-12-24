// M5-3 审批收件箱：审批单存 <数据目录>/ecom/approvals.json（最多 300 张，新的在前），
// 点过「最后那一下」的时间存在同一个文件（每小时次数护栏用），截图存 ecom/approvals/<审批单>/。
// 写入先写临时文件再改名，写操作排队。
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { type ApprovalItem, expireApprovals, SHOP_ACTION_KINDS } from "@ecom/core";

export const MAX_APPROVALS = 300;
/** 写操作时间最多留多少条。 */
const MAX_WRITE_LOG = 200;

interface ApprovalFile {
  items: ApprovalItem[];
  writes: string[];
}

export function createApprovalStore(options: { dataDir(): string; now(): Date }) {
  const file = () => join(options.dataDir(), "ecom", "approvals.json");
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  async function load(): Promise<ApprovalFile> {
    try {
      const raw = JSON.parse(await readFile(file(), "utf8")) as Partial<ApprovalFile>;
      const items = Array.isArray(raw.items)
        ? raw.items.filter(
            (i): i is ApprovalItem =>
              Boolean(i) &&
              typeof i.id === "string" &&
              (SHOP_ACTION_KINDS as readonly string[]).includes(i.kind),
          )
        : [];
      const writes = Array.isArray(raw.writes)
        ? raw.writes.filter((w): w is string => typeof w === "string")
        : [];
      return { items, writes };
    } catch {
      return { items: [], writes: [] };
    }
  }
  async function save(data: ApprovalFile): Promise<void> {
    const target = file();
    await mkdir(dirname(target), { recursive: true });
    data.items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    data.items = data.items.slice(0, MAX_APPROVALS);
    data.writes = data.writes.slice(-MAX_WRITE_LOG);
    await writeFile(`${target}.tmp`, JSON.stringify(data, null, 2), "utf8");
    await rename(`${target}.tmp`, target);
  }

  /** 读出来先做过期处理（有变化就存回去）。 */
  async function current(): Promise<ApprovalFile> {
    const data = await load();
    if (expireApprovals(data.items, options.now()) > 0) await save(data);
    return data;
  }

  return {
    list: () => serial(async () => (await current()).items),

    /** 已经有这些去重键的审批单了吗（任何状态都算：拒绝过的也不再出）。 */
    async existingKeys(): Promise<Set<string>> {
      return new Set((await serial(load)).items.map((i) => i.dedupeKey));
    },

    /** 加新审批单（去重键已有的跳过）；返回加了几张。 */
    add(items: readonly ApprovalItem[]): Promise<number> {
      if (items.length === 0) return Promise.resolve(0);
      return serial(async () => {
        const data = await current();
        const keys = new Set(data.items.map((i) => i.dedupeKey));
        const fresh = items.filter((i) => {
          if (keys.has(i.dedupeKey)) return false;
          keys.add(i.dedupeKey);
          return true;
        });
        data.items.push(...fresh);
        if (fresh.length > 0) await save(data);
        return fresh.length;
      });
    },

    /** 改一张审批单（patch 在最新的数据上改）；没有这张返回 null。 */
    update(id: string, patch: (item: ApprovalItem) => void): Promise<ApprovalItem | null> {
      return serial(async () => {
        const data = await current();
        const item = data.items.find((i) => i.id === id);
        if (!item) return null;
        patch(item);
        await save(data);
        return { ...item };
      });
    },

    writes: () => serial(async () => (await load()).writes),

    logWrite(at: string): Promise<void> {
      return serial(async () => {
        const data = await load();
        data.writes.push(at);
        await save(data);
      });
    },

    /** 截图存档，返回文件名。 */
    async saveShot(id: string, name: string, png: Buffer): Promise<string> {
      const safeId = id.replace(/[^\w-]/g, "");
      const dir = join(options.dataDir(), "ecom", "approvals", safeId);
      await mkdir(dir, { recursive: true });
      const fileName = `${name.replace(/[^\w-]/g, "")}.png`;
      await writeFile(join(dir, fileName), png);
      return fileName;
    },
  };
}

export type ApprovalStore = ReturnType<typeof createApprovalStore>;
