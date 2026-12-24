// M4-11：「Claude / Codex」页面里 Claude 的 API Key 接入——设置的读、存、加密保存 Key、清除。
// Key 只进不出：界面只拿得到末 4 位。
import { ECOM_SHOPS_CHANNELS, type ShopsBridgeResult } from "@ecom/core";
import type { IpcMain } from "electron";
import { type ClaudeApiSettingsStore, ExternalAgentError } from "../ecom-ai/index.js";

export function registerClaudeApiIpc(options: {
  ipcMain: IpcMain;
  store: ClaudeApiSettingsStore;
  logger: { warn(message: string): void };
}): void {
  const { ipcMain, store } = options;
  const guard = <T>(work: () => T): ShopsBridgeResult<T> => {
    try {
      return { ok: true, value: work() };
    } catch (error) {
      if (error instanceof ExternalAgentError) return { ok: false, message: error.message };
      options.logger.warn("[ecom-claude-api] failed");
      return { ok: false, message: "API Key 设置失败，请重试" };
    }
  };
  ipcMain.handle(ECOM_SHOPS_CHANNELS.claudeApiView, () => guard(() => store.view()));
  ipcMain.handle(ECOM_SHOPS_CHANNELS.claudeApiSave, (_event, provider: unknown, patch: unknown) =>
    guard(() => store.save(provider, patch)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.claudeApiSetKey, (_event, provider: unknown, key: unknown) =>
    guard(() => store.setKey(provider, key)),
  );
  ipcMain.handle(ECOM_SHOPS_CHANNELS.claudeApiClearKey, (_event, provider: unknown) =>
    guard(() => store.clearKey(provider)),
  );
}
