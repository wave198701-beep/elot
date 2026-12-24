// 飞书 / 钉钉群机器人推送（M2-6）的纯函数部分：地址校验、打码、推送文字、消息体、返回值判断。
// 签名（HMAC）和发送在主进程做；地址和密钥加密保存，界面只看得到打码后的地址。
import { PRODUCT_DISPLAY_NAME } from "./brand.generated.js";
import type { DailyReport } from "./report.js";

export type WebhookKind = "feishu" | "dingtalk";

export const WEBHOOK_KIND_LABELS: Record<WebhookKind, string> = {
  feishu: "飞书",
  dingtalk: "钉钉",
};

/** 界面看到的推送目标（不含地址原文和密钥）。 */
export interface WebhookTarget {
  id: string;
  kind: WebhookKind;
  name: string;
  enabled: boolean;
  /** 打码后的地址。 */
  maskedUrl: string;
  hasSecret: boolean;
  /** 上次推送日报的日期和结果。 */
  lastPush?: { date: string; at: string; ok: boolean; message: string };
}

const FEISHU_HOSTS = new Set(["open.feishu.cn", "open.larksuite.com"]);

/** 检查地址是不是对应平台的群机器人地址；不是就返回中文原因。 */
export function checkWebhookUrl(kind: WebhookKind, raw: string, allowLocal = false): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return "地址格式不对，请从群机器人设置里完整复制";
  }
  if (
    allowLocal &&
    url.protocol === "http:" &&
    (url.hostname === "127.0.0.1" || url.hostname === "localhost")
  ) {
    return null;
  }
  if (url.protocol !== "https:") return "地址必须以 https:// 开头";
  if (url.username || url.password || url.port) return "地址格式不对，请从群机器人设置里完整复制";
  if (kind === "feishu") {
    if (
      !FEISHU_HOSTS.has(url.hostname) ||
      !/^\/open-apis\/bot\/v2\/hook\/[A-Za-z0-9-]{8,}$/.test(url.pathname)
    ) {
      return "这不是飞书群机器人地址（应为 https://open.feishu.cn/open-apis/bot/v2/hook/…）";
    }
    return null;
  }
  if (
    url.hostname !== "oapi.dingtalk.com" ||
    url.pathname !== "/robot/send" ||
    !/^[A-Za-z0-9]{16,}$/.test(url.searchParams.get("access_token") ?? "")
  ) {
    return "这不是钉钉群机器人地址（应为 https://oapi.dingtalk.com/robot/send?access_token=…）";
  }
  return null;
}

/** 打码：只留域名和最后 4 位。 */
export function maskWebhookUrl(raw: string): string {
  try {
    const url = new URL(raw);
    const secret = url.searchParams.get("access_token") ?? url.pathname.split("/").pop() ?? "";
    return `${url.protocol}//${url.hostname}/…${secret.slice(-4) ? `****${secret.slice(-4)}` : ""}`;
  } catch {
    return "****";
  }
}

/** 把任意文字里出现的地址、密钥换掉（写日志、给界面看错误前用）。 */
export function redactSecrets(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const s of secrets) if (s) out = out.split(s).join("****");
  return out
    .replace(/access_token=[^&\s"]+/g, "access_token=****")
    .replace(/\/hook\/[A-Za-z0-9-]+/g, "/hook/****");
}

const fmt = (v: number | null, unit: string) =>
  v == null
    ? "—"
    : unit === "%"
      ? `${v}%`
      : `${v.toLocaleString("zh-CN")}${unit === "元" ? " 元" : ""}`;

/** 推送用的日报摘要（Markdown，钉钉 markdown 和飞书富文本都能读）。完整日报在软件里看。 */
export function renderReportPush(
  report: DailyReport,
  maxAlerts = 10,
): { title: string; text: string } {
  const title = `${PRODUCT_DISPLAY_NAME} ${report.date} 店铺日报`;
  const lines = [`### ${title}`, ""];
  lines.push(
    `${report.shopCount} 个店铺；告警：红 ${report.alertCount.alert} 条、黄 ${report.alertCount.warn} 条`,
    "",
  );
  for (const row of report.summary) {
    if (row.value == null) continue;
    const change =
      row.changePct == null ? "" : `（比前一天 ${row.changePct > 0 ? "+" : ""}${row.changePct}%）`;
    lines.push(`- ${row.label}：${fmt(row.value, row.unit)}${change}`);
  }
  const alerts = report.shops.flatMap((s) => s.alerts);
  if (alerts.length > 0) {
    lines.push("", "**告警**");
    for (const a of alerts.slice(0, maxAlerts))
      lines.push(`- ${a.level === "alert" ? "🔴" : "🟡"} ${a.title}：${a.detail}`);
    if (alerts.length > maxAlerts)
      lines.push(`- 还有 ${alerts.length - maxAlerts} 条，见软件里的日报`);
  }
  if (report.shopsWithoutData.length > 0)
    lines.push("", `没有数据的店铺：${report.shopsWithoutData.join("、")}`);
  lines.push("", `完整日报和数据来源：${PRODUCT_DISPLAY_NAME} →「店铺」→「日报」`);
  return { title, text: lines.join("\n") };
}

/** 消息体。签名参数由主进程另加。 */
export function buildWebhookBody(
  kind: WebhookKind,
  message: { title: string; text: string },
): Record<string, unknown> {
  if (kind === "dingtalk")
    return { msgtype: "markdown", markdown: { title: message.title, text: message.text } };
  return {
    msg_type: "interactive",
    card: {
      header: { title: { tag: "plain_text", content: message.title } },
      elements: [{ tag: "markdown", content: message.text.replace(/^### .*\n\n/, "") }],
    },
  };
}

/** 平台返回的 JSON 是否表示成功；失败时给出平台的说明。 */
export function readWebhookResponse(
  kind: WebhookKind,
  status: number,
  body: unknown,
): { ok: boolean; message: string } {
  const data = (body ?? {}) as Record<string, unknown>;
  if (kind === "dingtalk") {
    if (status === 200 && data.errcode === 0) return { ok: true, message: "已推送" };
    return { ok: false, message: `钉钉返回：${String(data.errmsg ?? `HTTP ${status}`)}` };
  }
  const code = data.code ?? data.StatusCode;
  if (status === 200 && code === 0) return { ok: true, message: "已推送" };
  return {
    ok: false,
    message: `飞书返回：${String(data.msg ?? data.StatusMessage ?? `HTTP ${status}`)}`,
  };
}
