// EcomPilot：左侧栏「店铺」入口，放在「插件市场」下面，样式与相邻入口一致。
// M5-5：「店铺」下面加「数字员工」入口；几个入口共用 ecom-shops 主视图，由 ecomSection 决定显示哪一块。1.0-F：再加「模型中心」。
import { Cpu, Store, UsersRound } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import {
  type EcomSection,
  registerEcomOpener,
  setEcomSection,
  useEcomSection,
} from "./ecomSection.js";
import { employeesText } from "./employeesText.js";
import { modelCenterText } from "./modelCenterText.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import { ecomShopsText } from "./shopsText.js";

/** 主视图名：左侧栏「店铺」「数字员工」打开的页面。 */
export const ECOM_SHOPS_MAIN_VIEW = "ecom-shops" as const;

export function EcomShopsNavButton({
  active,
  onOpen,
}: {
  active: boolean;
  onOpen?: (() => void) | undefined;
}) {
  const { locale } = useZCodeIntl();
  const section = useEcomSection();
  // 没有桌面桥接（Web、手机远控）时不显示入口。
  const open = getEcomShopsBridge() ? onOpen : undefined;
  useEffect(() => (open ? registerEcomOpener(open) : undefined), [open]);
  if (!open) return null;
  const item = (id: EcomSection, label: string, Icon: typeof Store, testId: string) => {
    const on = active && section === id;
    return (
      <Button
        variant="ghost"
        size="lg"
        className={`w-full justify-start gap-2 ${on ? "bg-selected text-foreground" : ""}`}
        aria-pressed={on}
        data-testid={testId}
        onClick={() => {
          setEcomSection(id);
          open();
        }}
      >
        <Icon className="size-4" />
        {label}
      </Button>
    );
  };
  return (
    <>
      {item("shops", ecomShopsText(locale).navLabel, Store, "ecom-shops-sidebar-open")}
      {item("employees", employeesText(locale).navLabel, UsersRound, "ecom-employees-sidebar-open")}
      {item("models", modelCenterText(locale).navLabel, Cpu, "ecom-models-sidebar-open")}
    </>
  );
}
