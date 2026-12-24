// EcomPilot：读取店铺列表，店铺或窗口状态变化时自动刷新。
import type { ShopListItem } from "@ecom/core";
import { useCallback, useEffect, useState } from "react";
import { getEcomShopsBridge } from "./shopsBridge.js";

export function useEcomShops() {
  const bridge = getEcomShopsBridge();
  const [items, setItems] = useState<ShopListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!bridge) return;
    const result = await bridge.list();
    if (result.ok) {
      setItems(result.value);
      setError(null);
    } else {
      setError(result.message);
    }
  }, [bridge]);

  useEffect(() => {
    if (!bridge) return undefined;
    void reload();
    return bridge.onChanged(() => void reload());
  }, [bridge, reload]);

  return { bridge, items, error, reload };
}
