// 飞书 / 钉钉群机器人推送（M2-6）：推送目标的加密保存、签名、发送、日报推送去重。
// 地址和密钥用系统加密（Electron safeStorage）存在 <数据目录>/ecom/webhooks.json；
// 界面和日志只出现打码后的地址，出错信息也先去掉地址和密钥。
import { createHmac } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  buildWebhookBody,
  checkWebhookUrl,
  type DailyReport,
  maskWebhookUrl,
  readWebhookResponse,
  redactSecrets,
  renderReportPush,
  type WebhookKind,
  type WebhookTarget,
  PRODUCT_DISPLAY_NAME,
} from "@ecom/core";

export class WebhookError extends Error {}

export interface SecretBox {
  available(): boolean;
  encrypt(plain: string): string;
  decrypt(sealed: string): string;
}

interface StoredTarget {
  id: string;
  kind: WebhookKind;
  name: string;
  enabled: boolean;
  maskedUrl: string;
  url: string;
  secret?: string;
  lastPush?: WebhookTarget["lastPush"];
}

export interface WebhookSaveInput {
  id?: string;
  kind: WebhookKind;
  name: string;
  enabled: boolean;
  /** 新建时必填；修改时不填表示不变。 */
  url?: string;
  /** 不填表示不变，空字符串表示去掉签名密钥。 */
  secret?: string;
}

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal },
) => Promise<{ status: number; json(): Promise<unknown> }>;

const MAX_TARGETS = 10;

