// EcomPilot M4-8：AI 填的出图草稿。只在内存里放最新一份（新的替换旧的），等界面「填进表单」或「不用了」。
// 草稿只是表单设置，不含图片、不含 Key；软件重启就没了。
import type { VisualDraft, VisualDraftBody } from "@ecom/core";

export interface VisualDrafts {
  put(body: VisualDraftBody): VisualDraft;
  current(): VisualDraft | null;
  /** 用户处理掉了（填进表单或不用了）；id 对不上（已被新草稿替换）时什么也不做。 */
  dismiss(id: string): boolean;
  /** 有新草稿时回调；返回取消订阅。 */
  subscribe(listener: (draft: VisualDraft) => void): () => void;
}

export function createVisualDrafts(options: {
  now: () => Date;
  randomId: () => string;
}): VisualDrafts {
  let pending: VisualDraft | null = null;
  const listeners = new Set<(draft: VisualDraft) => void>();
  return {
    put(body) {
      const draft = { ...body, id: options.randomId(), createdAt: options.now().toISOString() };
      pending = draft;
      for (const listener of listeners) listener(draft);
      return draft;
    },
    current: () => pending,
    dismiss(id) {
      if (pending?.id !== id) return false;
      pending = null;
      return true;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
