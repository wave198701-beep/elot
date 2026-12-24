/**
 * ecom-provider-node 标准调用示例：写盘前加密，读出后先解密再校验。
 */
import { sealProviderConfigFile, unsealProviderConfigFile } from "./index.js";

export function exampleWrite(file: unknown): string {
  return JSON.stringify(sealProviderConfigFile(file), null, 2);
}

export function exampleRead(text: string): unknown {
  return unsealProviderConfigFile(JSON.parse(text));
}
