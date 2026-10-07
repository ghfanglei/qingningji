# 成员资料修改与审核 Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 让成员提交资料修改或解除绑定申请，并让所属管理员在隔离的工作空间内审核、留存操作记录。

**Architecture:** 在现有 `createIdentityService` 内存服务中增加申请、审核日志和绑定解除状态，延续 `organizationId + managerId` 的隔离条件。先实现服务层与测试，不在本批次接入正式云函数、微信通知或 iBeacon。

**Tech Stack:** TypeScript、Node 内置 `node:test`、现有身份服务。

---

### Task 1: 成员更正申请与管理员范围

**Files:**
- Modify: `cloudfunctions/identity/test/identity.test.mjs`
- Modify: `cloudfunctions/identity/src/index.ts`

**Step 1: Write the failing test**

新增测试：成员可对自己已认领的名册记录提交资料修改申请；申请属于该成员的管理员工作空间；其他管理员读取待审核列表时为空。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/identity.test.mjs`

Expected: FAIL，因为尚无创建或列出更正申请的方法。

**Step 3: Write minimal implementation**

增加 `submitMemberChangeRequest` 和 `listMemberChangeRequests`。申请保存成员、组织、管理员、申请类型、原值、申请值、理由、状态及时间。创建申请前确认申请人是该成员的当前绑定用户。

**Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/identity.test.mjs`

Expected: PASS。

**Step 5: Commit**

```bash
git add cloudfunctions/identity/src/index.ts cloudfunctions/identity/test/identity.test.mjs
git commit -m "feat: add member change requests"
```

### Task 2: 审核、解绑与审计日志

**Files:**
- Modify: `cloudfunctions/identity/test/identity.test.mjs`
- Modify: `cloudfunctions/identity/src/index.ts`

**Step 1: Write the failing test**

新增测试：所属管理员可以通过资料修改申请并写入日志；非所属管理员不能审核；解绑申请通过后原账号不能再次代表该成员，正确账号可重新认领。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/identity.test.mjs`

Expected: FAIL，因为没有审核与解绑行为。

**Step 3: Write minimal implementation**

增加 `reviewMemberChangeRequest` 和 `listMemberChangeLogs`。只允许申请所属管理员审核。资料申请通过后更新可修改字段；解绑申请通过后删除当前绑定；每次审核生成不可变日志。禁止任何直接换绑 API。

**Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/identity.test.mjs`

Expected: PASS。

**Step 5: Commit**

```bash
git add cloudfunctions/identity/src/index.ts cloudfunctions/identity/test/identity.test.mjs
git commit -m "feat: review member corrections"
```

### Task 3: 整体验证

**Files:**
- Verify only: `cloudfunctions/identity/test/identity.test.mjs`

**Step 1: Run full service test suite**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/identity.test.mjs`

Expected: PASS，既有名册导入、认领、管理员隔离测试仍通过。

**Step 2: Inspect the staged diff**

Run: `git diff --check HEAD` and `git status --short`

Expected: 无空白错误；不包含用户的未跟踪 logo 与旧预览文件。
