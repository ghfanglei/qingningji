# 青柠点到 V1：技术架构方案

**目标：** 在微信云开发中实现一个后台、Web 管理端、小程序成员/管理模式和服务号触达能力。  
**范围：** 技术选型、工程边界、云开发资源、数据访问和阶段性验证；不含具体业务页面代码。

## 1. 技术选型

| 层 | 选择 | 原因 |
| --- | --- | --- |
| 小程序 | 原生微信小程序 + TypeScript | iBeacon、蓝牙、扫码、订阅通知和微信登录直接使用原生 API，减少跨端封装的不确定性。 |
| Web 管理端 | React + Vite + TypeScript | 适合表格、筛选、导入和表单等管理后台；可部署至 CloudBase 静态网站托管。 |
| 共享前端 | TypeScript 类型、业务常量、状态文案、设计令牌 | 确保 Web 与小程序使用同一权限码、状态词和品牌规范。 |
| 后端 | CloudBase 云函数 + Node.js + TypeScript | 处理权限、状态流转、文件访问、导出、通知和定时任务；避免客户端直接写敏感数据。 |
| 数据库 | CloudBase 文档型云数据库 | V1 的组织、活动、状态和审计记录以文档结构为主，适合快速迭代。 |
| 文件 | CloudBase 云存储（私有） | 存放证明、任务附件和导出文件；通过云函数生成短时地址。 |
| Web 托管 | CloudBase 静态网站托管 + HTTP 访问服务 | 托管 Web 前端，并以同一域名将 `/api/*` 路由至云函数。 |
| 异步任务 | 云函数定时触发 | 生成周期活动、任务临期提醒、关闭过期会话、清理临时导出文件。 |

V1 不使用云托管和独立服务器。只有当 Excel/OCR/报表处理明显超出云函数运行限制、或出现长期连接需求时，再把相应单一任务迁入 CloudBase 云托管。

## 2. 总体架构

```text
小程序（成员模式 / 管理模式）
  ├─ 微信登录、iBeacon 扫描、扫码、订阅通知
  └─ wx.cloud.callFunction()

Web 管理端（React）
  ├─ 微信扫码登录
  └─ HTTPS /api/*

CloudBase 环境
  ├─ 云函数：统一鉴权、业务命令、异步处理
  ├─ 云数据库：组织、成员、活动、记录、审计
  ├─ 私有云存储：证明、附件、导出文件
  ├─ 静态网站托管：Web 管理端
  └─ HTTP 访问服务：Web API、登录回调

微信服务号
  └─ 可选内容与跳转小程序；不直接访问业务数据库
```

客户端只负责界面、表单校验、设备扫描和展示。所有会改变组织业务数据的动作必须通过云函数执行。小程序和 Web 不直接拥有数据库管理员权限。

## 3. 云环境与发布策略

### 3.1 环境

建立三个独立 CloudBase 环境：

| 环境 | 用途 | 数据规则 |
| --- | --- | --- |
| `dev` | 本地联调、开发者测试 | 只允许测试数据和测试设备。 |
| `staging` | 真实流程预演、灰度试用 | 使用脱敏或明确同意的试用数据。 |
| `prod` | 正式使用 | 仅存正式组织数据和附件。 |

环境 ID 不写死在业务代码中，由构建配置分别注入。生产环境不允许用测试小程序或测试 Web 域名直接访问。

### 3.2 发布顺序

1. 数据库索引和安全规则；
2. 共享类型、云函数和自动化测试；
3. 小程序/ Web 前端；
4. `dev` 联调；
5. `staging` 使用真实流程演练；
6. 生产灰度发布和监控。

任何数据库字段变更采用“新增字段 → 兼容读取 → 数据迁移 → 移除旧字段”的方式，避免已安装的小程序版本立刻失效。

## 4. 工程结构

