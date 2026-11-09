# 青柠集

青柠集帮助组织管理任务、考勤和任务提交，兼顾学生与员工的使用场景。现场签到是考勤的一种方式。

## 设计原则

- 操作极简：常用任务尽量用少量步骤完成，减少重复填写和不必要的确认。
- 便捷易找：任务安排、考勤记录、任务提交与处理进度应有清晰入口和状态。
- 围绕实际工作：优先完善真实业务流程，界面和数据以当前组织的实际内容为准，不使用演示数据代替功能。
- 适配不同身份：学生、员工和管理员只看到与自己相关的操作，并使用一致、易懂的用语。

## 工作区

- `apps/miniprogram`：原生微信小程序
- `apps/web-admin`：Web 管理端
- `cloudfunctions`：CloudBase 云函数
- `packages/domain`：共享领域模型与状态规则
- `packages/ui-tokens`：青柠视觉令牌和状态文案
- `packages/test-fixtures`：共享测试数据

## 开发文档

[开发交接、功能总览、API 和数据库](docs/development/README.md)

## 本地检查

```bash
pnpm install
pnpm typecheck
pnpm test
```

真实的 CloudBase 环境 ID、密钥和生产配置不得提交到仓库。
