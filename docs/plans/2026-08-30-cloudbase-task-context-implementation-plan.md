# CloudBase Task Context Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Resolve a trusted task actor from WeChat `openId`, active grants, and the selected administrator workspace.

**Architecture:** Extend the task router so context resolution may query CloudBase asynchronously and receive an optional organization and manager selection. Add a resolver that reads `users`, `roleGrants`, and `memberProfiles`, filters expired grants, prefers an active administrator role, and requires a workspace selection when one account owns multiple member profiles.

**Tech Stack:** TypeScript, WeChat Cloud Development database API, shared authorization grants, Node.js built-in test runner.

---

### Task 1: Support asynchronous context resolution

**Files:**
- Modify: `cloudfunctions/task/test/cloud-command-router.test.mjs`
- Modify: `cloudfunctions/task/src/cloud-command-router.ts`

**Step 1:** Add a failing test whose resolver returns a promise and records the requested organization and manager workspace.

**Step 2:** Preserve synchronous behavior for existing tests while awaiting asynchronous resolvers when necessary.

**Step 3:** Run the focused router test and confirm all cases pass.

### Task 2: Resolve CloudBase users, grants, and member profiles

**Files:**
- Create: `cloudfunctions/task/test/cloudbase-context-resolver.test.mjs`
- Create: `cloudfunctions/task/src/cloudbase-context-resolver.ts`
- Create: `cloudfunctions/task/test/support/memory-cloud-database.mjs`
- Modify: `cloudfunctions/task/test/cloudbase-repository.test.mjs`

**Step 1:** Test active manager resolution, member resolution, expired-grant rejection, and explicit selection between duplicate member profiles.

**Step 2:** Run the resolver test and confirm it fails because the module does not exist.

**Step 3:** Query CloudBase with pagination, normalize grant dates, and return only verified context fields.

**Step 4:** Run the resolver and repository tests.

### Task 3: Align identity indexes and verify

**Files:**
- Modify: `infrastructure/cloudbase/indexes.json`
- Modify: `infrastructure/scripts/verify-task-storage.test.mjs`

**Step 1:** Change member number uniqueness to `organizationId + managerId + memberNo` and add the claimed-member lookup index.

**Step 2:** Run all task, infrastructure, and web regression tests.

**Step 3:** Run `git diff --cached --check` and commit with `feat: resolve CloudBase task identities`.
