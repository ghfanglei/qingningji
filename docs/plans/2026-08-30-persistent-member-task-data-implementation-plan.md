# Persistent Member Task Data Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the task module's process-local maps with an asynchronous repository contract that can later use WeChat Cloud Development storage without changing member or administrator business rules.

**Architecture:** Keep the current synchronous service for preview compatibility. Add a separate task repository that owns task snapshots, submission versions, scoped review updates, and defensive copies. Build an asynchronous persistent service on that repository so both the web member center and the mini program can later call the same commands.

**Tech Stack:** TypeScript, Node.js built-in test runner, WeChat Cloud Development-compatible asynchronous interfaces.

---

### Task 1: Define the task repository contract

**Files:**
- Create: `cloudfunctions/task/test/repository.test.mjs`
- Create: `cloudfunctions/task/src/repository.ts`

**Step 1: Write the failing repository tests**

Test administrator workspace isolation, participant task lookup, atomic per-member submission versions, defensive copies, and scoped review updates.

**Step 2: Run the tests and verify the missing-module failure**

Run: `node --experimental-strip-types --test cloudfunctions/task/test/repository.test.mjs`

Expected: FAIL because `repository.ts` does not exist.

**Step 3: Implement the in-memory repository**

Define `TaskRepository`, stored record types, and `createInMemoryTaskRepository()`. The repository assigns each submission's next version and rejects review updates outside the task owner's workspace.

**Step 4: Run the repository tests**

Run: `node --experimental-strip-types --test cloudfunctions/task/test/repository.test.mjs`

Expected: PASS.

### Task 2: Add the persistent task service

**Files:**
- Create: `cloudfunctions/task/test/persistent-task-service.test.mjs`
- Create: `cloudfunctions/task/src/persistent-task-service.ts`

**Step 1: Write the failing service tests**

Test member eligibility, not-submitted task visibility, resubmission versions, late rules, administrator scope, review feedback, and returned work.

**Step 2: Run the tests and verify the missing-module failure**

Run: `node --experimental-strip-types --test cloudfunctions/task/test/persistent-task-service.test.mjs`

Expected: FAIL because `persistent-task-service.ts` does not exist.

**Step 3: Implement the asynchronous service**

Create `publish`, `submit`, `listForMember`, `listForManager`, `reviewForManager`, and `returnForReworkForManager`. Use the repository for all state and derive submission timing from the injected clock.

**Step 4: Run the focused tests**

Run: `node --experimental-strip-types --test cloudfunctions/task/test/repository.test.mjs cloudfunctions/task/test/persistent-task-service.test.mjs`

Expected: PASS.

### Task 3: Verify compatibility and commit

**Files:**
- Verify: `cloudfunctions/task/test/*.test.mjs`
- Verify: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1:** Run all task cloud-function tests with TypeScript stripping enabled.

**Step 2:** Run the web preview regression suite.

**Step 3:** Run `git diff --check`, stage only this batch, and commit with `feat: add persistent task data service`.
