# 小程序活动入口 Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 让活动二维码自动带入组织和活动，并按活动配置展示名单验证、首次登记或临时签到入口。

**Architecture:** 先以纯函数解析小程序启动参数并生成模式表单，再由 `attendance` 云函数以活动记录为唯一事实来源返回公开入口上下文。入口页不再接收手工组织 ID；后续签到写入复用同一活动上下文和微信可信身份。

**Tech Stack:** 原生微信小程序、TypeScript、CloudBase 云函数、Node.js test runner

---

### Task 1: 活动入口参数与表单模型

**Files:**
- Create: `apps/miniprogram/services/activity-entry.ts`
- Test: `apps/miniprogram/test/activity-entry.test.mjs`

**Step 1: Write the failing test**

覆盖直接 query、URL 编码 scene、缺少活动参数，以及三种模式对应字段与按钮文案。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test apps/miniprogram/test/activity-entry.test.mjs`
Expected: FAIL，因为入口模型尚不存在。

**Step 3: Write minimal implementation**

实现 `resolveActivityLocator`、`entryPresentationFor` 和 `validateEntryFields`，不在客户端决定活动真实模式。

**Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test apps/miniprogram/test/activity-entry.test.mjs`
Expected: PASS。

### Task 2: 云端公开活动入口上下文

**Files:**
- Modify: `cloudfunctions/attendance/src/repository.ts`
- Modify: `cloudfunctions/attendance/src/cloudbase-repository.ts`
- Modify: `cloudfunctions/attendance/src/cloud-function-entry.ts`
- Modify: `cloudfunctions/attendance/src/persistent-manager-command-handler.ts`
- Test: `cloudfunctions/attendance/test/cloud-function-entry.test.mjs`

**Step 1: Write the failing test**

验证普通微信用户无需管理员权限即可读取指定活动的安全字段；返回模式来自数据库，且活动不存在时失败。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/attendance/test/cloud-function-entry.test.mjs`
Expected: FAIL，因为 `attendance.entry-context` 尚未实现。

**Step 3: Write minimal implementation**

活动模型增加 `entryMode`，管理员创建接口接受三种枚举值；云函数在管理员鉴权前处理只读的 `attendance.entry-context`，只返回活动入口所需字段。

**Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/attendance/test/cloud-function-entry.test.mjs`
Expected: PASS。

### Task 3: 重构小程序入口页

**Files:**
- Modify: `apps/miniprogram/pages/claim/index.ts`
- Modify: `apps/miniprogram/pages/claim/index.js`
- Modify: `apps/miniprogram/pages/claim/index.wxml`
- Modify: `apps/miniprogram/pages/claim/index.wxss`
- Test: `apps/miniprogram/test/activity-entry-page.test.mjs`

**Step 1: Write the failing test**

验证页面没有组织 ID 输入框，普通打开提供扫码按钮，活动打开调用入口上下文并按三种模式显示字段。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test apps/miniprogram/test/activity-entry-page.test.mjs`
Expected: FAIL，因为旧页面仍要求填写组织 ID。

**Step 3: Write minimal implementation**

入口页从 query/scene 解析活动定位信息，调用 `attendance.entry-context`，呈现活动卡片与对应表单，并统一调用可信的签到命令。

**Step 4: Run tests and build**

Run: `node --experimental-strip-types --test apps/miniprogram/test/*.test.mjs cloudfunctions/attendance/test/*.test.mjs`
Run: `npm --prefix cloudfunctions/attendance run build`
Expected: 全部 PASS，构建退出码 0。

### Task 4: 三种参与方式写入签到记录

**Files:**
- Create: `cloudfunctions/attendance/src/participant-entry.ts`
- Modify: `cloudfunctions/attendance/src/cloud-function-entry.ts`
- Test: `cloudfunctions/attendance/test/participant-entry.test.mjs`

**Step 1: Write the failing test**

分别验证名单成员完成绑定和签到、首次登记建立成员档案并签到、临时参与只建立本次记录；验证名单不匹配会失败。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/attendance/test/participant-entry.test.mjs`
Expected: FAIL，因为参与者签到服务尚不存在。

**Step 3: Write minimal implementation**

以活动数据库中的 `entryMode` 决定流程。服务端先把微信 `OPENID` 映射为稳定的平台用户编号；活动管理者和参与方式均从数据库取得。名单模式绑定已有档案，首次登记模式建立成员档案，临时模式不写成员档案；三者都写入可导出的 `attendanceRecords`。成员编号并发唯一性由 `memberProfiles` 上现有的 `organizationId + managerId + memberNo` 唯一索引保证。

**Step 4: Run tests and build**

Run: `node --experimental-strip-types --test cloudfunctions/attendance/test/*.test.mjs apps/miniprogram/test/*.test.mjs`
Run: `npm --prefix cloudfunctions/attendance run build`
Expected: 全部 PASS，构建退出码 0。
