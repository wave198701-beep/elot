<div align="center">
  <img src="packages/ui/src/assets/ecom-app-logo.generated.svg" alt="Bodong Digital Commerce" width="96" height="96" />
  <h1>波动数字电商</h1>
  <p>An AI desktop app for online shop operators. Bring your own model; your data stays on your computer.</p>
  <p><a href="README.md">简体中文</a> | English</p>
</div>

> **Status: trial.** Developed mainly on Windows and tested with automated tests and local mock services. It has not been verified with real shops or real API keys yet.

![3D office](docs/images/office.jpg)

Website (Chinese), including what is unfinished: <https://wave198701-beep.github.io/elot-site/>

## Download

**[Windows trial installer](https://github.com/wave198701-beep/elot/releases/tag/v4.2.0-elot.1)** (64-bit, about 195 MB). It is not code-signed, so Windows shows an "Unknown publisher" warning; check the SHA-256 on the release page first. Installed on Windows 11 only so far; Windows 10 is untested.

## Screens

| Home                                         | Shops                                   |
| -------------------------------------------- | --------------------------------------- |
| ![Home](docs/images/home.jpg)                | ![Shops](docs/images/shops.jpg)         |
| **Approval inbox**                           | **Daily report**                        |
| ![Approval inbox](docs/images/approvals.jpg) | ![Daily report](docs/images/report.jpg) |
| **Product images**                           | **Model center**                        |
| ![Product images](docs/images/visual.jpg)    | ![Model center](docs/images/models.jpg) |

The interface is mainly in Chinese. Shops and numbers in the screenshots are demo data.

## Features

- Separate window per shop, data collection, daily reports and alerts (Taobao and Tmall only). People always sign in themselves.
- Scheduled "digital employees". Anything that changes a shop goes to an approval inbox first.
- 3D office: see who is working and who is waiting for your approval. Five looks, or switch back to cards.
- Product images, detail pages and short videos generated with your own Volcengine Ark or Alibaba Bailian account.
- API keys for Volcengine Ark, Alibaba Bailian, Zhipu GLM, or any compatible endpoint.
- Daily local backup and restore.

The app does not bypass captchas, spoof browser fingerprints, or create fake orders or reviews. Automating a shop may be restricted by the platform's terms; check them before use.

## Build

Install Git, Node.js and pnpm (versions in [mise.toml](mise.toml)). Windows also needs Visual Studio Build Tools with C++ and CMake, and Python.

```powershell
pnpm bootstrap
pnpm dev:desktop

# Windows installer, run in PowerShell
$env:ZCODE_ENV = "production"
pnpm bundle:desktop -- --os win --arch x64
```

The optional team server is not part of this repository.

## Origin and license

Based on [ZCode](https://github.com/zai-org/ZCode) v4.2.0 and released under [Apache-2.0](LICENSE). Most modified files start with `Modified by EcomPilot`. This is an independent project, not affiliated with or endorsed by Z.AI or any e-commerce platform. See [NOTICE.md](NOTICE.md) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
