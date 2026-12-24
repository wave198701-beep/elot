# ecom-collect

EcomPilot 采集的主进程部分（M1-5 起）：从磁盘加载适配器清单和采集脚本，供 `ecom-core` 的采集运行时使用。

意图：采集规则（适配器）是数据，可以单独升级；加载时把不可信的路径和大小挡在外面。

不变量：

- 适配器目录结构固定：`<根>/<适配器ID>/manifest.json`，采集脚本在 `collectors/` 下、以 `.js` 结尾。
- 清单必须通过 `adapterManifestSchema`，且清单 ID 与目录名一致；坏清单只跳过自己并给出中文原因。
- 读脚本前解析真实路径（含链接），必须仍在该适配器目录内；否则拒绝。脚本上限 256 KB，清单上限 64 KB。
- 本模块只读文件，不执行脚本、不写数据库。限速、配额、超时、缓存、结果校验都在 `ecom-core/collectRuntime.ts`。

与其他模块的交集：清单与路径格式在 `ecom-core/adapterManifest.ts`；执行脚本的店铺窗口在 `ecom-shops`（M1-7 接线）。
