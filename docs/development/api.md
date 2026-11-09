# API 接口

## Web HTTP

统一使用 `POST /api/<命令>`，请求为 JSON 对象，响应为 JSON。浏览器应携带同源 Cookie。成功直接返回对象、数组或布尔值，失败通常返回 `{"error":"说明"}`。业务错误的 HTTP 状态由路由映射，调用方需同时检查 HTTP 状态和错误信息。

```http
POST /api/task.list
Content-Type: application/json

{"organizationId":"org-test"}
```

除 `start`、`poll` 外均需网页登录。登录 Cookie 名为 `qingning_session`，限定 `Path=/api`，设置 `HttpOnly`、`Secure`、`SameSite=Strict`，有效期 8 小时。服务端从会话确定操作者，客户端传入的 `managerId` 不能替代授权。

| 状态 | 常见含义 |
| --- | --- |
| 200、202 | 请求成功；202 用于等待扫码确认 |
| 400、401、403 | 请求无效、登录失效或权限不足 |
| 404、405 | 资源不存在或不可见、命令未知或 HTTP 方法不支持 |
| 422、503、500 | 内容无法处理、所需服务未配置或不可用、其他服务异常 |

### 登录和账户

| 命令 | 请求字段 | 成功结果 |
| --- | --- | --- |
| `start` | 空对象 | `challengeId, verifier, expiresAt, qrImage, qrMode`；二维码模式为 `wechat` 或 `in-app` |
| `poll` | `challengeId, verifier` | 未确认时 202 和 `status: pending`；确认时 200 和 `status: confirmed`，同时下发 Cookie |
| `logout` | 空对象 | `status: signed_out`，撤销会话并清除 Cookie |
| `me` | 空对象 | `userId, displayName, organizations, memberOrganizations, accountApplications, availableOrganizations` |
| `account.update` | `displayName`（1–30 字符） | 更新后的 `displayName` |
| `account.claim-options` | `name, memberNo` | 匹配的组织选项 `[{id,name}]` |
| `account.claim` | `organizationId, name, memberNo` | `memberProfileId, memberProfileIds, userId` |

扫码挑战 5 分钟有效。小程序调用 `identity.confirm-web-login` 确认，浏览器使用原始 `verifier` 领取一次会话。

### 管理员申请

下表命令使用 `manager-applications.` 前缀，请求均包含 `organizationId`。

| 后缀 | 其他字段 | 成功结果与权限 |
| --- | --- | --- |
| `submit` | `purpose, feeAcknowledged: true`；可选 `applicantName, memberNo` | 提交本人申请；未认领者填写姓名和编号 |
| `mine` | 无 | 本人申请列表 |
| `list`、`admins` | 无 | 申请列表、管理员授权列表；超级管理员 |
| `review` | `applicationId, decision`；可传 `permissionCodes` | 审核结果；超级管理员 |
| `revoke` | `grantId` | `grantId, status: revoked`；超级管理员 |

审核字段 `decision` 使用 `approved` 或 `rejected`。当前普通管理员授权以服务端实现为准。

### 名册管理

下表命令使用 `identity.` 前缀，请求均包含 `organizationId`。需 `member.manage`，查询和修改限当前管理员工作空间。

| 后缀 | 其他字段 | 成功结果 |
| --- | --- | --- |
| `members`、`archived-members`、`groups` | 无 | 在册、归档人员或群组 |
| `import-roster` | `rows: [{name, memberNo, groups?, personType?}]` | `createdMembers, updatedMembers, skippedCount` |
| `update-member` | `memberId, changes`；允许 `name, memberNo, groups, personType` | 修改后的人员记录 |
| `archive-member`、`restore-member`、`unbind-member` | `memberId` | `{memberId,status}`，依次为 `archived/active/unbound` |
| `delete-group` | `groupName` | `groupName, affectedMembers` |
| `member-change-requests`、`member-change-logs` | 无 | 申请列表或变更日志 |
| `review-member-change-request` | `requestId, decision` | 审核结果 |

`groups` 字段为字符串数组，`personType` 为 `student`、`employee` 或 `unspecified`。

### 任务管理

下表命令使用 `task.` 前缀，请求均包含 `organizationId`，需 `task.manage`。

| 后缀 | 其他字段 | 成功结果 |
| --- | --- | --- |
| `list`、`submissions` | 无 | 当前工作空间的任务或提交列表 |
| `create` | `id, name, dueAt, allowLate, participantIds`，可加下文的配置字段 | 任务 |
| `update` | `taskId` 和顶层变更字段 | 更新后的任务 |
| `delete` | `taskId` | 成功时 `true` |
| `review` | `submissionId, score, memberVisibleFeedback` | 评分后的提交；原始分数范围 0–100 |
| `return` | `submissionId, memberVisibleFeedback` | 退回后的提交 |
| `upload` | `name, base64` | `fileId, name`；单文件最多 5 MiB |
| `file-url`、`file-preview` | `fileId` | 临时地址或预览对象；预览类型包括 `text`、`pdf`、`image`、`unsupported` |
| `ai-review` | `submissionId` | `score, feedback, reasoning`，需另调 `review` 保存 |

