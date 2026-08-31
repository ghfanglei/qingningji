# Manager Export Query Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a permission-checked export query that returns manager-scoped member, task, and submission rows for CSV generation.

**Architecture:** A command handler derives the organization and manager scope from the authenticated context. A small export query service reads through injected sources and returns stable column definitions plus rows; it does not create cloud files.

**Tech Stack:** TypeScript, Node test runner, existing authorization and repository contracts.

---

### Task 1: Define manager-scoped export behavior

**Files:**
- Create: `cloudfunctions/export/test/manager-query.test.mjs`
- Create: `cloudfunctions/export/src/manager-query.ts`
- Create: `cloudfunctions/export/src/command-handler.ts`
- Modify: `cloudfunctions/export/src/index.ts`

**Step 1: Write the failing tests**

Add tests that request member, task, and submission exports, assert stable columns and rows, verify the authenticated administrator scope is passed to every source, and reject unsupported kinds.

**Step 2: Run the tests and verify RED**

Run: `node --experimental-strip-types --test cloudfunctions/export/test/manager-query.test.mjs`

Expected: FAIL because the manager query and command handler modules do not exist.

**Step 3: Implement the minimal query service and command handler**

Add `createManagerExportQueryService` with `members`, `tasks`, and `submissions` branches. Add `createExportCommandHandler` that requires `export.manage`, derives scope from the authenticated context, and accepts only `export.query`.

**Step 4: Run the focused tests and verify GREEN**

Run: `node --experimental-strip-types --test cloudfunctions/export/test/manager-query.test.mjs cloudfunctions/export/test/export.test.mjs`

Expected: all export tests PASS.

### Task 2: Expose the web-admin gateway

**Files:**
- Create: `apps/web-admin/src/services/export-workspace.ts`
- Create: `apps/web-admin/src/test/export-workspace.test.mjs`

**Step 1: Write the failing gateway test**

Assert that the gateway calls `export.query` with the selected kind and does not send a browser-controlled manager scope.

**Step 2: Run the test and verify RED**

Run: `node --experimental-strip-types --test apps/web-admin/src/test/export-workspace.test.mjs`

Expected: FAIL because the gateway module does not exist.

**Step 3: Add the minimal gateway**

Expose `query(kind)` and send only `{ kind }` to the API command function.

**Step 4: Verify and commit**

Run focused tests, `pnpm test`, `pnpm typecheck`, and `git diff --check`. Commit the implementation and plan with `feat: add manager-scoped export queries`.
