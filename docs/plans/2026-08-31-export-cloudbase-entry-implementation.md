# Export CloudBase Entry Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Connect the manager-scoped export query to CloudBase collections and a trusted WeChat cloud-function entry.

**Architecture:** A read-only CloudBase source adapter pages through `memberProfiles`, `tasks`, and `taskSubmissions`. A context resolver maps the trusted WeChat OpenID to one active administrator grant, and the entry passes that context to the existing export command handler.

**Tech Stack:** TypeScript, CloudBase database API, Node test runner, existing in-memory CloudBase test database.

---

### Task 1: Add paged CloudBase export sources

**Files:**
- Create: `cloudfunctions/export/test/cloudbase-sources.test.mjs`
- Create: `cloudfunctions/export/src/cloudbase-sources.ts`

**Steps:**

1. Write a failing test that seeds manager A and manager B records and verifies paged, manager-scoped member, task, and submission reads.
2. Run `node --experimental-strip-types --test cloudfunctions/export/test/cloudbase-sources.test.mjs` and confirm the missing-module failure.
3. Implement the smallest read-only source adapter with 100-row pagination.
4. Run the test and confirm it passes.

### Task 2: Add the trusted cloud-function entry

**Files:**
- Create: `cloudfunctions/export/test/cloud-function-entry.test.mjs`
- Create: `cloudfunctions/export/src/cloudbase-context-resolver.ts`
- Create: `cloudfunctions/export/src/cloud-function-entry.ts`
- Modify: `cloudfunctions/export/src/index.ts`

**Steps:**

1. Write a failing test that uses a trusted OpenID, ignores a forged manager selection, and rejects missing OpenID.
2. Run the focused test and confirm the missing-module failure.
3. Implement administrator context resolution and assemble the existing query service, command handler, and CloudBase sources.
4. Run all export tests, the management preview tests, `pnpm test`, `pnpm typecheck`, an independent TypeScript compile, and `git diff --check`.
5. Commit with `feat: connect exports to cloud data`.
