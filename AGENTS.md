# AGENTS.md

给参与者和 AI 编程助手的项目规则。ZCode 原来的规则保留在 `docs/ZCODE-AGENTS.md`。

## 原则

1. 系统负责数据正确和操作安全，AI 只负责理解和分析。
2. 底座少改：ZCode 原有代码能隐藏就不删除，能加开关就不改逻辑；电商代码放在 `ecom*` 目录里。
3. 改过的 ZCode 文件，在开头加一行 `// Modified by EcomPilot: <一句话说明>`（Apache-2.0 要求标注修改）。
4. 没验证过的写「未验证」，不写「通过」。

## 规则

1. TypeScript strict；新代码不用 `any`；跨进程、跨模块的数据用 zod 校验。
2. 提交前类型检查和测试要通过；不用 `--no-verify`，不靠删除或注释测试来变绿。
3. 不把 API Key、密码、令牌、真实店铺数据写进代码、测试、截图或提交。
4. 不做验证码绕过、浏览器指纹伪装、刷单、虚假评价和伪造销量。
5. 改价、上下架、发布、退款、群发这类操作必须先经过人的审批。
6. 新文件要放进 `architecture-policy.yaml` 登记过的模块；用 `pnpm architecture:check -- --changed` 检查。

## 常用命令

```powershell
pnpm bootstrap
pnpm dev:desktop
pnpm typecheck
pnpm lint
pnpm vitest run --project engineering <路径>
```
