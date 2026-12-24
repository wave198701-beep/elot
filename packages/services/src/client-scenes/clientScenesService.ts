// Modified by EcomPilot: ZCODE_CLIENT_SCENES_ENABLED=false 时不请求服务端推荐场景。
import type { ApiClient } from "@zcode/shared";
import { readApiJson } from "../providers/api/apiJson.js";
import { ZCODE_CLIENT_SCENES_URL } from "../providers/api/apiEndpoints.js";
import type { ClientScenesResponse, IClientScenesService } from "./clientScenes.js";

export function createClientScenesService(dependencies: {
  apiClient: ApiClient;
}): IClientScenesService {
  return {
    list: () => {
      // EcomPilot：关闭 ZCode 服务时不请求服务端推荐场景（首页推荐改用品牌清单）。
      if (process.env.ZCODE_CLIENT_SCENES_ENABLED === "false")
        return Promise.reject(new Error("zcode_client_scenes_disabled"));
      return readApiJson<ClientScenesResponse>(dependencies.apiClient, ZCODE_CLIENT_SCENES_URL, {
        method: "GET",
      });
    },
  };
}
