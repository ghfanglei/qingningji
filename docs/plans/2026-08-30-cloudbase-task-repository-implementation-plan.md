# CloudBase Task Repository Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Persist task assignments, submission versions, and administrator reviews in WeChat Cloud Development collections.

**Architecture:** Implement the existing `TaskRepository` contract with an injected CloudBase database client. Store task records in `tasks`, assignment snapshots and version counters in `taskParticipants`, and immutable submission versions in `taskSubmissions`. Use database transactions when replacing participant snapshots, creating a submission version, or updating a review.

**Tech Stack:** TypeScript, WeChat Cloud Development database API, Node.js built-in test runner.

---

### Task 1: Specify CloudBase repository behavior

**Files:**
- Create: `cloudfunctions/task/test/cloudbase-repository.test.mjs`

**Step 1:** Create an in-memory CloudBase-compatible database fixture.

**Step 2:** Test participant snapshot replacement, cross-instance persistence, atomic submission versions, paged manager queries, and scoped review updates.

**Step 3:** Run `node --experimental-strip-types --test cloudfunctions/task/test/cloudbase-repository.test.mjs`.

Expected: FAIL because `cloudbase-repository.ts` does not exist.

### Task 2: Implement the CloudBase adapter

**Files:**
- Create: `cloudfunctions/task/src/cloudbase-repository.ts`

**Step 1:** Map CloudBase task documents to `StoredTask` without exposing database-only fields.

**Step 2:** Save task and participant snapshots in one transaction. Preserve counters for unchanged participants and remove stale assignments.

**Step 3:** Create each submission version in one transaction by incrementing the participant counter before writing `taskSubmissions`.

**Step 4:** Page collection queries and enforce organization and manager scope during review updates.

**Step 5:** Run the focused repository test and confirm it passes.

### Task 3: Document storage indexes and verify

**Files:**
- Modify: `infrastructure/cloudbase/collections.md`
- Modify: `infrastructure/cloudbase/indexes.json`

**Step 1:** Document the participant version counter and private submission records.

**Step 2:** Add member, manager, and version indexes for `taskSubmissions`.

**Step 3:** Run all task tests, infrastructure storage checks, the web regression suite, and `git diff --cached --check`.

**Step 4:** Commit with `feat: add CloudBase task repository`.
