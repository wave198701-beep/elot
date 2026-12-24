// 1.0-A：自带插件和技能的名称、说明里的「ZCode」换成软件名，只改界面显示。
// 放在显示层而不是改插件文件：插件缓存按版本号更新，改文件老用户看不到，还要动 AI 内核的版本号。
// 只处理自带的（官方市场的）插件；第三方插件的文字原样显示。
import { ECOM_BRAND_MARK } from "./brandMark.generated.js";

const NAME = ECOM_BRAND_MARK.productName;
const CJK = "[\\u4e00-\\u9fff，。、；：（）]";

export function officialPluginText(text: string): string;
export function officialPluginText(text: string | undefined): string | undefined;
export function officialPluginText(text: string | undefined): string | undefined {
  if (!text?.includes("ZCode")) return text;
  return text
    .replaceAll("ZCode", NAME)
    .replace(new RegExp(`(${CJK}) ${NAME}`, "g"), `$1${NAME}`)
    .replace(new RegExp(`${NAME} (?=${CJK})`, "g"), NAME);
}
