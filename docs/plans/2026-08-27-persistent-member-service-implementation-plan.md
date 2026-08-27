# Persistent Member Service Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 让成员导入、查询、群组汇总与认领通过异步身份仓储执行。

**Architecture:** 新建 `createPersistentMemberService`，仅依赖 `IdentityRepository` 的成员方法。它不替换当前同步身份服务，避免一次性改动既有超级管理员绑定和群组有效期逻辑；审核申请与解绑将在仓储事务接口确定后迁移。

**Tech Stack:** TypeScript、Node 内置 `node:test`、现有内存身份仓储。

---

### Task 1: 导入、查询与群组汇总

**Files:**
- Create: `cloudfunctions/identity/src/persistent-member-service.ts`
- Create: `cloudfunctions/identity/test/persistent-member-service.test.mjs`

**Step 1: Write the failing test**

验证管理员导入名册后，可在自己的范围读取成员并从成员的群组列汇总人数；另一个管理员读不到这些数据。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-member-service.test.mjs`

Expected: FAIL，因为异步成员服务尚不存在。

**Step 3: Write minimal implementation**

实现 `importRoster`、`listMembers` 与 `listGroups`。导入校验姓名和成员编号，拒绝同一管理员范围内重复的姓名加编号，拆分并去重群组列。

**Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-member-service.test.mjs`

Expected: PASS。

### Task 2: 异步成员认领

**Files:**
- Modify: `cloudfunctions/identity/src/persistent-member-service.ts`
- Modify: `cloudfunctions/identity/test/persistent-member-service.test.mjs`

**Step 1: Write the failing test**

验证成员必须在自己的管理员范围内以姓名和成员编号认领；重复认领被拒绝。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-member-service.test.mjs`

Expected: FAIL，因为认领方法尚不存在。

**Step 3: Write minimal implementation**

实现 `claimMember`，先在当前范围查找成员，再调用仓储的原子认领方法。返回成员档案与用户编号。

**Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-member-service.test.mjs`

Expected: PASS。

### Task 3: 回归与提交

**Files:**
- Verify: `cloudfunctions/identity/test/persistent-member-service.test.mjs`
- Verify: `cloudfunctions/identity/test/repository.test.mjs`
- Verify: `cloudfunctions/identity/test/identity.test.mjs`

**Step 1: Run all relevant tests and diff check**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-member-service.test.mjs cloudfunctions/identity/test/repository.test.mjs cloudfunctions/identity/test/identity.test.mjs`, then `git diff --check`.

Expected: PASS，且不连接真实 CloudBase。
