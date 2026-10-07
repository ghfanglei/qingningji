# Identity Repository Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 建立可替换的异步身份仓储契约，使成员与审核数据能从内存测试实现迁移到 CloudBase 事务实现。

**Architecture:** 首批只创建 `IdentityRepository` 和内存实现，不改现有身份服务的同步 API。仓储将以 `organizationId + managerId` 为范围，提供成员、申请、日志读取和原子认领能力；后续服务迁移时统一改为 `await`。

**Tech Stack:** TypeScript、Node 内置 `node:test`。

---

### Task 1: 仓储范围与原子认领

**Files:**
- Create: `cloudfunctions/identity/src/repository.ts`
- Create: `cloudfunctions/identity/test/repository.test.mjs`

**Step 1: Write the failing test**

创建管理员 A、B 的成员，验证按范围读取互相隔离；同一成员第一次认领返回成功，第二次认领返回失败且不覆盖原账号。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/repository.test.mjs`

Expected: FAIL，因为仓储模块尚不存在。

**Step 3: Write minimal implementation**

定义成员与工作空间类型，创建 `createInMemoryIdentityRepository`。`claimMember` 仅当成员尚未绑定 `userId` 时成功，返回独立副本。

**Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/repository.test.mjs`

Expected: PASS。

### Task 2: 审核申请与日志持久化契约

**Files:**
- Modify: `cloudfunctions/identity/src/repository.ts`
- Modify: `cloudfunctions/identity/test/repository.test.mjs`

**Step 1: Write the failing test**

验证申请和日志按管理员范围读取，返回值不会暴露内部可变数组。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/repository.test.mjs`

Expected: FAIL，因为申请与日志方法尚不存在。

**Step 3: Write minimal implementation**

增加保存和列出申请、日志的方法，并深拷贝嵌套变更值。

**Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/repository.test.mjs`

Expected: PASS。

### Task 3: 回归与提交

**Files:**
- Verify: `cloudfunctions/identity/test/repository.test.mjs`
- Verify: `cloudfunctions/identity/test/identity.test.mjs`

**Step 1: Run repository and existing identity tests**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/repository.test.mjs cloudfunctions/identity/test/identity.test.mjs`, then `git diff --check`.

Expected: PASS，且不连接 CloudBase 或写入真实数据。
