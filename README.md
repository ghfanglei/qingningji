# 青柠点到

青柠点到是一个以 iBeacon 现场签到为核心的活动协作工具。

## 工作区

- `apps/miniprogram`：原生微信小程序
- `apps/web-admin`：Web 管理端
- `cloudfunctions`：CloudBase 云函数
- `packages/domain`：共享领域模型与状态规则
- `packages/ui-tokens`：青柠视觉令牌和状态文案
- `packages/test-fixtures`：共享测试数据

## 本地检查

```bash
pnpm install
pnpm typecheck
pnpm test
```

真实的 CloudBase 环境 ID、密钥和生产配置不得提交到仓库。
