# ecom-adapters

EcomPilot 内置采集规则（M1-8 起）：淘宝/天猫（搜索结果、商品详情）和生意参谋（核心指标）。

意图：把「在哪个页面采什么、怎么从页面上读出来」和程序本身分开，页面改版时只改这里的清单和脚本。

不变量：

- 采集脚本只读页面：不点击、不翻页、不发请求、不碰登录；不采买家信息、评价内容。
- 选择器尽量按文字标签和商品链接通用地找，不写死页面结构；读不出就返回原因码，不猜数字。
- 生意参谋只采单日数据；选了多天范围时返回 page_not_matched 并提示切到单日。
- 清单的同站请求间隔不低于 2 秒（淘宝 5 秒、生意参谋 10 秒）。

与其他模块的交集：清单格式和数据 schema 在 `ecom-core`（adapterManifest.ts、collectDatasets.ts）；主进程 `ecom-collect` 加载；`ecom-shops` 在店铺窗口里执行；离线测试在 `packages/desktop/test/ecomAdapters.test.ts`，示例页面在 `test/fixtures/ecom-samples/`。

现状：还没有对真实页面验证（需要能登录的账号）。
