// EcomPilot：界面读取 preload 暴露的 window.ecomShops（只有桌面版有）。
import type { EcomShopsBridge } from "@ecom/core";

declare global {
  interface Window {
    ecomShops?: EcomShopsBridge;
  }
}

export function getEcomShopsBridge(): EcomShopsBridge | null {
  return typeof window !== "undefined" && window.ecomShops ? window.ecomShops : null;
}
