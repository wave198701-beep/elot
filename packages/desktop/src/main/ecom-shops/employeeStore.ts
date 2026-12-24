// M5-1 数字员工：设置（上岗、试用期、全部暂停）、每个任务上次定时运行的时间、执行记录、去重备忘。
// 存在 <数据目录>/ecom/employees.json 和 employee-runs.json；写入先写临时文件再改名，写操作排队。
// M5-2：评价、退款的分类结果存 employee-labels.json（按 店铺:记录键），原始数据不改。
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  type ClassifyKind,
  type ClassifyLabel,
  type EmployeeRun,
  type EmployeeSettings,
  type EmployeeTaskId,
  isEmployeeTaskId,
  normalizeEmployeeSettings,
} from "@ecom/core";

/** 最多留多少条执行记录。 */
export const MAX_EMPLOYEE_RUNS = 300;
/** 去重备忘最多留多少条（巡检推过的告警、竞品降价）。 */
const MAX_MEMO = 500;
/** 每种分类结果最多留多少条。 */
export const MAX_LABELS = 3000;

export type StoredLabel = ClassifyLabel & { at: string };
type LabelsFile = Partial<Record<ClassifyKind, Record<string, StoredLabel>>>;

interface StateFile {
  settings: EmployeeSettings;
  lastRuns: Partial<Record<EmployeeTaskId, string>>;
  /** key → 记下的时间（ISO）。 */
  memo: Record<string, string>;
}

export function createEmployeeStore(options: { dataDir(): string }) {
  const stateFile = () => join(options.dataDir(), "ecom", "employees.json");
  const runsFile = () => join(options.dataDir(), "ecom", "employee-runs.json");
  const labelsFile = () => join(options.dataDir(), "ecom", "employee-labels.json");
  const loadLabels = async (): Promise<LabelsFile> => {
    const raw = await readJson(labelsFile());
    return raw && typeof raw === "object" ? (raw as LabelsFile) : {};
  };
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  async function readJson(file: string): Promise<unknown> {
    try {
      return JSON.parse(await readFile(file, "utf8")) as unknown;
    } catch {
      return null;
    }
  }
  async function writeJson(file: string, data: unknown): Promise<void> {
    await mkdir(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
    await rename(tmp, file);
  }

  async function loadState(): Promise<StateFile> {
    const raw = (await readJson(stateFile())) as Partial<StateFile> | null;
    const lastRuns: Partial<Record<EmployeeTaskId, string>> = {};
    for (const [id, at] of Object.entries(raw?.lastRuns ?? {}))
      if (isEmployeeTaskId(id) && typeof at === "string") lastRuns[id] = at;
    const memo: Record<string, string> = {};
    for (const [key, at] of Object.entries(raw?.memo ?? {}))
      if (typeof at === "string") memo[key] = at;
    return { settings: normalizeEmployeeSettings(raw?.settings), lastRuns, memo };
  }

  async function loadRuns(): Promise<EmployeeRun[]> {
    const raw = (await readJson(runsFile())) as { runs?: unknown } | null;
    return Array.isArray(raw?.runs)
      ? (raw.runs as EmployeeRun[]).filter((r) => isEmployeeTaskId(r?.taskId))
      : [];
  }

  return {
    state: () => serial(loadState),

    /** 改设置（patch 函数在读到的最新设置上改）。 */
    updateSettings(patch: (settings: EmployeeSettings) => void): Promise<EmployeeSettings> {
      return serial(async () => {
        const state = await loadState();
        patch(state.settings);
        await writeJson(stateFile(), state);
        return state.settings;
      });
    },

    setLastRun(taskId: EmployeeTaskId, at: string): Promise<void> {
      return serial(async () => {
        const state = await loadState();
        state.lastRuns[taskId] = at;
        await writeJson(stateFile(), state);
      });
    },

    /** 备忘里没有的 key（巡检去重用）。 */
    async unseen(keys: readonly string[]): Promise<string[]> {
      const { memo } = await serial(loadState);
      return keys.filter((key) => memo[key] === undefined);
    },

    remember(keys: readonly string[], at: string): Promise<void> {
      if (keys.length === 0) return Promise.resolve();
      return serial(async () => {
        const state = await loadState();
        for (const key of keys) state.memo[key] = at;
        const entries = Object.entries(state.memo).sort((a, b) => b[1].localeCompare(a[1]));
        state.memo = Object.fromEntries(entries.slice(0, MAX_MEMO));
        await writeJson(stateFile(), state);
      });
    },

    runs: () => serial(loadRuns),

    /** 这些键已有的分类结果。 */
    async labels(kind: ClassifyKind, keys: readonly string[]): Promise<Map<string, StoredLabel>> {
      const all = (await serial(loadLabels))[kind] ?? {};
      const out = new Map<string, StoredLabel>();
      for (const key of keys) if (all[key]) out.set(key, all[key]);
      return out;
    },

    saveLabels(kind: ClassifyKind, entries: ReadonlyMap<string, StoredLabel>): Promise<void> {
      if (entries.size === 0) return Promise.resolve();
      return serial(async () => {
        const file = await loadLabels();
        const merged = { ...file[kind], ...Object.fromEntries(entries) };
        const sorted = Object.entries(merged).sort((a, b) => b[1].at.localeCompare(a[1].at));
        file[kind] = Object.fromEntries(sorted.slice(0, MAX_LABELS));
        await writeJson(labelsFile(), file);
      });
    },

    /** 新增或更新一条执行记录（按 id），新的在前。 */
    saveRun(run: EmployeeRun): Promise<void> {
      return serial(async () => {
        const runs = (await loadRuns()).filter((r) => r.id !== run.id);
        runs.unshift(run);
        runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
        await writeJson(runsFile(), { runs: runs.slice(0, MAX_EMPLOYEE_RUNS) });
      });
    },

    /** 软件上次退出时还在「进行中」的记录改成失败。 */
    markInterrupted(at: string): Promise<void> {
      return serial(async () => {
        const runs = await loadRuns();
        if (!runs.some((r) => r.status === "running")) return;
        for (const r of runs) {
          if (r.status !== "running") continue;
          r.status = "failed";
          r.summary = "软件关闭时这次还没做完";
          r.finishedAt = at;
        }
        await writeJson(runsFile(), { runs });
      });
    },
  };
}

export type EmployeeStore = ReturnType<typeof createEmployeeStore>;
