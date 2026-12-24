# ecom-provider-node

EcomPilot 放在 `@zcode/provider-node` 里的接入点（Modified by EcomPilot：新增目录）：对话模型的 API Key 落盘前加密。

意图：Host 和 Agent 都通过 provider-node 读写 `provider_config.json`，加密只能放在它们共同经过的这一层。

不变量：

- 只改每条供应商规则的 `access.apiKey`，其他内容和键顺序不动。
- 密钥来自 `@zcode/shared` 的 `getProviderConfigSealKey()`；没有密钥时原样返回，和原版 ZCode 行为一致。
- 解不开的密文原样保留，绝不清空或覆盖，也不会再加密一层。

交集：密钥由 `packages/desktop/src/main/ecom/configSealKey.ts` 生成和保存。
