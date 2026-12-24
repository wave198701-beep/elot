// 定时生成日报（M2-5）：每分钟看一次是否到点；开机后先补跑错过的日期（最多 7 天）。
import { dueReportDates, type ScheduleSettings } from "@ecom/core";

export interface SchedulerDeps {
  now(): Date;
  schedule(): Promise<ScheduleSettings>;
  lastRunDate(): Promise<string | undefined>;
  setLastRunDate(date: string): Promise<void>;
  existingDates(): Promise<string[]>;
  generate(date: string): Promise<void>;
  /** 生成完一份后调用（M2-6 推送用）。出错只记日志，不影响下一份。 */
  afterGenerate?(date: string): Promise<void>;
  logger: { warn(message: string, error?: unknown): void; info?(message: string): void };
}

export function createReportScheduler(deps: SchedulerDeps) {
  let running: Promise<string[]> | null = null;

  async function runOnce(): Promise<string[]> {
    const dates = dueReportDates({
      now: deps.now(),
      settings: await deps.schedule(),
      lastRunDate: await deps.lastRunDate(),
      existingDates: new Set(await deps.existingDates()),
    });
    const done: string[] = [];
    for (const date of dates) {
      try {
        await deps.generate(date);
      } catch (error) {
        deps.logger.warn(`[ecom-scheduler] 生成 ${date} 日报失败`, error);
        break;
      }
      await deps.setLastRunDate(date);
      done.push(date);
      try {
        await deps.afterGenerate?.(date);
      } catch (error) {
        deps.logger.warn(`[ecom-scheduler] ${date} 日报生成后的推送失败`, error);
      }
    }
    return done;
  }

  return {
    /** 检查一次（同时只跑一个）。返回这次生成的日期。 */
    tick(): Promise<string[]> {
      if (!running) {
        running = runOnce().finally(() => {
          running = null;
        });
      }
      return running;
    },
    /** 启动：马上检查一次（补跑），之后每 intervalMs 检查一次。返回停止函数。 */
    start(intervalMs = 60_000): () => void {
      void this.tick();
      const timer = setInterval(() => void this.tick(), intervalMs);
      timer.unref?.();
      return () => clearInterval(timer);
    },
  };
}