export function createWebhookService(options: {
  dataDir(): string;
  box: SecretBox;
  fetch: FetchLike;
  now(): Date;
  randomId(): string;
  /** 只给测试用：允许 http://127.0.0.1。 */
  allowLocal?: boolean;
  timeoutMs?: number;
}) {
  const file = () => join(options.dataDir(), "ecom", "webhooks.json");

  async function load(): Promise<StoredTarget[]> {
    try {
      const data = JSON.parse(await readFile(file(), "utf8")) as { targets?: StoredTarget[] };
      return Array.isArray(data.targets) ? data.targets : [];
    } catch {
      return [];
    }
  }
  async function save(targets: StoredTarget[]): Promise<void> {
    await mkdir(dirname(file()), { recursive: true });
    const tmp = `${file()}.tmp`;
    await writeFile(tmp, JSON.stringify({ targets }, null, 2), "utf8");
    await rename(tmp, file());
  }
  const view = (t: StoredTarget): WebhookTarget => ({
    id: t.id,
    kind: t.kind,
    name: t.name,
    enabled: t.enabled,
    maskedUrl: t.maskedUrl,
    hasSecret: t.secret !== undefined,
    ...(t.lastPush ? { lastPush: t.lastPush } : {}),
  });

  async function send(target: StoredTarget, message: { title: string; text: string }) {
    let url: string;
    let secret: string | undefined;
    try {
      url = options.box.decrypt(target.url);
      secret = target.secret === undefined ? undefined : options.box.decrypt(target.secret);
    } catch {
      return { ok: false, message: "保存的地址读不出来了（可能换了电脑或系统账号），请重新填写" };
    }
    const body: Record<string, unknown> = buildWebhookBody(target.kind, message);
    let sendUrl = url;
    if (secret) {
      if (target.kind === "feishu") {
        const timestamp = String(Math.floor(options.now().getTime() / 1000));
        body.timestamp = timestamp;
        body.sign = createHmac("sha256", `${timestamp}\n${secret}`).update("").digest("base64");
      } else {
        const timestamp = String(options.now().getTime());
        const sign = createHmac("sha256", secret)
          .update(`${timestamp}\n${secret}`)
          .digest("base64");
        sendUrl = `${url}&timestamp=${timestamp}&sign=${encodeURIComponent(sign)}`;
      }
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 10_000);
    try {
      const response = await options.fetch(sendUrl, {
        method: "POST",
        headers: { "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      let data: unknown = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      const result = readWebhookResponse(target.kind, response.status, data);
      return { ok: result.ok, message: redactSecrets(result.message, [url, secret ?? ""]) };
    } catch {
      const reason = controller.signal.aborted ? "超时（10 秒没有回应）" : "网络连不上";
      return { ok: false, message: `推送失败：${reason}` };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async list(): Promise<WebhookTarget[]> {
      return (await load()).map(view);
    },

    async save(input: WebhookSaveInput): Promise<WebhookTarget> {
      if (input.kind !== "feishu" && input.kind !== "dingtalk")
        throw new WebhookError("请选择飞书或钉钉");
      const name = typeof input.name === "string" ? input.name.trim() : "";
      if (name.length === 0 || name.length > 40) throw new WebhookError("名称要 1–40 个字");
      if (!options.box.available())
        throw new WebhookError("这台电脑的系统加密不可用，不能保存推送地址");
      const targets = await load();
      const existing = input.id === undefined ? undefined : targets.find((t) => t.id === input.id);
      if (input.id !== undefined && !existing) throw new WebhookError("找不到这个推送目标");
      if (!existing && targets.length >= MAX_TARGETS)
        throw new WebhookError(`最多 ${MAX_TARGETS} 个推送目标`);
      const url =
        typeof input.url === "string" && input.url.trim() !== "" ? input.url.trim() : undefined;
      if (!existing && url === undefined) throw new WebhookError("请填写群机器人地址");
      if (existing && existing.kind !== input.kind && url === undefined) {
        throw new WebhookError("换了平台，请重新填写地址");
      }
      if (url !== undefined) {
        const problem = checkWebhookUrl(input.kind, url, options.allowLocal);
        if (problem) throw new WebhookError(problem);
      }
      if (typeof input.secret === "string" && input.secret.length > 200)
        throw new WebhookError("签名密钥太长");
      const next: StoredTarget = {
        id: existing?.id ?? options.randomId(),
        kind: input.kind,
        name,
        enabled: Boolean(input.enabled),
        maskedUrl: url !== undefined ? maskWebhookUrl(url) : existing!.maskedUrl,
        url: url !== undefined ? options.box.encrypt(url) : existing!.url,
        ...(existing?.lastPush ? { lastPush: existing.lastPush } : {}),
      };
      const secret =
        input.secret === undefined
          ? existing?.secret
          : input.secret.trim() === ""
            ? undefined
            : options.box.encrypt(input.secret.trim());
      if (secret !== undefined) next.secret = secret;
      await save(
        existing ? targets.map((t) => (t.id === existing.id ? next : t)) : [...targets, next],
      );
      return view(next);
    },

    async remove(id: unknown): Promise<void> {
      const targets = await load();
      if (!targets.some((t) => t.id === id)) throw new WebhookError("找不到这个推送目标");
      await save(targets.filter((t) => t.id !== id));
    },

    /** 发一条测试消息。 */
    async test(id: unknown): Promise<{ ok: boolean; message: string }> {
      const target = (await load()).find((t) => t.id === id);
      if (!target) throw new WebhookError("找不到这个推送目标");
      return send(target, {
        title: `${PRODUCT_DISPLAY_NAME} 测试消息`,
        text: `### ${PRODUCT_DISPLAY_NAME} 测试消息\n\n收到这条说明推送设置好了。之后每天的店铺日报会推送到这个群。`,
      });
    },

    /** 推一条消息到所有打开的目标（M5-1 数字员工用），不去重、不改「上次推送」。 */
    async pushMessage(message: {
      title: string;
      text: string;
    }): Promise<Array<{ id: string; name: string; ok: boolean; message: string }>> {
      const results: Array<{ id: string; name: string; ok: boolean; message: string }> = [];
      for (const target of await load()) {
        if (!target.enabled) continue;
        results.push({ id: target.id, name: target.name, ...(await send(target, message)) });
      }
      return results;
    },

    /** 把日报推到所有打开的目标。同一天已经推送成功的跳过（force 时重推）。 */
    async pushReport(
      report: DailyReport,
      force = false,
    ): Promise<
      Array<{ id: string; name: string; ok: boolean; message: string; skipped?: boolean }>
    > {
      const targets = await load();
      const message = renderReportPush(report);
      const results: Array<{
        id: string;
        name: string;
        ok: boolean;
        message: string;
        skipped?: boolean;
      }> = [];
      for (const target of targets) {
        if (!target.enabled) continue;
        if (!force && target.lastPush?.ok && target.lastPush.date === report.date) {
          results.push({
            id: target.id,
            name: target.name,
            ok: true,
            message: "这天已经推送过",
            skipped: true,
          });
          continue;
        }
        const result = await send(target, message);
        target.lastPush = {
          date: report.date,
          at: options.now().toISOString(),
          ok: result.ok,
          message: result.message,
        };
        results.push({ id: target.id, name: target.name, ...result });
      }
      await save(targets);
      return results;
    },
  };
}
