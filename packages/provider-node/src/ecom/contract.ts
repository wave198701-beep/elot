/**
 * ecom-provider-node 模块契约：provider_config.json 里 API Key 的加密与解密。
 * 只改每条供应商规则的 access.apiKey；没有密钥的进程原样返回，解不开的密文原样保留。
 */
export type ProviderConfigFileTransform = (file: unknown) => unknown;
