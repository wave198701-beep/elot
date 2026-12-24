// EcomPilot：把模型中心填好的 Key 同步到主对话的模型供应商（1.0-F）。
// 主对话用 ZCode 自己的供应商设置；这里只调用它的公开服务，不改它的存储。
import type { ModelCenterProviderView } from "@ecom/core";
import type { useServices } from "@/hooks/useServices.js";

type Service = Pick<
  ReturnType<typeof useServices>["providerSettingsService"],
  | "getView"
  | "createPersonalProvider"
  | "savePersonalProviderOverlay"
  | "addPersonalModel"
  | "deletePersonalProvider"
>;
type Locale = "zh-CN" | "en-US";

/** 换掉一个已有供应商的 Key（和自定义地址），其他设置不动。 */
async function replaceKey(
  service: Service,
  providerId: string,
  apiKey: string,
  baseUrl?: string,
): Promise<void> {
  const current = (await service.getView()).providers.find((p) => p.providerId === providerId);
  const {
    builtinModelIds: _builtin,
    personalModelIds: _personal,
    ...config
  } = current?.personalConfig ?? {};
  await service.savePersonalProviderOverlay(providerId, {
    ...config,
    ...(baseUrl ? { api: { type: "openai-chat-completions", baseUrl } } : {}),
    access: { type: "api-key", apiKey },
  });
}

/** 用模板建一个供应商；已经有同一模板的就只换 Key。返回 created = 这次新建的。 */
export async function syncTemplateKey(
  service: Service,
  input: { templateId: string; apiKey: string; linkedId: string | null; locale: Locale },
): Promise<{ providerId: string; created: boolean }> {
  const { providers } = await service.getView();
  const existing =
    providers.find((p) => p.providerId === input.linkedId) ??
    providers.find((p) => p.templateId === input.templateId);
  if (existing) {
    await replaceKey(service, existing.providerId, input.apiKey);
    return { providerId: existing.providerId, created: false };
  }
  const { providerId } = await service.createPersonalProvider({
    templateId: input.templateId,
    locale: input.locale,
    initialConfig: { access: { type: "api-key", apiKey: input.apiKey } },
  });
  return { providerId, created: true };
}

/** 模型中心的一家 → 主对话。自定义地址的没有模板，单独建供应商并加上主模型。 */
export async function syncChatProvider(
  service: Service,
  view: ModelCenterProviderView,
  apiKey: string,
  locale: Locale,
): Promise<{ providerId: string; created: boolean }> {
  if (view.chatTemplateId)
    return syncTemplateKey(service, {
      templateId: view.chatTemplateId,
      apiKey,
      linkedId: view.chatProviderId,
      locale,
    });
  const { providers } = await service.getView();
  const existing = providers.find((p) => p.providerId === view.chatProviderId);
  let providerId = existing?.providerId;
  if (providerId) await replaceKey(service, providerId, apiKey, view.baseUrl);
  else {
    const made = await service.createPersonalProvider({
      providerName: locale === "zh-CN" ? "自定义模型" : "Custom model",
      initialConfig: {
        api: { type: "openai-chat-completions", baseUrl: view.baseUrl },
        access: { type: "api-key", apiKey },
      },
    });
    providerId = made.providerId;
  }
  if (!existing?.models.some((m) => m.modelId === view.model))
    await service.addPersonalModel(providerId, view.model, {}, true);
  return { providerId, created: !existing };
}

/** 清除 Key 时：删掉模型中心自己建的那个；用户自己建的不动，返回 "left"。 */
export async function removeChatProvider(
  service: Service,
  view: ModelCenterProviderView,
): Promise<"removed" | "left" | "none"> {
  const { providers } = await service.getView();
  if (view.chatProviderId && providers.some((p) => p.providerId === view.chatProviderId)) {
    await service.deletePersonalProvider(view.chatProviderId);
    return "removed";
  }
  return view.chatTemplateId && providers.some((p) => p.templateId === view.chatTemplateId)
    ? "left"
    : "none";
}