任务可选字段为 `description, guidance, fileTypes, maxFileSizeMb, lateDueAt, onTimeCoefficient, lateCoefficient, targetGroups, groupParticipantIds, attachmentFileIds, attachmentFileNames`。编辑可改这些字段以及 `name, dueAt, allowLate, participantIds`。时间使用带时区的 ISO 8601 字符串。参与者 ID 指当前工作空间的名册记录。

### Web 成员任务

下表请求均包含本人已认领且未归档的 `memberProfileId`。

| 命令 | 其他字段 | 成功结果 |
| --- | --- | --- |
| `task.mine` | 无 | 已分配任务及最近提交状态 |
| `task.member-file-url` | `taskId, fileId` | `{url}`，只允许读取该任务的发布附件 |
| `task.member-upload` | `taskId, name, base64` | `{uploadId,name}`，受任务文件类型与单文件上限约束，最高 5 MiB |
| `task.member-submit` | `taskId`，以及 `content`、`link`、`uploadId` 至少一项 | 保存后的提交版本；链接只接受 HTTP(S)，上传凭据必须属于同一账号、名册身份和任务 |

### 签到

下表管理命令使用 `checkin.` 前缀并带 `organizationId`。例外是 `checkin.mine`，只需有效会话，返回本人签到任务、签到与请假状态。

| 后缀 | 其他字段 | 成功结果 |
| --- | --- | --- |
| `devices`、`sessions` | 无 | 设备或签到任务列表 |
| `device-register` | `name, uuid, major, minor` | 登记设备 |
| `device-update` | `deviceId, changes`；可修改 `name, uuid, major, minor` | 更新设备 |
| `device-review` | `deviceId, decision`；可选 `note` | 审核设备；同组织超级管理员 |
| `device-disable` | `deviceId` | 停用设备 |
| `session-create` | `name, location, groupNames, deviceId, startsAt, onTimeUntil, closesAt`；可选 `instructions` | 创建签到任务并保存参与名单快照 |
| `session-roster` | `sessionId` | 签到任务及逐人签到、请假信息 |
| `leave-review` | `sessionId, memberProfileId, decision`；可选 `note` | 请假审核结果 |
| `leave-proof-url` | `sessionId, memberProfileId` | `{url}` |

## 微信小程序云函数

使用小程序共享 CloudBase 客户端调用 `callFunction({name,data})`，业务返回值从 SDK 响应的 `result` 读取。下表字段写在 `data` 中。业务异常由云函数抛出。身份来自微信运行时上下文，共享环境会校验来源小程序。

| 云函数 | `data.command` | 其他字段与结果 |
| --- | --- | --- |
| `identity` | `identity.session` | 获取微信账号会话、组织及名册工作空间 |
| `identity` | `claimMember` | `name, memberNo`，可选 `organizationId`；认领成员身份 |
| `identity` | `identity.confirm-web-login` | `challengeId`；确认网页登录 |
| `identity` | `identity.manager-application.submit`、`identity.manager-application.mine` | 均需 `organizationId`；提交另需 `purpose`，可带 `applicantName, memberNo` |
| `identity` | `checkin.mine` | 本人签到任务 |
| `identity` | `checkin.submit` | `sessionId, uuid, major, minor`，可带 `rssi`；返回签到记录 |
| `identity` | `checkin.leave-submit` | `sessionId, reason, proofFileId`；返回请假记录 |
| `task` | `task.mine` | 建议明确传 `organizationId, managerId` 来选定工作空间；返回本人任务 |
| `task` | `task.submit` | 工作空间字段及 `taskId`，可带 `content, link, fileIds`；至少提供一项提交内容 |
| `task` | `task.attachment-url` | 工作空间字段及 `fileId`；返回 `{url}` |
| `task` | `task.list/create/update/delete/submissions/review/return` | 斜线分隔的后缀代表独立命令；参数见任务管理，要求管理员授权 |
| `export` | `export.query` | 建议显式传 `organizationId`；`kind` 为 `members/tasks/submissions` 之一，需 `export.manage`，返回 `kind, generatedAt, columns, rows` |

`identity` 也把名册管理命令交给同一个鉴权处理器，使用扁平字段。小程序附件和请假证明通过共享云客户端上传，再把云文件标识交给业务命令。独立 `export` 的命令没有对应的 Web HTTP 路由。

## 源码入口

- [Web 路由与错误映射](../../cloudfunctions/identity/src/web-api.ts)
- [名册命令校验](../../cloudfunctions/identity/src/persistent-command-handler.ts)
- [小程序身份与签到入口](../../cloudfunctions/identity/src/cloud-function-entry.ts)
- [任务云函数入口](../../cloudfunctions/task/src/cloud-function-entry.ts)和[任务管理命令](../../cloudfunctions/task/src/persistent-manager-command-handler.ts)
- [导出云函数命令](../../cloudfunctions/export/src/command-handler.ts)
