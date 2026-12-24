// 竞品关注列表（M2-7）：存在 <数据目录>/ecom/competitors.json。每个店铺最多 50 个。
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { type CompetitorWatch, MAX_COMPETITORS_PER_SHOP } from "@ecom/core";

export class CompetitorError extends Error {}

export function createCompetitorStore(options: { dataDir(): string; now(): Date }) {
  const file = () => join(options.dataDir(), "ecom", "competitors.json");
  let queue: Promise<unknown> = Promise.resolve();

  async function load(): Promise<CompetitorWatch[]> {
    try {
      const data = JSON.parse(await readFile(file(), "utf8")) as { items?: unknown };
      if (!Array.isArray(data.items)) return [];
      return data.items.filter(
        (w): w is CompetitorWatch =>
          typeof w === "object" &&
          w !== null &&
          typeof (w as CompetitorWatch).shopId === "string" &&
          /^\d{5,20}$/.test(String((w as CompetitorWatch).itemId)) &&
          typeof (w as CompetitorWatch).label === "string",
      );
    } catch {
      return [];
    }
  }
  async function save(items: CompetitorWatch[]): Promise<void> {
    await mkdir(dirname(file()), { recursive: true });
    const tmp = `${file()}.tmp`;
    await writeFile(tmp, JSON.stringify({ items }, null, 2), "utf8");
    await rename(tmp, file());
  }
  // 写操作排队，避免同时改丢数据。
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  return {
    async list(shopId?: string): Promise<CompetitorWatch[]> {
      const items = await load();
      return shopId === undefined ? items : items.filter((w) => w.shopId === shopId);
    },
    add(input: { shopId: string; itemId: string; label: string }): Promise<CompetitorWatch> {
      return serial(async () => {
        const items = await load();
        const existing = items.find((w) => w.shopId === input.shopId && w.itemId === input.itemId);
        if (existing) {
          if (input.label && input.label !== existing.label) {
            existing.label = input.label.slice(0, 40);
            await save(items);
          }
          return existing;
        }
        if (items.filter((w) => w.shopId === input.shopId).length >= MAX_COMPETITORS_PER_SHOP) {
          throw new CompetitorError(`每个店铺最多关注 ${MAX_COMPETITORS_PER_SHOP} 个竞品`);
        }
        const watch: CompetitorWatch = {
          shopId: input.shopId,
          itemId: input.itemId,
          label: input.label.slice(0, 40),
          addedAt: options.now().toISOString(),
        };
        await save([...items, watch]);
        return watch;
      });
    },
    remove(shopId: string, itemId: string): Promise<boolean> {
      return serial(async () => {
        const items = await load();
        const next = items.filter((w) => !(w.shopId === shopId && w.itemId === itemId));
        if (next.length === items.length) return false;
        await save(next);
        return true;
      });
    },
  };
}
