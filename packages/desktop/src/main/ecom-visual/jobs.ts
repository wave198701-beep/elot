// 出图账单：<数据目录>/ecom/visual.db，一种风格一条。只存模型、张数、费用、成败、文件路径，不存 Key 和图片内容。
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { VisualErrorCode, VisualJob, VisualJobStatus, VisualProvider } from "@ecom/core";

export function visualDbPath(dataDir: string): string {
  return join(dataDir, "ecom", "visual.db");
}

type Row = {
  id: string;
  created_at: string;
  finished_at: string | null;
  shop_id: string | null;
  kind: string;
  provider: string;
  model: string;
  style: string;
  requested: number;
  produced: number;
  status: string;
  error_code: string | null;
  error_message: string | null;
  estimated_cost: number | null;
  outputs: string;
  request_id: string | null;
};

function toJob(row: Row): VisualJob {
  return {
    id: row.id,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    shopId: row.shop_id,
    kind: row.kind === "detail_screen" || row.kind === "video" ? row.kind : "main_image",
    provider: row.provider as VisualProvider,
    model: row.model,
    style: row.style,
    requested: row.requested,
    produced: row.produced,
    status: row.status as VisualJobStatus,
    errorCode: row.error_code as VisualErrorCode | null,
    errorMessage: row.error_message,
    estimatedCost: row.estimated_cost,
    outputs: JSON.parse(row.outputs) as string[],
    requestId: row.request_id,
  };
}

export function openVisualJobs(file: string) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS visual_jobs (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      finished_at TEXT,
      shop_id TEXT,
      kind TEXT NOT NULL,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      style TEXT NOT NULL,
      requested INTEGER NOT NULL,
      produced INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      error_code TEXT,
      error_message TEXT,
      estimated_cost REAL,
      outputs TEXT NOT NULL DEFAULT '[]',
      request_id TEXT
    );
    CREATE INDEX IF NOT EXISTS visual_jobs_created ON visual_jobs (created_at DESC);
  `);
  // 上次退出时还没跑完的，记为中断（服务商那边可能已经出图计费，请求编号留着对账）。
  // 已提交的视频任务：服务商那边多半会继续生成并计费，费用记"未知"，提示凭任务编号去控制台查。
  db.prepare(
    "UPDATE visual_jobs SET status = 'failed', error_code = 'cancelled', estimated_cost = NULL, error_message = '软件退出，停止等待。视频任务已提交，服务商可能仍会生成并计费，可凭任务编号到控制台查看' WHERE status = 'running' AND kind = 'video' AND request_id IS NOT NULL",
  ).run();
  db.prepare(
    "UPDATE visual_jobs SET status = 'failed', error_code = 'cancelled', error_message = '软件退出，生成中断' WHERE status = 'running'",
  ).run();

  return {
    insert(job: VisualJob): void {
      db.prepare(
        `INSERT INTO visual_jobs (id, created_at, finished_at, shop_id, kind, provider, model, style, requested,
           produced, status, error_code, error_message, estimated_cost, outputs, request_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        job.id,
        job.createdAt,
        job.finishedAt,
        job.shopId,
        job.kind,
        job.provider,
        job.model,
        job.style,
        job.requested,
        job.produced,
        job.status,
        job.errorCode,
        job.errorMessage,
        job.estimatedCost,
        JSON.stringify(job.outputs),
        job.requestId,
      );
    },
    finish(
      id: string,
      patch: Pick<
        VisualJob,
        | "finishedAt"
        | "produced"
        | "status"
        | "errorCode"
        | "errorMessage"
        | "estimatedCost"
        | "outputs"
        | "requestId"
      >,
    ): void {
      db.prepare(
        `UPDATE visual_jobs SET finished_at = ?, produced = ?, status = ?, error_code = ?, error_message = ?,
           estimated_cost = ?, outputs = ?, request_id = ? WHERE id = ?`,
      ).run(
        patch.finishedAt,
        patch.produced,
        patch.status,
        patch.errorCode,
        patch.errorMessage,
        patch.estimatedCost,
        JSON.stringify(patch.outputs),
        patch.requestId,
        id,
      );
    },
    list(limit = 200): VisualJob[] {
      const rows = db
        .prepare("SELECT * FROM visual_jobs ORDER BY created_at DESC, rowid DESC LIMIT ?")
        .all(Math.max(1, Math.min(limit, 2000))) as unknown as Row[];
      return rows.map(toJob);
    },
    get(id: string): VisualJob | null {
      const row = db.prepare("SELECT * FROM visual_jobs WHERE id = ?").get(id) as unknown as
        | Row
        | undefined;
      return row ? toJob(row) : null;
    },
    close(): void {
      db.close();
    },
  };
}

export type VisualJobs = ReturnType<typeof openVisualJobs>;
