# Persistent Member Review Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 让成员资料修改申请、管理员审核、账号解绑和审计日志通过异步身份仓储执行。

**Architecture:** 在 `IdentityRepository` 增加一个原子审核方法：它在同一仓储操作中检查申请仍为待审核、更新成员资料或清空绑定、保存审核状态并新增审计日志。异步成员服务负责成员本人身份校验、输入校验和管理员范围校验；不替换现有同步身份服务。

**Tech Stack:** TypeScript、Node 内置 `node:test`、现有内存身份仓储。

---

### Task 1: 异步修改申请与查询

**Files:**
- Modify: `cloudfunctions/identity/src/persistent-member-service.ts`
- Modify: `cloudfunctions/identity/test/persistent-member-service.test.mjs`

**Step 1: Write a failing test**

验证只有已认领的成员可在自己的管理员范围提交资料修改或解绑申请；管理员可只读取本范围的申请。

**Step 2: Run the test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-member-service.test.mjs`

Expected: FAIL，因为异步成员服务尚未提供申请接口。

**Step 3: Write minimal implementation**

实现申请、列表和输入校验；申请记录原值、申请值、理由与时间。

**Step 4: Run the test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-member-service.test.mjs`

Expected: PASS。

### Task 2: 原子审核、解绑与日志

**Files:**
- Modify: `cloudfunctions/identity/src/repository.ts`
- Modify: `cloudfunctions/identity/src/persistent-member-service.ts`
- Modify: `cloudfunctions/identity/test/persistent-member-service.test.mjs`

**Step 1: Write a failing test**

验证管理员审核通过资料修改会更新成员并写日志；通过解绑只清除原账号，正确账号需要重新认领；重复审核被拒绝。

**Step 2: Run the test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-member-service.test.mjs`

Expected: FAIL，因为异步审核接口尚不存在。

**Step 3: Write minimal implementation**

在仓储实现原子审核方法，返回“未找到、已审核或已完成”结果；服务将其转换为明确错误或审核结果。

**Step 4: Run the test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-member-service.test.mjs`

Expected: PASS。

### Task 3: 回归与提交

**Files:**
- Verify: `cloudfunctions/identity/test/persistent-member-service.test.mjs`
- Verify: `cloudfunctions/identity/test/repository.test.mjs`
- Verify: `cloudfunctions/identity/test/identity.test.mjs`

**Step 1: Run all relevant tests and diff check**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-member-service.test.mjs cloudfunctions/identity/test/repository.test.mjs cloudfunctions/identity/test/identity.test.mjs`, then `git diff --check`.

Expected: PASS，不连接真实 CloudBase。
