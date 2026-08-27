# Member Import Command and Gateway Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 完成管理员从 Web 管理端提交成员名册到异步身份服务的受权限保护闭环。

**Architecture:** 异步命令入口增加 `identity.import-roster`，仅接受姓名、成员编号与群组数组，管理员范围从认证上下文生成。Web 服务层增加 `importRoster`，它只发送组织编号和行数据；即使调用方传入管理员编号，服务端也不会采用。

**Tech Stack:** TypeScript、Node 内置 `node:test`、现有异步身份服务与管理端网关。

---

### Task 1: 安全的名册导入命令

**Files:**
- Modify: `cloudfunctions/identity/src/persistent-command-handler.ts`
- Modify: `cloudfunctions/identity/test/persistent-command-handler.test.mjs`

**Step 1: Write a failing test**

验证管理员能通过 `identity.import-roster` 导入姓名、成员编号和群组；伪造的管理员编号不影响归属；异常行被拒绝。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-command-handler.test.mjs`

Expected: FAIL，因为导入命令未实现。

**Step 3: Write minimal implementation**

校验 `rows` 为行数组，过滤为允许字段后调用异步成员服务。

**Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-command-handler.test.mjs`

Expected: PASS。

### Task 2: 管理端导入网关

**Files:**
- Modify: `apps/web-admin/src/services/member-workspace.ts`
- Modify: `apps/web-admin/src/test/member-workspace.test.mjs`

**Step 1: Write a failing test**

验证网关将结构化名册行发往 `identity.import-roster` 并返回新增成员。

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test apps/web-admin/src/test/member-workspace.test.mjs`

Expected: FAIL，因为网关没有导入方法。

**Step 3: Write minimal implementation**

实现 `importRoster`；保持现有 `load` 行为不变。

**Step 4: Run test to verify it passes**

Run: `node --experimental-strip-types --test apps/web-admin/src/test/member-workspace.test.mjs`

Expected: PASS。

### Task 3: 回归与提交

**Files:**
- Verify: `cloudfunctions/identity/test/persistent-command-handler.test.mjs`
- Verify: `apps/web-admin/src/test/member-workspace.test.mjs`
- Verify: `apps/web-admin/src/test/member-review.test.mjs`

**Step 1: Run all relevant tests and diff check**

Run: `node --experimental-strip-types --test cloudfunctions/identity/test/persistent-command-handler.test.mjs apps/web-admin/src/test/member-workspace.test.mjs apps/web-admin/src/test/member-review.test.mjs`, then `git diff --check`.

Expected: PASS，不连接真实 CloudBase。
