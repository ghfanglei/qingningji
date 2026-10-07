# Identity Command Handler Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 为成员审核网关提供安全的身份命令入口，由云端登录身份确定管理员范围，而非信任前端传入的管理员编号。

**Architecture:** 在身份领域服务之上增加纯命令处理器。处理器使用共享授权规则验证 `member.manage`，将 `managerId` 和审核人固定为当前登录管理员的 `userId`，再调用既有成员、群组、申请和日志服务方法。

**Tech Stack:** TypeScript、Node 内置 `node:test`、现有身份服务与共享授权模块。

---

### Task 1: 管理员范围的读取命令

**Files:**
- Create: `cloudfunctions/identity/src/command-handler.ts`
- Create: `cloudfunctions/identity/test/command-handler.test.mjs`

**Step 1: Write the failing test**

构造管理员 A 与管理员 B 的导入成员。验证管理员 A 调用 `identity.members`、`identity.groups`、`identity.member-change-requests` 与 `identity.member-change-logs` 时，只能获得 A 的数据，即使请求体伪造了 `managerId: 'manager-b'`。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/command-handler.test.mjs`

Expected: FAIL，因为命令处理器尚不存在。

**Step 3: Write minimal implementation**

创建 `createIdentityCommandHandler`，验证当前用户的 `member.manage` 授权，将 `managerId` 固定为 actor 的 `userId`，实现四个读取命令。

**Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/command-handler.test.mjs`

Expected: PASS。

### Task 2: 安全的审核命令

**Files:**
- Modify: `cloudfunctions/identity/test/command-handler.test.mjs`
- Modify: `cloudfunctions/identity/src/command-handler.ts`

**Step 1: Write the failing test**

验证管理员 A 可通过自己的申请；请求体中的伪造 `reviewerId` 被忽略；普通成员缺少 `member.manage` 时被拒绝。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/command-handler.test.mjs`

Expected: FAIL，因为审核命令尚不存在。

**Step 3: Write minimal implementation**

实现 `identity.review-member-change-request`，只接受申请编号和决定，并从 actor 注入审核人及管理员范围。

**Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/command-handler.test.mjs`

Expected: PASS。

### Task 3: 回归与提交

**Files:**
- Verify: `cloudfunctions/identity/test/*.test.mjs`
- Verify: `cloudfunctions/_shared/test/authorize.test.mjs`

**Step 1: Run relevant tests and diff check**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/identity.test.mjs cloudfunctions/identity/test/command-handler.test.mjs cloudfunctions/_shared/test/authorize.test.mjs` then `git diff --check`.

Expected: PASS，且不包含未跟踪的 logo 与旧预览文件。
