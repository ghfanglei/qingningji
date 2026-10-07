# Persistent Identity Command Handler Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 让管理端通过受权限保护的异步命令入口读取并审核持久成员数据。

**Architecture:** 新建异步命令处理器，仅依赖 `createPersistentMemberService`。它从认证上下文取得当前账号与授权，在服务端生成 `organizationId + managerId` 范围，忽略请求中伪造的 `managerId` 和 `reviewerId`。旧同步命令处理器保留用于既有测试，避免未部署前的破坏性替换。

**Tech Stack:** TypeScript、Node 内置 `node:test`、现有授权模块、内存身份仓储。

---

### Task 1: 受范围保护的异步读取

**Files:**
- Create: `cloudfunctions/identity/src/persistent-command-handler.ts`
- Create: `cloudfunctions/identity/test/persistent-command-handler.test.mjs`

**Step 1: Write the failing test**

验证拥有 `member.manage` 的管理员只能读取自己名册、群组与待审核；请求中的其他管理员编号不会改变结果。

**Step 2: Run the test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-command-handler.test.mjs`

Expected: FAIL，因为异步命令处理器不存在。

**Step 3: Write minimal implementation**

实现 `identity.members`、`identity.groups`、`identity.member-change-requests` 与 `identity.member-change-logs`；所有命令均先校验 `member.manage`。

**Step 4: Run the test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-command-handler.test.mjs`

Expected: PASS。

### Task 2: 安全审核命令

**Files:**
- Modify: `cloudfunctions/identity/src/persistent-command-handler.ts`
- Modify: `cloudfunctions/identity/test/persistent-command-handler.test.mjs`

**Step 1: Write the failing test**

验证审核命令使用认证账号作为审核人；没有管理权限的成员被拒绝。

**Step 2: Run the test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-command-handler.test.mjs`

Expected: FAIL，因为审核命令尚未实现。

**Step 3: Write minimal implementation**

实现 `identity.review-member-change-request`，验证申请编号和审核结论，忽略请求体中的审核人字段。

**Step 4: Run the test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-command-handler.test.mjs`

Expected: PASS。

### Task 3: 回归与提交

**Files:**
- Verify: `cloudfunctions/identity/test/persistent-command-handler.test.mjs`
- Verify: `cloudfunctions/identity/test/persistent-member-service.test.mjs`
- Verify: `cloudfunctions/identity/test/command-handler.test.mjs`

**Step 1: Run all relevant tests and diff check**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-command-handler.test.mjs cloudfunctions/identity/test/persistent-member-service.test.mjs cloudfunctions/identity/test/command-handler.test.mjs`, then `git diff --check`.

Expected: PASS，不连接真实 CloudBase。
