# 身份与成员审核持久化设计

## 结论

当前 `identity` 服务仅适合本地测试：成员、认领和审核数据都存放在内存中。CloudBase 云函数每次执行可能重新创建进程，因此不能直接部署这套实现。正式接入前，身份服务必须通过异步仓储读写 CloudBase 集合。

## 目标

先持久化成员导入、成员认领、成员修改申请、审核和解绑。这条链路覆盖当前管理端的成员页与待审核页，不提前迁移活动、签到或任务。

## 仓储边界

新增 `IdentityRepository`。服务只调用仓储，不直接调用 CloudBase SDK。仓储提供以下事务能力：

- 按 `organizationId + managerId` 查询成员、群组、申请和日志。
- 在同一事务内创建成员与群组归属。
- 原子认领成员：仅当 `userId` 为空时写入，避免两个账号同时认领。
- 原子审核申请：读取待审核申请、验证状态、更新成员或清除绑定、写入申请状态和变更日志。

本地测试使用内存仓储；CloudBase 版本使用文档数据库事务。两者遵守同一接口。

## CloudBase 文档

| 集合 | 关键字段 |
| --- | --- |
| `memberProfiles` | `organizationId`、`managerId`、`name`、`memberNo`、`userId`、`groups`、审计字段。 |
| `memberChangeRequests` | `organizationId`、`managerId`、`memberProfileId`、`userId`、申请前后值、状态、申请与审核时间。 |
| `memberChangeLogs` | `organizationId`、`managerId`、`memberProfileId`、`requestId`、前后值、操作人、操作时间。 |

群组仍从成员导入时的 `groups` 字段汇总。后续若需要跨管理员共享群组或群组有效期，再迁移到独立 `groups` 与 `groupMemberships` 集合。

## 安全规则

1. 小程序和 Web 端不直接写数据库。
2. 命令入口从云函数身份上下文取得 `userId`，不接受前端指定审核人。
3. 普通管理员范围固定为自己的 `managerId`；所有读取和写入都带 `organizationId + managerId` 条件。
4. 审核事务在提交前再次检查申请为 `pending`，防止重复审核。
5. 解绑只清除原 `userId`，不设置新账号；新成员必须重新认领。

## 分批实施

1. 定义异步仓储接口和内存实现，并把现有身份测试迁移到该接口。
2. 增加 CloudBase 仓储适配器，使用事务完成认领和审核。
3. 增加真实云函数入口：初始化 SDK、读取微信身份、加载授权、调用命令处理器。
4. 在开发环境配置环境 ID 后，手动创建集合与索引，导入一份测试名册验证全链路。

不在本阶段部署生产环境，也不写入真实学生数据。
