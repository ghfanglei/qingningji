# Persistent Task Command Chain Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Route authenticated member and administrator task commands through the asynchronous persistent task service.

**Architecture:** Keep trusted `openId` context resolution in the existing router. Add asynchronous member and administrator handlers that derive member, organization, manager, and reviewer identities from that trusted context. Client-supplied identity fields never override the resolved context.

**Tech Stack:** TypeScript, Node.js built-in test runner, existing authorization grants, persistent task repository.

---

### Task 1: Prove the authenticated member-to-review flow

**Files:**
- Create: `cloudfunctions/task/test/persistent-command-chain.test.mjs`

**Step 1:** Write a test that publishes a task fixture, resolves a member from `openId`, lists the unsubmitted task, submits it, lets its owning administrator review it, and returns the result to the same member.

**Step 2:** Assert that client-supplied member, manager, and reviewer identifiers are ignored.

**Step 3:** Run `node --experimental-strip-types --test cloudfunctions/task/test/persistent-command-chain.test.mjs` and confirm it fails because the persistent handlers do not exist.

### Task 2: Add asynchronous persistent handlers

**Files:**
- Create: `cloudfunctions/task/src/persistent-member-command-handler.ts`
- Create: `cloudfunctions/task/src/persistent-manager-command-handler.ts`

**Step 1:** Implement `task.mine` and `task.submit` for authenticated members.

**Step 2:** Implement `task.submissions`, `task.review`, and `task.return` for authorized administrators.

**Step 3:** Await the persistent service and derive all scope fields from trusted context.

**Step 4:** Run the focused command-chain test and confirm it passes.

### Task 3: Verify and commit

**Files:**
- Verify: `cloudfunctions/task/test/*.test.mjs`
- Verify: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1:** Run all task tests with TypeScript stripping enabled.

**Step 2:** Run the web preview regression suite and `git diff --cached --check`.

**Step 3:** Commit this batch with `feat: connect persistent task command chain`.
