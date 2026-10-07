# Task Development Preflight Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a local preflight that proves the task cloud function, CloudBase configuration, collections, indexes, and client-write policy are ready for a future dev deployment.

**Architecture:** Keep deployment configuration declarative in `cloudbaserc.json`. A read-only Node.js preflight checks the repository files and returns a concise report. It never calls CloudBase or changes cloud data.

**Tech Stack:** CloudBase CLI configuration, Node.js, JSON manifests, Node.js built-in test runner.

---

### Task 1: Prove the deployment contract

**Files:**
- Create: `infrastructure/scripts/verify-task-deployment.test.mjs`

**Step 1:** Import the wished-for preflight API.

**Step 2:** Assert the dev environment, task function runtime, handler, required collections, required indexes, private client-write policy, and packaged entry.

**Step 3:** Run the focused test and confirm it fails because the preflight module does not exist.

### Task 2: Add configuration and preflight

**Files:**
- Create: `cloudbaserc.json`
- Create: `infrastructure/scripts/verify-task-deployment.mjs`
- Modify: `package.json`

**Step 1:** Declare the existing dev environment and the new `task` event function without deploying it.

**Step 2:** Validate the function package, storage manifests, required indexes, and denied client writes.

**Step 3:** Add a root command for the preflight.

**Step 4:** Run the focused test and command; confirm both pass.

### Task 3: Verify and commit

**Step 1:** Rebuild the task cloud function.

**Step 2:** Run the task, mini-program, management preview, and infrastructure regression tests.

**Step 3:** Run `git diff --cached --check` and commit the verified batch.
