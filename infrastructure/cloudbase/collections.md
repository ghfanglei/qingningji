# 数据集合

每个业务文档至少含 `organizationId`、`createdAt`、`updatedAt`、`createdBy`；敏感动作另写入 `auditLogs`。

## 身份与组织

`users`、`organizations`、`memberProfiles`、`groups`、`groupMemberships`、`roleGrants`、`managerApplications`、`permissionGrants`、`memberChangeRequests`、`memberChangeLogs`、`auditLogs`。

网页登录另外使用 `webLoginChallenges` 与 `webSessions`。挑战 5 分钟失效且只能领取一次；网页登录会话 8 小时失效，数据库安全规则不向客户端开放这两个集合。

`memberChangeRequests` 保存成员资料修改与解绑申请；`memberChangeLogs` 保存审核或管理员直接修改后的前后值。两者均按 `organizationId` 与 `managerId` 隔离查询，附件只保存私有文件路径。

`managerApplications` 保存微信用户在网页或小程序提交的管理员申请和超级管理员审核结果。已认领名册的姓名、编号由名册读取；未认领者可向已设置超级管理员的真实组织申请，姓名、编号标记为本人填写，审核界面提示人工核验。申请人只能查看自己的记录。超级管理员在网页审核并发放或停用 `roleGrants` 中的普通管理员授权，审批动作写入 `auditLogs`。批准未认领申请不会创建人员名册记录或普通成员授权。目前普通管理员授权同时包含人员与任务管理，且只能管理自己工作空间的数据。dev 环境的 `managerApplications` 和 `auditLogs` 集合 ACL 为 `ADMINONLY`，客户端只能通过云函数访问。

## 任务与签到

当前使用 `tasks`、`taskParticipants`、`taskSubmissions`、`taskReviews`、`taskChanges`、`checkinDevices`、`checkinSessions`、`checkinRecords`、`checkinLeaveRequests`、`notifications`、`files`、`exports`。旧活动和旧考勤集合如在云端存在，仅保留历史数据，不再由新流程写入。

`tasks` 保存任务内容和发布时的成员快照。`taskParticipants` 为每名成员保存任务归属和 `submissionVersion` 计数器；云函数在事务中递增该计数器，再写入一份不可覆盖的 `taskSubmissions` 版本。提交记录按成员或任务所属管理员隔离查询，附件只保存微信云存储的私有文件标识。

新的签到使用 `checkinDevices`、`checkinSessions`、`checkinRecords` 和 `checkinLeaveRequests`。设备按 `organizationId` 与登记管理员 `managerId` 隔离，普通管理员登记后由同组织超级管理员审核；设备不保存固定地点。签到任务保存地点、事项和发布时的群组成员快照，签到记录与请假申请均按任务和名册身份唯一。请假证明图片上传到私有云存储，管理员经已鉴权的 `identity` 云函数取得临时预览地址。四个集合仅经云函数读写，不向客户端直接开放。实体 iBeacon 参数由管理员录入，开发环境不创建示例设备或签到记录。

客户端不得直接写入上述集合。所有写入均应由已鉴权的云函数完成；文件仅保存私有路径与归属信息。
