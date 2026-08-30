# Task Cloud Function Entry Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Compose the CloudBase repository, trusted identity resolver, task service, and command handlers into one testable task cloud-function runtime entry factory.

**Architecture:** Build a factory around the WeChat server SDK so tests can inject a CloudBase-compatible database and trusted `getWXContext()`. The entry ignores any client `openId`, accepts both the existing flat mini-program command payload and the newer nested `input` form, and passes verified workspace selection to the task router.

**Tech Stack:** TypeScript, WeChat Cloud Development server SDK contract, Node.js built-in test runner.

---

### Task 1: Prove the cloud-function request path

**Files:**
- Create: `cloudfunctions/task/test/cloud-function-entry.test.mjs`

**Step 1:** Seed two trusted WeChat users, grants, a claimed member profile, and one CloudBase task.

**Step 2:** Call the entry with a forged client `openId` and confirm `getWXContext()` controls the actor.

**Step 3:** Submit with the mini program's existing flat payload, review as the owning administrator, and read the result as the member.

**Step 4:** Run the focused test and confirm it fails because the entry module does not exist.

### Task 2: Compose the task runtime

**Files:**
- Create: `cloudfunctions/task/src/cloud-function-entry.ts`
- Modify: `cloudfunctions/task/src/index.ts`
- Modify: `cloudfunctions/task/src/cloud-command-router.ts`

**Step 1:** Initialize the SDK with `DYNAMIC_CURRENT_ENV` and create one database-backed task runtime.

**Step 2:** Read `OPENID` only from `getWXContext()` and reject requests without it.

**Step 3:** Normalize flat and nested command inputs, then route through the trusted CloudBase context resolver.

**Step 4:** Export the entry factory from the task module's public surface.

**Step 5:** Run the focused entry test and confirm it passes.

### Task 3: Verify and commit

**Files:**
- Verify: `cloudfunctions/task/test/*.test.mjs`
- Verify: `apps/miniprogram/test/*.test.mjs`
- Verify: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1:** Run all task, mini-program, infrastructure, and web regression tests.

**Step 2:** Run `git diff --cached --check`.

**Step 3:** Commit with `feat: add task cloud function entry`.
