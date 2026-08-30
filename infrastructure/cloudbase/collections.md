# 数据集合

每个业务文档至少含 `organizationId`、`createdAt`、`updatedAt`、`createdBy`；敏感动作另写入 `auditLogs`。

## 身份与组织

`users`、`organizations`、`memberProfiles`、`groups`、`groupMemberships`、`roleGrants`、`managerApplications`、`permissionGrants`、`memberChangeRequests`、`memberChangeLogs`、`venues`、`beacons`、`beaconBindings`、`auditLogs`。

`memberChangeRequests` 保存成员资料修改与解绑申请；`memberChangeLogs` 保存审核或管理员直接修改后的前后值。两者均按 `organizationId` 与 `managerId` 隔离查询，附件只保存私有文件路径。

## 活动与业务

`activityPlans`、`activities`、`activityParticipants`、`activityChanges`、`attendanceSessions`、`attendanceRecords`、`attendanceEvents`、`lateSignApplications`、`leaveRequests`、`interactionRecords`、`interactionEvents`、`tasks`、`taskParticipants`、`taskSubmissions`、`taskReviews`、`taskChanges`、`notifications`、`files`、`exports`。

`tasks` 保存任务内容和发布时的成员快照。`taskParticipants` 为每名成员保存任务归属和 `submissionVersion` 计数器；云函数在事务中递增该计数器，再写入一份不可覆盖的 `taskSubmissions` 版本。提交记录按成员或任务所属管理员隔离查询，附件只保存微信云存储的私有文件标识。

客户端不得直接写入上述集合。所有写入均应由已鉴权的云函数完成；文件仅保存私有路径与归属信息。