```text
qingning-dian-dao/
├─ apps/
│  ├─ miniprogram/          # 原生小程序 TypeScript
│  └─ web-admin/            # React + Vite 管理端
├─ cloudfunctions/
│  ├─ identity/             # 账号、成员认领、超级管理员绑定
│  ├─ organization/         # 组织、角色、群组、审批
│  ├─ activity/             # 计划、活动、名单快照、生命周期
│  ├─ attendance/           # iBeacon 签到、补签、请假、更正
│  ├─ interaction/          # 点名、协作权限、确认
│  ├─ task/                 # 任务、提交、评阅
│  ├─ file/                 # 上传确认、临时访问地址、删除
│  ├─ export/               # Excel 导出
│  ├─ notification/         # 消息中心、订阅通知
│  └─ scheduler/            # 定时生成/提醒/清理
├─ packages/
│  ├─ domain/               # 类型、权限码、状态机、校验规则
│  ├─ ui-tokens/            # 青柠颜色、状态、文案与设计令牌
│  └─ test-fixtures/        # 测试数据工厂
├─ infrastructure/
│  ├─ cloudbase/            # 索引、安全规则、环境配置
│  └─ scripts/              # 数据迁移、种子数据、部署辅助
└─ docs/plans/
```

云函数按业务域拆分，但统一复用 `packages/domain` 的权限判定、字段校验、状态常量和审计方法。不要让每个函数自行复制角色判断。

## 5. 云函数边界

| 云函数 | 主要命令 | 必须执行的服务端规则 |
| --- | --- | --- |
| `identity` | 微信账号初始化、成员认领、超级管理员二维码绑定、资料修改申请 | 组织隔离、成员编号唯一、二维码一次性失效。 |
| `organization` | 管理员申请/审核、群组成员关系、协作权限 | 超级管理员与普通管理员范围检查、有效期、审计。 |
| `activity` | 周期计划、截图草稿确认、临时活动、名单快照、开始/结束/取消 | 授权群组、组件开关、活动状态机。 |
| `attendance` | 开启会话、iBeacon 签到、补签申请、请假、审核、更正 | 场地设备映射、时间窗、成员快照、幂等写入。 |
| `interaction` | 随机候选、互动记录、协作待确认、确认/撤销 | 群组范围、协作授权、已确认记录不可无痕覆盖。 |
| `task` | 发布、提交、评阅、退回、个别调整 | 任务对象快照、截止时间、文件归属、权限范围。 |
| `file` | 上传确认、下载地址、删除 | 业务记录归属、私有访问、删除审计。 |
| `export` | 创建导出、查询进度、下载权限 | 导出范围二次收缩、异步生成、临时文件失效。 |
| `notification` | 写消息中心、发送订阅通知 | 只向有效成员/管理员发送，失败不影响业务结果。 |
| `scheduler` | 生成未来活动、任务提醒、会话过期、文件清理 | 可重复执行、幂等、保留运行日志。 |

云函数接口采用“命令 + 明确输入对象”模式，例如 `attendance.checkIn`、`task.submit`，不开放通用数据库 CRUD 接口。

## 6. 数据库设计与索引

所有业务集合必须包含 `organizationId`、`createdAt`、`updatedAt`、`createdBy`；敏感变更同时写入 `auditLogs`。

### 6.1 基础集合

`users`、`organizations`、`memberProfiles`、`groups`、`groupMemberships`、`roleGrants`、`managerApplications`、`permissionGrants`、`profileChangeRequests`、`venues`、`beacons`、`beaconBindings`、`auditLogs`。

### 6.2 活动与业务集合

`activityPlans`、`activities`、`activityParticipants`、`activityChanges`、`attendanceSessions`、`attendanceRecords`、`attendanceEvents`、`lateSignApplications`、`leaveRequests`、`interactionRecords`、`interactionEvents`、`tasks`、`taskParticipants`、`taskSubmissions`、`taskReviews`、`taskChanges`、`notifications`、`files`、`exports`。

### 6.3 必备索引

| 集合 | 索引 |
| --- | --- |
| `memberProfiles` | `organizationId + memberNo` 唯一；`organizationId + userId`。 |
| `groupMemberships` | `groupId + memberProfileId + startAt`；`memberProfileId + endAt`。 |
| `roleGrants` | `userId + organizationId + status + endAt`。 |
| `activities` | `organizationId + status + startAt`；`organizationId + groupIds + startAt`。 |
| `attendanceRecords` | `activityId + participantId` 唯一；`organizationId + finalStatus + updatedAt`。 |
| `tasks` | `organizationId + status + dueAt`。 |
| `taskParticipants` | `taskId + memberProfileId` 唯一；`memberProfileId + status`。 |
| `notifications` | `userId + readAt + createdAt`。 |
| `auditLogs` | `organizationId + targetType + targetId + createdAt`。 |

