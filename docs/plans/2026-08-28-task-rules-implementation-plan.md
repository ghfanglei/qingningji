# Task Rules Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let administrators define task content, availability, deadline, and time-based scores for activity-linked or independent tasks.

**Architecture:** Tasks retain a small local-demo record. Linked tasks inherit their recipients and completion boundary from the selected activity, then define scores for activity-end completion, grace-period completion, and non-completion. Independent tasks select a group and set their own time window.

**Tech Stack:** Static HTML, CSS, browser JavaScript, Node test runner.

---

### Task 1: Define the task-rule contract

**Files:**
- Modify: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1:** Add assertions for task content, start time, deadline, activity-relative deadline hint, and the three score fields.

**Step 2:** Run `node --test apps/web-admin/test/preview-shell.test.mjs` and confirm the new assertions fail.

### Task 2: Add the task-rule form and persistence

**Files:**
- Modify: `apps/web-admin/preview-v2.html`

**Step 1:** Add the form controls for content, start time, deadline, regular-completion score, grace period and grace score, plus not-completed score.

**Step 2:** Save those values into the local task record and show a concise rule summary in the task list.

**Step 3:** Run the test suite again and verify it passes.

### Task 3: Verify the interaction and commit

**Files:**
- Modify: `apps/web-admin/preview-v2.html`
- Modify: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1:** In the local preview, verify activity-linked tasks hide recipient selection but keep their independent deadline and grading settings.

**Step 2:** Run `git diff --check` and the complete test suite.

**Step 3:** Commit only the implementation, test, and plan files.
