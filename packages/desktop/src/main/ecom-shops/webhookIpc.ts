// 飞书 / 钉钉推送（M2-6）的频道，从 register.ts 搬出来（那边接近 800 行上限）。
import { ECOM_SHOPS_CHANNELS, type ShopsBridgeResult } from "@ecom/core";
import type { IpcMain } from "electron";
import { type createReportService, ReportError } from "./reportService.js";
import { type createWebhookService, WebhookError, type WebhookSaveInput } from "./webhooks.js";

export function registerWebhookIpc(options: {
  ipcMain: IpcMain;
  webhooks: ReturnType<typeof createWebhookService>;
  reports: ReturnType<typeof createReportService>;
  logger: { warn: (...args: unknown[]) => void };
}): void {
  const { ipcMain, webhooks, reports } = options;
  async function guardWebhook<T>(work: () => Promise<T>): Promise<ShopsBridgeResult<T>> {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      if (error instanceof WebhookError || error instanceof ReportError) {
        return { ok: false, message: error.message };
      }
      // 不把错误对象写进日志：里面可能带地址。
      options.logger.warn("[ecom-shops] webhook failed");
      return { ok: false, message: "推送设置出错，请重试" };
    }
  }
  ipcMain.handle(ECOM_SHOPS_CHANNELS.webhookList, () => guardWebhook(() => webhooks.list()));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.webhookSave, (_event, input: unknown) =>
    guardWebhook(() => {
      if (typeof input !== "object" || input === null) throw new WebhookError("参数不对");
      return webhooks.save(input as WebhookSaveInput);
    }),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.webhookRemove, (_event, id: unknown) =>
    guardWebhook(async () => {
      await webhooks.remove(id);
      return null;
    }),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.webhookTest, (_event, id: unknown) =>
    guardWebhook(() => webhooks.test(id)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.reportPush, (_event, date: unknown) =>
    guardWebhook(async () => webhooks.pushReport((await reports.read(date)).report, true)),
  );
}
