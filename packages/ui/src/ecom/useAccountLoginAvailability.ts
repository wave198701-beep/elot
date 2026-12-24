// EcomPilot（ecom-ui 模块）：宿主是否启用了任何账号登录方式（智谱 Z.ai / BigModel 等 OAuth provider）。
// EcomPilot 关闭了智谱登录，这时界面上不该再出现"连接使用"之类的登录入口。
// 返回 null 表示还没读到；读取失败按"可用"处理，保持 ZCode 原有行为，便于排查。
import { useEffect, useState } from "react";
import { useServices } from "@/hooks/useServices.js";

export function useAccountLoginAvailability(): boolean | null {
  const { oauthService } = useServices();
  const [available, setAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    oauthService
      .getProviders()
      .then((providers) => {
        if (!cancelled) setAvailable(providers.some((provider) => provider.enabled));
      })
      .catch(() => {
        if (!cancelled) setAvailable(true);
      });
    return () => {
      cancelled = true;
    };
  }, [oauthService]);

  return available;
}
