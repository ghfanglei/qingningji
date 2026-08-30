# Admin Task CRUD Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add manager-scoped task definition CRUD commands and a Web administrator task gateway so task data can move from local preview arrays to CloudBase.

**Architecture:** Extend the existing task repository and persistent service instead of creating a second task store. Route all administrator commands through the authenticated manager context, then expose a small Web gateway that maps UI actions to task commands.

**Tech Stack:** TypeScript, Node test runner, CloudBase database adapter, existing `apiCommand` Web service.

---

### Task 1: Repository manager task operations

**Files:**
- Modify: `cloudfunctions/task/src/repository.ts`
- Modify: `cloudfunctions/task/src/cloudbase-repository.ts`
- Test: `cloudfunctions/task/test/repository.test.mjs`
- Test: `cloudfunctions/task/test/cloudbase-repository.test.mjs`

**Step 1: Write the failing tests**

Add tests proving that managers list only their own tasks, update only tasks in their scope, and delete only tasks in their scope.

**Step 2: Run tests to verify they fail**

Run: `node --experimental-strip-types --test cloudfunctions/task/test/repository.test.mjs cloudfunctions/task/test/cloudbase-repository.test.mjs`

Expected: FAIL because manager list, update, and delete repository methods do not exist.

**Step 3: Write minimal implementation**

Add `listTasksForManager`, `updateTask`, and `deleteTask` to both repository implementations. Require organization and manager scope for updates and deletes.

**Step 4: Run tests to verify they pass**

Run the same focused test command. Expected: PASS.

### Task 2: Persistent service and manager commands

**Files:**
- Modify: `cloudfunctions/task/src/persistent-task-service.ts`
- Modify: `cloudfunctions/task/src/persistent-manager-command-handler.ts`
- Test: `cloudfunctions/task/test/persistent-task-service.test.mjs`
- Test: `cloudfunctions/task/test/persistent-command-chain.test.mjs`

**Step 1: Write the failing tests**

Add tests for `task.list`, `task.create`, `task.update`, and `task.delete`. Include an attempted cross-manager update.

**Step 2: Run tests to verify they fail**

Run: `node --experimental-strip-types --test cloudfunctions/task/test/persistent-task-service.test.mjs cloudfunctions/task/test/persistent-command-chain.test.mjs`

Expected: FAIL because the service and commands are missing.

**Step 3: Write minimal implementation**

Create tasks with scope from the trusted manager context. Validate required fields and route the four commands to manager-scoped service methods.

**Step 4: Run tests to verify they pass**

Run the same focused test command. Expected: PASS.

### Task 3: Web administrator task gateway

**Files:**
- Create: `apps/web-admin/src/services/task-workspace.ts`
- Create: `apps/web-admin/src/test/task-workspace.test.mjs`

**Step 1: Write the failing test**

Define the expected gateway calls for list, create, update, delete, submissions, review, and return.

**Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test apps/web-admin/src/test/task-workspace.test.mjs`

Expected: FAIL because the gateway module does not exist.

**Step 3: Write minimal implementation**

Implement the gateway using `apiCommand`, without storing organization or manager identifiers supplied by UI form fields.

**Step 4: Run test to verify it passes**

Run the same focused test command. Expected: PASS.

### Task 4: Verification

**Files:**
- Modify only if verification exposes a defect.

**Step 1: Run task module tests**

Run: `node --experimental-strip-types --test cloudfunctions/task/test/*.test.mjs`

**Step 2: Run Web service tests**

Run: `node --experimental-strip-types --test apps/web-admin/src/test/*.test.mjs`

**Step 3: Run project checks**

Run: `pnpm test` and `pnpm typecheck`.

**Step 4: Commit**

Commit only the plan, tests, and implementation files from this batch. Preserve unrelated user files.
