# 青柠集开发交接

这套文档描述当前仓库源码、客户端入口和部署清单。实际环境的部署版本、集合索引和权限需要由维护者在对应环境中核对。

- [功能总览](features.md)
- [API 接口](api.md)
- [CloudBase 数据库与存储](database.md)

## 开发入口

| 路径 | 职责 |
| --- | --- |
| `apps/web-admin` | 管理工作台与成员网页版，通过同源 HTTP API 访问云端 |
| `apps/miniprogram` | 微信登录确认、身份认领、任务提交和现场签到 |
| `cloudfunctions` | 鉴权、业务写入、附件授权和 CloudBase 查询 |
| `packages/domain` | 共享领域类型、角色与状态规则 |
| `packages/test-fixtures` | 本地测试数据，可用于开发和复现 |
| `infrastructure/cloudbase` | 环境说明、索引、权限设计和备份集合清单 |

在仓库根目录执行：

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm lint
pnpm --dir apps/web-admin run build
QINGNING_API_ORIGIN=https://your-test-gateway.example pnpm --dir apps/web-admin run preview
```

将示例中的 `QINGNING_API_ORIGIN` 替换为团队测试网关。Web 预览通常使用 `127.0.0.1:4173`，并代理同源 `/api`。未设置变量时脚本会使用仓库内置的远程网关地址，因此每次启动测试预览时显式指定目标。小程序用微信开发者工具打开 `apps/miniprogram`，由维护者提供获准调用的 AppID 与资源环境配置。执行 CloudBase 命令前，分别核对 CLI、网关和小程序的目标环境。仓库中的默认环境配置应按受控环境对待，环境名称不能作为是否可写的依据。

## 改动验证

1. 在测试环境准备模拟组织、管理员和两份不同工作空间的成员名册。
2. 验证名册导入、认领、网页登录和跨工作空间访问拒绝。
3. 发布文档任务，验证提交、附件授权、评分、退回及再次提交的版本。
4. 用获准设备验证准时签到、迟到、重复签到、请假审核和证明预览。
5. 导出 Excel，抽查人数、提交状态、成绩和签到明细与界面一致。

团队成员从独立分支提交 PR，注明改动涉及的接口、集合、测试结果和是否需要迁移。AI 开发使用测试数据和最小权限，真实名册、提交内容、会话、私有附件、凭据和备份留在受控环境。生产部署、数据库迁移与恢复由指定维护者执行。
