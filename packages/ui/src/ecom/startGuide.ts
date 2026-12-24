// EcomPilot：首次使用引导（1.0 试用）的判断和文字：填 Key → 加店铺并登录 → 看第一份日报。
import type { EmployeeRunStatus, ModelCenterView, ReportListItem, ShopListItem } from "@ecom/core";

export type GuideStepId = "models" | "shops" | "report";
/** todo：还没做；half：加了店铺但没登录；done：做完了。 */
export interface GuideStep {
  id: GuideStepId;
  state: "todo" | "half" | "done";
}

export function startGuideSteps(input: {
  models: Pick<ModelCenterView, "employees" | "providers"> | null;
  shops: readonly Pick<ShopListItem, "login">[];
  reports: readonly ReportListItem[];
  /** 「采集昨日数据」最近一次的结果。 */
  collected: EmployeeRunStatus | null;
}): GuideStep[] {
  // 数字员工指定用本机 Claude 的，不需要 Key。
  const models =
    input.models?.employees === "claude" || input.models?.providers.some((p) => p.hasKey) === true;
  const loggedIn = input.shops.some((s) => s.login.status === "logged_in");
  return [
    { id: "models", state: models ? "done" : "todo" },
    { id: "shops", state: loggedIn ? "done" : input.shops.length > 0 ? "half" : "todo" },
    // 没采集到数据也能生成空日报，不算做完。
    {
      id: "report",
      state: input.collected === "ok" && input.reports.length > 0 ? "done" : "todo",
    },
  ];
}

const ZH = {
  title: "三步开始用",
  progress: (done: number) => `已完成 ${done} / 3`,
  hide: "不再显示",
  done: "已完成",
  steps: {
    models: { title: "填模型 Key", hint: "豆包、千问、GLM 任选一家，粘贴后测试", go: "去填写" },
    shops: { title: "添加店铺", hint: "淘宝或天猫店，自己扫码登录", go: "去添加" },
    report: {
      title: "看第一份日报",
      hint: "采集昨天的数据，再出日报，约一两分钟",
      go: "现在出一份",
    },
  },
  shopHalf: "店铺已添加，还没登录：打开店铺窗口扫码",
  shopHalfGo: "去登录",
  reportWait: "先登录店铺，才采得到数据",
};
const EN: typeof ZH = {
  title: "Get started in three steps",
  progress: (done) => `${done} of 3 done`,
  hide: "Don’t show again",
  done: "Done",
  steps: {
    models: {
      title: "Add a model key",
      hint: "Doubao, Qwen or GLM: paste and test",
      go: "Add key",
    },
    shops: { title: "Add a shop", hint: "Taobao or Tmall, sign in yourself", go: "Add shop" },
    report: {
      title: "See your first report",
      hint: "Collects yesterday’s data, then writes the report",
      go: "Run now",
    },
  },
  shopHalf: "Shop added but not signed in: open its window",
  shopHalfGo: "Sign in",
  reportWait: "Sign in to the shop first",
};
export const startGuideText = (locale: string) => (locale.toLowerCase().startsWith("zh") ? ZH : EN);
