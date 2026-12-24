# branding：品牌（波动数字电商）

| 文件 | 作用 |
|---|---|
| `brand.json` | **品牌的唯一来源**：显示名、产品名、应用 ID、深链协议、数据目录名、安装清单名、图标颜色 |
| `scripts/apply-brand.mjs` | 把 `brand.json` 应用到仓库：`pnpm brand:apply` 写入，`pnpm brand:check` 只检查 |
| `scripts/make-icons.py` | 生成占位图标（需要 Pillow）：`python branding/scripts/make-icons.py` |

## 改产品名

- `displayName`：用户看得到的名字（窗口标题、快捷方式、托盘、界面文字、推送消息、AI 自我介绍）。
- `productName`：安装目录、exe、安装包文件名（用英文，避免中文路径）。
- `dataBaseDirName`：数据目录和 Electron userData 目录名，**改名时不要动**，否则店铺登录和数据会"不见"。

1. 改 `brand.json` 里的 `displayName`、`productName`、`productNameZh` 等字段。
2. 运行 `pnpm brand:apply`。
3. 有需要的话，改 `icon.text` 并重新生成图标。
4. 跑 `pnpm typecheck` 和 `pnpm test:engineering`，然后提交。

## 生成哪些内容

- `packages/desktop/scripts/ecom-brand.generated.mjs`（及其 `.d.mts`）：给构建脚本和打包配置用；
- `packages/desktop/src/main/ecom/brand.generated.ts`：给主进程用；
- `packages/desktop/package.json` 中的 productName、description、author：开发版窗口名来自这里；
- `packages/ecom-core/src/brand.generated.ts`：电商模块里的软件名（推送消息、AI 工具说明）；
- 10 种语言的界面文案：只替换字符串值里的 "ZCode"，不改键名和注释；
- 主进程里看得到的文字：托盘提示和菜单、标题栏菜单、重启提示、关于窗口、文件打开确认框、文件夹右键菜单（注册表键名不改）；
- 主窗口、网页版的标题。

文案和标题都从 `upstream` 分支的原始版本重新生成，**不要手改**。需要本地有 `upstream` 分支（ZCode v4.2.0 原样代码），准备方法见根目录 `README.md`。

## 不改的

- 数据目录名 `.zcode`：EcomPilot 用环境变量 `ZCODE_DATA_BASE_DIR` 把上层目录换成 `%APPDATA%\EcomPilot`，见 `ecom/dataBaseDirBootstrap.ts`。
- `ZCODE_` 开头的环境变量；内部协议 `zcode-sandbox`、`zcode-media`。
- `LICENSE`、`NOTICE.md`、`THIRD-PARTY-NOTICES.md`（Apache-2.0 要求保留，里面的 ZCode 署名不删）。
- 内置 AI 内核里的提示词（"You are ZCode"）：不改内核，改用默认指令让 AI 用软件名介绍自己（`default-instructions.md`）。
- `ZCODE_` 开头的环境变量、`@zcode/*` 包名、`.zcode` 目录名、`zcode-*` 内部协议：用户看不到，按规矩不改。
