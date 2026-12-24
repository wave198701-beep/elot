// EcomPilot：把店铺管理接口以 window.ecomShops 暴露给界面（只转发，不做业务判断）。
import { contextBridge, ipcRenderer } from "electron";
import { ECOM_SHOPS_CHANNELS, type EcomShopsBridge } from "@ecom/core/shopsBridge";

export function exposeEcomShopsBridge(): void {
  const bridge: EcomShopsBridge = {
    list: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.list),
    create: (input) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.create, input),
    update: (input) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.update, input),
    remove: (shopId) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.remove, shopId),
    open: (shopId) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.open, shopId),
    check: (shopId) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.check, shopId),
    importPreview: (shopId, fileName, bytes) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.importPreview, shopId, fileName, bytes),
    importCommit: (token) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.importCommit, token),
    saveSample: (shopId) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.saveSample, shopId),
    reportList: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.reportList),
    reportGenerate: (date) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.reportGenerate, date),
    reportRead: (date) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.reportRead, date),
    automationGet: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.automationGet),
    automationSet: (patch) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.automationSet, patch),
    webhookList: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.webhookList),
    webhookSave: (input) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.webhookSave, input),
    webhookRemove: (id) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.webhookRemove, id),
    webhookTest: (id) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.webhookTest, id),
    reportPush: (date) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.reportPush, date),
    competitorList: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.competitorList),
    competitorAdd: (input) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.competitorAdd, input),
    competitorRemove: (shopId, itemId) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.competitorRemove, shopId, itemId),
    teamStatus: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamStatus),
    teamConnect: (serverUrl) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamConnect, serverUrl),
    teamLogin: (username, password) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamLogin, username, password),
    teamLogout: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamLogout),
    teamServerShops: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamServerShops),
    teamSetMapping: (localShopId, serverShopId) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamSetMapping, localShopId, serverShopId),
    teamUpload: (localShopId) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamUpload, localShopId),
    teamNodePair: (code) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamNodePair, code),
    teamNodeSetEnabled: (enabled) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamNodeSetEnabled, enabled),
    teamNodeUnpair: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamNodeUnpair),
    externalAgentsStatus: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.externalAgentsStatus),
    externalAgentConnect: (agent) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.externalAgentConnect, agent),
    externalAgentDisconnect: (agent) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.externalAgentDisconnect, agent),
    externalChatStart: (agent, mode) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.externalChatStart, agent, mode),
    modelCenterView: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.modelCenterView),
    modelCenterSave: (provider, patch) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.modelCenterSave, provider, patch),
    modelCenterSetKey: (provider, key) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.modelCenterSetKey, provider, key),
    modelCenterClearKey: (provider) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.modelCenterClearKey, provider),
    modelCenterTest: (provider) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.modelCenterTest, provider),
    modelCenterEmployees: (choice) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.modelCenterEmployees, choice),
    problemReport: (note, withSamples) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.problemReport, note, withSamples),
    backupView: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.backupView),
    backupCreate: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.backupCreate),
    backupRestore: (id) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.backupRestore, id),
    backupFolder: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.backupFolder),
    modelCenterLinkChat: (provider, chatProviderId) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.modelCenterLinkChat, provider, chatProviderId),
    claudeApiView: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.claudeApiView),
    claudeApiSave: (provider, patch) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.claudeApiSave, provider, patch),
    claudeApiSetKey: (provider, key) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.claudeApiSetKey, provider, key),
    claudeApiClearKey: (provider) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.claudeApiClearKey, provider),
    visualRoute: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualRoute),
    visualSetChannel: (channel) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualSetChannel, channel),
    teamVisualSetKey: (provider, key) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamVisualSetKey, provider, key),
    teamVisualClearKey: (provider) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamVisualClearKey, provider),
    teamVisualSetPrice: (provider, patch) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamVisualSetPrice, provider, patch),
    teamVisualTopup: (points, note) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamVisualTopup, points, note),
    teamVisualLedger: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.teamVisualLedger),
    employeesView: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.employeesView),
    employeesSetTask: (taskId, patch) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.employeesSetTask, taskId, patch),
    employeesSetPaused: (paused) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.employeesSetPaused, paused),
    employeesRunNow: (taskId) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.employeesRunNow, taskId),
    employeesSetReviewUrl: (url) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.employeesSetReviewUrl, url),
    employeesSetOptions: (patch) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.employeesSetOptions, patch),
    approvalDecide: (decision) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.approvalDecide, decision),
    approvalCreate: (request) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.approvalCreate, request),
    approvalShot: (id, name) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.approvalShot, id, name),
    allowedItemSave: (item) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.allowedItemSave, item),
    allowedItemRemove: (shopId, itemId) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.allowedItemRemove, shopId, itemId),
    promoSave: (promo) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.promoSave, promo),
    promoRemove: (id) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.promoRemove, id),
    externalChatSend: (sessionId, text, choice) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.externalChatSend, sessionId, text, choice),
    externalChatInterrupt: (sessionId) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.externalChatInterrupt, sessionId),
    externalChatClose: (sessionId) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.externalChatClose, sessionId),
    visualProviders: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualProviders),
    visualSaveSettings: (provider, patch) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualSaveSettings, provider, patch),
    visualSetKey: (provider, key) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualSetKey, provider, key),
    visualClearKey: (provider) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualClearKey, provider),
    visualGenerate: (request) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualGenerate, request),
    visualCancel: (batchId) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualCancel, batchId),
    visualDetailGenerate: (request) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualDetailGenerate, request),
    visualVideoGenerate: (request) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualVideoGenerate, request),
    visualDraftTake: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualDraftTake),
    visualDraftDismiss: (id) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualDraftDismiss, id),
    onVisualDraft: (listener) => {
      const handler = (_event: unknown, payload: Parameters<typeof listener>[0]) =>
        listener(payload);
      ipcRenderer.on(ECOM_SHOPS_CHANNELS.visualDraft, handler);
      return () => {
        ipcRenderer.removeListener(ECOM_SHOPS_CHANNELS.visualDraft, handler);
      };
    },
    visualDetailCompose: (request) =>
      ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualDetailCompose, request),
    visualJobs: () => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualJobs),
    visualReadImage: (file) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualReadImage, file),
    visualShowFile: (file) => ipcRenderer.invoke(ECOM_SHOPS_CHANNELS.visualShowFile, file),
    onVisualProgress: (listener) => {
      const handler = (_event: unknown, payload: Parameters<typeof listener>[0]) =>
        listener(payload);
      ipcRenderer.on(ECOM_SHOPS_CHANNELS.visualProgress, handler);
      return () => {
        ipcRenderer.removeListener(ECOM_SHOPS_CHANNELS.visualProgress, handler);
      };
    },
    onExternalChatEvent: (listener) => {
      const handler = (_event: unknown, payload: Parameters<typeof listener>[0]) =>
        listener(payload);
      ipcRenderer.on(ECOM_SHOPS_CHANNELS.externalChatEvent, handler);
      return () => {
        ipcRenderer.removeListener(ECOM_SHOPS_CHANNELS.externalChatEvent, handler);
      };
    },
    onChanged: (listener) => {
      const handler = () => listener();
      ipcRenderer.on(ECOM_SHOPS_CHANNELS.changed, handler);
      return () => {
        ipcRenderer.removeListener(ECOM_SHOPS_CHANNELS.changed, handler);
      };
    },
  };
  contextBridge.exposeInMainWorld("ecomShops", bridge);
}
