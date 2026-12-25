<div align="center">
  <img src="packages/ui/src/assets/ecom-app-logo.generated.svg" alt="波动数字电商" width="96" height="96" />
  <h1>波动数字电商</h1>
  <p>给网店运营用的 AI 桌面软件：用你自己的模型，数据留在你自己的电脑上</p>
  <p>简体中文 | <a href="README.en.md">English</a></p>
</div>

> **状态：试用阶段。** 主要在 Windows 上开发，自动测试和本机仿真页面测过；还没有在真实店铺和真实 API Key 上验证。请先用不重要的店铺试，自己核对数据。

![3D 办公室](docs/images/office.jpg)

详细介绍见 **[项目介绍](docs/介绍.md)** 和 [介绍网站](https://wave198701-beep.github.io/elot-site/)，网站上列了还没验证和还没做的地方。截图里的店铺和数字都是演示数据。

## 下载

**[Windows 试用版安装包](https://github.com/wave198701-beep/elot/releases/tag/v4.2.0-elot.1)**（64 位，约 195 MB）。没有代码签名，安装时 Windows 会提示「未知发布者」，请先按下载页的说明核对校验码。只在 Windows 11 上装过，没测过 Windows 10。

## 界面

| 首页                                     | 店铺                                |
| ---------------------------------------- | ----------------------------------- |
| ![首页](docs/images/home.jpg)            | ![店铺](docs/images/shops.jpg)      |
| **审批收件箱**                           | **日报**                            |
| ![审批收件箱](docs/images/approvals.jpg) | ![日报](docs/images/report.jpg)     |
| **做主图**                               | **模型中心**                        |
| ![做主图](docs/images/visual.jpg)        | ![模型中心](docs/images/models.jpg) |

每个界面的说明见 [项目介绍](docs/介绍.md)。

## 能做什么

- **店铺与日报**：每个店铺一个独立窗口，登录由你本人完成；采集经营数据，生成日报和告警。自动采集和操作目前只支持淘宝、天猫。
- **数字员工**：数据分析、竞品巡检、评价整理、对账等岗位按时间表执行。默认不上岗，默认试用期。
- **3D 办公室**：8 位员工在一间办公室里，谁在干活、谁拿着单子等你批，看画面就知道。五种外观，不喜欢可以换回卡片。
- **审批**：改价、回复评价、上新草稿这类要动店铺的事，先放进审批收件箱，你批准后才做。
- **主图、详情页、短视频**：调用你自己的豆包或千问账号生成；主图和详情页的文字由程序叠加。
- **模型中心**：可填豆包（火山方舟）、千问（阿里百炼）、智谱 GLM 的 API Key，或自定义的兼容接口。模型费用由各家直接向你收取。
- **备份**：店铺数据和设置每天在本机备份，可以恢复。

## 不做什么

不识别或绕过验证码；不伪装浏览器指纹；不刷单，不造假评价和销量。

自动操作店铺可能受平台规则限制，使用前请自己确认平台条款，风险由使用者承担。

## 从源码运行

需要 Git、Node.js 和 pnpm，版本见 [mise.toml](mise.toml)。Windows 上还需要 Visual Studio Build Tools（含 C++ 和 CMake）与 Python。

```powershell
pnpm bootstrap        # 首次初始化
pnpm dev:desktop      # 开发模式启动
pnpm typecheck        # 类型检查
pnpm test:engineering # 测试（要在类型检查之后跑，它会生成测试用到的文件）
```

有 10 个来自 ZCode 的测试文件在我们的 Windows 开发机上不通过，改动前后一样，不是电商部分的测试，主要和 Windows 环境、中文路径有关。

打 Windows 安装包，请在 PowerShell 里运行，不要用 Git Bash：

```powershell
$env:ZCODE_ENV = "production"
pnpm bundle:desktop -- --os win --arch x64
```

产物在 `packages/desktop/dist/`，没有代码签名，安装时 Windows 会提示「未知发布者」。

### 修改名称和图标

改 `branding/brand.json`，再运行 `pnpm brand:apply`。脚本要读 ZCode 的原始文件，先取一次：

```powershell
git fetch https://github.com/zai-org/ZCode.git 82a618d43999f50b22115cfba5d602ec2c6b9e8b:refs/heads/upstream
```

说明见 [branding/README.md](branding/README.md)。

## 代码在哪里

| 目录                              | 内容                                                         |
| --------------------------------- | ------------------------------------------------------------ |
| `packages/ecom-core`              | 电商业务规则：指标、日报、告警、数字员工、审批               |
| `packages/desktop/src/main/ecom*` | 桌面端：店铺窗口、采集、数据库、出图、备份                   |
| `packages/desktop/ecom-adapters`  | 页面采集规则                                                 |
| `packages/ui/src/ecom`            | 电商界面                                                     |
| `packages/ui/src/ecom/office`     | 3D 办公室：`officeState.ts` 算状态，`engine/` 只管画         |
| `branding`                        | 名称、图标、默认指令                                         |
| 其余目录                          | 来自 ZCode，改过的文件多数在开头标有 `Modified by EcomPilot` |

软件里的「团队服务器」是可选功能，服务器端代码不在本仓库。不连接它，其他功能照常使用。

## 数据与隐私

- 数据默认在 `%APPDATA%\EcomPilot`，没有接入统计上报，也关闭了 ZCode 的在线服务。
- API Key 用系统加密保存在本机；系统加密不可用时，对话用的 Key 会以明文保存。
- 使用 AI 功能时，相关内容会发给你选择的模型服务商。

## 来源与许可

本项目基于 [ZCode](https://github.com/zai-org/ZCode) v4.2.0 修改，按 [Apache-2.0](LICENSE) 许可发布。这是独立的第三方项目，与 Z.AI 及各电商平台没有隶属、合作或背书关系；ZCode 及各平台名称、标志归各自权利人所有。

详见 [NOTICE.md](NOTICE.md) 和 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。