上线前针对 50—150 人课堂的高频查询压测：活动现场名单、签到提交、待审核列表和成员首页待办必须避免全表扫描。

## 7. 安全设计

1. 云数据库默认最小客户端权限；成员、角色、活动、签到、任务、文件和审计记录的写操作只允许云函数执行。
2. 云函数从微信登录态取得当前用户，不信任前端传入的 `userId`、角色、组织或群组范围。
3. 每个命令使用统一 `authorize()`：账号有效 → 组织一致 → 角色有效 → 群组范围 → 模块开关 → 目标状态。
4. 文件通过 `file` 云函数校验后生成短时访问地址；禁止永久公开 URL。
5. 二维码会话和超级管理员绑定二维码均采用服务端生成、短时有效、单次使用和可撤销的随机令牌。
6. iBeacon UUID/Major/Minor 是场地识别信息，不作为账号凭证；所有签到仍绑定当前微信账号、活动时间和服务端会话。
7. 所有审批、更正、授权、设备变更、导出和删除写入审计日志。

## 8. iBeacon 技术验证（先做 POC）

在正式开发签到模块前，先用一台拟采购 iBeacon 和两部不同系统手机完成独立验证：

1. 小程序能在前台请求蓝牙权限并发现指定 UUID/Major/Minor；
2. 检测结果能稳定传回云函数；
3. 同一场地内可以区分两台不同 Minor 的设备；
4. 设备没电、蓝牙关闭、权限拒绝、切换前后台时，界面能给出明确重试路径；
5. 课堂真实距离和遮挡情况下，连续多次检测的成功率满足使用预期；
6. 不记录持续扫描数据，也不在后台进行定位。

POC 结论决定设备型号、广播参数、检测次数和用户提示，不在未验证前把 RSSI 距离阈值写进正式规则。

## 9. Web 微信扫码登录

Web 登录使用微信扫码完成平台账号识别。登录回调只负责把微信身份换成短时 Web 会话；每次 API 调用仍由云函数读取会话身份并重新计算组织角色授权。

超级管理员添加新超级管理员时生成一次性绑定二维码。此二维码和普通 Web 登录二维码用途不同：前者绑定一个指定组织的超级管理员授权，后者仅完成账号登录。

在开发第一个 Web 页面前，先验证所选微信开放平台/服务号主体下的扫码登录配置和回调域名要求；这是一项上线前置配置，而不是前端临时绕过项。

## 10. 监控、备份与成本

- 为云函数设置错误率、执行时长、超时和调用量告警；为导出与定时任务记录独立运行日志。
- 每周检查数据库容量、云存储容量、下载流量、函数调用和失败通知数量。
- 生产环境开启数据库备份与恢复策略；对导入、迁移和批量删除提供可审计记录。
- 文件大小/数量、导出保留期和通知频率由组织套餐配置控制，但 V1 不显示收费页面。
- 首批自用阶段设置成本告警阈值，先用真实课堂数据测量，再决定套餐与设备价格。

## 11. 分阶段开发顺序

1. 建立 monorepo、CloudBase 三环境、共享类型和数据库安全规则。
2. 实现账号、成员认领、三类角色、普通管理员审核、群组和审计。
3. 完成 iBeacon POC；通过后实现设备登记、场地绑定、活动和签到。
4. 实现点名互动、协作权限和任务提交。
5. 实现文件、导出、消息中心、订阅通知与 Web 管理页面。
6. 用一个真实群组进行 staging 试运行，修复流程问题后再扩展。

## 12. V1 技术验收

1. 开发、试运行、生产环境的账号、数据、文件和设备配置彼此隔离。
2. 小程序与 Web 使用同一组织、角色、状态和权限逻辑；不出现两套账号体系。
3. 任一敏感写操作绕过前端直接调用时，云函数均能拒绝越权请求。
4. iBeacon POC 通过后，普通签到必须在小程序前台完成设备校验；二维码不能单独写入签到。
5. 50—150 人活动现场的签到、名单刷新和待审核查询可在目标网络条件下稳定运行。
6. 私有文件、导出文件、审计、通知和定时任务均有可观察的日志与失败处理。
