# ecom-import

EcomPilot 表格导入的主进程部分（M1-6 起）：把后台导出的 CSV / Excel 表格读进本地数据库。

意图：没有适配器、或者平台只给导出文件时，人可以把表格拖进来；系统负责认表、校验和溯源，坏数据不入库。

不变量：

- 先预览后确认：预览只解析和校验，不写库；确认用预览给的 token（10 分钟内有效，只能用一次）。
- 支持 .csv（UTF-8 / 带 BOM / GBK，逗号或制表符分隔）和 .xlsx；旧版 .xls、加密文件给出中文说明并拒绝。文件上限 20 MB、5 万行。
- .xlsx 只读工作簿、共享字符串和工作表的 XML，不执行公式、宏、外部链接；单条目和总解压量有上限。
- 认表和逐行规则在 `ecom-core/tableImport.ts`：只保存数据集里列出的字段，其他列（买家昵称、手机号、地址等）不保存；坏行跳过并给出表格里的行号和原因；文件内重复只留第一行。
- 写入按 (店铺, 数据集, 去重键) 新增或更新；每条数据带文件溯源：文件名、文件 SHA-256、导入器 ID 与版本、导入时间、导入批次 ID。

与其他模块的交集：数据写入经 `ecom-store.writeRecords`；IPC 由 `ecom-shops` 注册（`ECOM_SHOPS_CHANNELS.importPreview / importCommit`）；界面在 `packages/ui/src/ecom`。
