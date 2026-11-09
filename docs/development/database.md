# CloudBase 数据库与存储

本文按当前持久化代码记录关键字段、关系和约束。CloudBase 使用文档集合。业务 ID 常保存在 `id`，部分读取路径兼容 CloudBase `_id`；文档键可能经编码或由复合键生成，更新时沿用对应 repository 的规则。时间通常以 ISO 8601 字符串保存，授权有效期比较使用日期。公共审计字段按集合和写入路径实际存在。

## 身份、名册、授权与会话

| 集合 | 关键字段 | 关系与约束 |
| --- | --- | --- |
| `users` | `id, openId, displayName?, status, createdAt, updatedAt` | 微信账号；`openId` 配置为唯一索引 |
| `organizations` | `id, name` | 组织信息；名册、授权及工作空间业务通过 `organizationId` 引用 |
| `memberProfiles` | `id, organizationId, managerId, memberNo, name, personType?, groups, userId?, status?` | 名册记录；`userId` 表示已绑定账号；`groups` 存名称数组；归档值为 `archived`；索引配置按组织、管理员和编号唯一 |
| `roleGrants` | `id, userId, organizationId, role, status, permissionCodes, effectiveFrom, effectiveTo?` | 业务角色为 `member/admin/super_admin`；读取兼容部分旧 `startAt/endAt` 字段；撤销普通管理员授权会记录撤销信息 |
| `managerApplications` | `id, userId, organizationId, applicantName, memberNo, rosterClaimed, purpose, status`，以及审核字段 | 申请状态包含 `pending/approved/rejected/revoked`；同组织超级管理员审批并发放或撤销授权 |
| `memberChangeRequests` | `id, organizationId, managerId, memberProfileId, userId, type, before, changes, reason, status, requestedAt`，以及审核字段 | `type` 为 `profile/unbind`；审核只处理同工作空间的待审记录 |
| `memberChangeLogs` | `id, organizationId, managerId, memberProfileId, requestId, type, action, before, after, operatorId, operatedAt` | 保留资料及解绑操作前后信息；与名册和变更申请关联 |
| `auditLogs` | `id, organizationId, actorId, targetType, targetId, action, createdAt` 等 | 记录管理员申请、设备及请假等敏感动作；具体载荷按写入点定义 |
| `webLoginChallenges` | `id, verifierHash, status, expiresAt, userId?` | `pending → confirmed → used`；5 分钟有效；事务中领取一次 |
| `webSessions` | `id, userId, expiresAt, revokedAt?` | 文档 ID 为会话令牌的 SHA-256；8 小时有效；注销设置 `revokedAt` |

当前人员群组列表由 `memberProfiles.groups` 汇总。变更群组时要区分当前名册和已发布任务的参与名单。

## 文档任务与附件

| 集合 | 关键字段 | 关系与约束 |
| --- | --- | --- |
| `tasks` | `id, organizationId, managerId, name, dueAt, allowLate, lateDueAt?, participantIds, targetGroups?, groupParticipantIds?, attachmentFileIds?, attachmentFileNames?`，以及说明、文件限制和评分系数 | 属于发布管理员；参与者引用名册记录；群组与参与名单用于任务展示和报表；`publicationStatus` 用于发布过程的可见性控制 |
| `taskParticipants` | `taskId, memberProfileId, organizationId, managerId, status, submissionVersion` | 每个任务和名册身份一条关联；参与版本计数和成员查询 |
| `taskSubmissions` | `id, taskId, organizationId, managerId, memberProfileId, version, content, link?, fileIds, late, submittedAt, status`，以及 `score, rawScore, scoreCoefficient, memberVisibleFeedback, reviewerUserId, reviewedAt` 等可选字段 | 以 `taskId + memberProfileId + version` 唯一；状态为 `submitted/late/returned/reviewed`；`not_submitted` 是读取时计算的状态 |
| `files` | Web 成员上传记录含 `id, kind, userId, memberProfileId, taskId, fileId, name, size, status, createdAt, submissionId?` | Web 提交使用 `uploadId` 查找；状态从 `uploaded` 到 `submitted`；提交时验证账号、名册和任务归属 |

新提交在事务中递增参与记录的 `submissionVersion` 并写入新版本。评分和退回更新对应提交版本；评分同时保存原始分数、系数和折算结果。附件实体放在私有云存储，数据库保存引用；授权后按需生成临时地址。小程序上传路径和 Web 上传凭据的实现不同，修改文件流程时应分别验证。

## 签到与请假

| 集合 | 关键字段 | 关系与约束 |
| --- | --- | --- |
| `checkinDevices` | `id, organizationId, managerId, name, uuid, major, minor, status`，以及审核字段 | 同组织 `uuid + major + minor` 唯一；`pending/approved/rejected/disabled`；设备没有固定签到地点 |
| `checkinSessions` | `id, organizationId, managerId, deviceId, name, location, instructions, groupNames, participants, startsAt, onTimeUntil, closesAt` | 参与人快照包含名册 ID、姓名、编号和所属群组；发起时设备须归当前管理员且已通过审核 |
| `checkinRecords` | `id, sessionId, organizationId, managerId, memberProfileId, userId, deviceId, status, checkedAt, observedRssi` | 同一签到任务与名册身份唯一；`on_time/late`；同一有效签到重复请求可返回已有记录 |
| `checkinLeaveRequests` | `id, sessionId, organizationId, managerId, memberProfileId, userId, reason, proofFileId, status, submittedAt`，以及审核字段 | 同一签到任务与名册身份唯一；`pending/approved/rejected/withdrawn`；成功签到可撤回待审请假，已批准请假会阻止签到 |

## 兼容集合、索引和安全规则

- `groups`、`groupMemberships`、`permissionGrants`、`taskReviews`、`taskChanges`、`notifications`、`exports` 出现在基础设施设计或备份清单中。当前名册、评分、Web 导出等主流程使用上文列出的持久化路径。历史环境可能仍有旧活动等集合，清理前由维护者核实依赖与保留要求。
- [索引配置](../../infrastructure/cloudbase/indexes.json)包含唯一约束和常用查询索引，不能用于推断云端已成功创建的索引。新增查询时把组织和工作空间过滤条件、排序、数据量及索引一并评估。
- [安全规则设计](../../infrastructure/cloudbase/security-rules.json)默认拒绝，客户端直接写入列表为空，私有附件由云函数授权预览。实际权限以目标环境部署为准。测试至少覆盖未登录、跨组织、同组织跨管理员、他人附件与已撤销授权。
- 备份脚本维护独立的集合清单。新增持久化集合时同步评估索引、权限、备份和旧文档兼容，先在测试环境验证。

## 源码入口

- [名册 repository](../../cloudfunctions/identity/src/cloudbase-repository.ts)和[管理员授权](../../cloudfunctions/identity/src/manager-applications.ts)
- [网页登录](../../cloudfunctions/identity/src/web-login.ts)
- [任务 repository](../../cloudfunctions/task/src/cloudbase-repository.ts)和[持久化类型](../../cloudfunctions/task/src/repository.ts)
- [签到持久化服务](../../cloudfunctions/identity/src/checkin.ts)
