# 内置采集规则（EcomPilot M1-8）

每个子目录是一个适配器：`manifest.json`（站点、页面类型、采集项、建议问题）和 `collectors/*.js`（采集脚本）。
打包时整个目录复制到安装目录的 `resources/ecom-adapters`。

采集脚本约定：

- 整个文件是一段脚本，最后一个表达式是 `(async () => { ... })()`，返回数据对象；失败时返回 `{ reason, message }`（原因码见 `ecom-core/reasons.ts`）。
- 在店铺页面的隔离环境里运行：能读页面 DOM 和地址，看不到页面自己的脚本变量，没有 Node/Electron 能力。
- 只读页面，不点击、不翻页、不发请求、不碰登录；不采买家信息和评价内容。
- 返回的数据由 `ecom-core/collectDatasets.ts` 里对应的 schema 校验，不合格不入库。

现状：选择器按页面上的文字标签和商品链接通用地找，没有写死页面结构；**还没有对真实页面验证**（需要能登录的账号）。
离线测试用的是 `packages/desktop/test/fixtures/ecom-samples/` 里的示例页面。拿到真实页面样本（店铺页「保存页面样本」）后，把样本放进去补测试、调整脚本。
