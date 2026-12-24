// EcomPilot：安装包里不带的官方插件（源码目录保留）。
// 单独成文件，是为了让测试能直接导入；导入 prepare-agent-node-bundle.mjs 会真的开始打包。

/**
 * @param {{ developerSurfacesEnabled: boolean; zcodeServicesEnabled: boolean }} brand
 * @returns {Set<string>}
 */
export function resolveEcomExcludedPluginPackages(brand) {
  return new Set([
    // 关闭程序员界面时：模拟器、电脑操控（CUA）和 ZCode 自用插件。
    ...(brand.developerSurfacesEnabled
      ? []
      : [
          "@zcode/android-emulator-plugin",
          "@zcode/ios-simulator-plugin",
          "@zcode/zcode-cua-plugin",
          // ZCode 的配置诊断指南、ZCode 旧版会话恢复：我们的用户用不到（1.0-A）。
          "@zcode/zcode-guide-plugin",
          "@zcode/restore-legacy-sessions-plugin",
        ]),
    // 关闭 ZCode 服务时：ZCode Sites 把网站发布到智谱的 ZCode 服务，无法使用。
    ...(brand.zcodeServicesEnabled ? [] : ["@zcode/zcode-site-plugin"]),
  ]);
}
