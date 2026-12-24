// 限速与每日配额：同一店铺、同一适配器（同站）两次采集之间至少隔 minIntervalMs，每天（北京时间）最多 dailyQuota 次。
// 纯内存状态，不依赖 Electron；时间由调用方传入，便于测试。

export interface RateLimit {
  minIntervalMs: number;
  dailyQuota: number;
}

export type RateDecision =
  | { ok: true; usedToday: number }
  | { ok: false; reason: "rate_limited"; retryAfterMs: number }
  | { ok: false; reason: "quota_exceeded"; usedToday: number };

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

/** 北京时间的日期 YYYY-MM-DD，配额按这个日期换天。 */
export function beijingDate(at: Date): string {
  return new Date(at.getTime() + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}

export function createRateLimiter() {
  const state = new Map<string, { lastAt: number; day: string; used: number }>();

  return {
    /** 能采就占用一次额度并返回 ok；不能采返回原因，不占额度。 */
    acquire(key: string, limit: RateLimit, at: Date): RateDecision {
      const day = beijingDate(at);
      const entry = state.get(key);
      const used = entry && entry.day === day ? entry.used : 0;
      if (used >= limit.dailyQuota) return { ok: false, reason: "quota_exceeded", usedToday: used };
      if (entry) {
        const wait = entry.lastAt + limit.minIntervalMs - at.getTime();
        if (wait > 0) return { ok: false, reason: "rate_limited", retryAfterMs: wait };
      }
      state.set(key, { lastAt: at.getTime(), day, used: used + 1 });
      return { ok: true, usedToday: used + 1 };
    },

    usedToday(key: string, at: Date): number {
      const entry = state.get(key);
      return entry && entry.day === beijingDate(at) ? entry.used : 0;
    },
  };
}

export type RateLimiter = ReturnType<typeof createRateLimiter>;
