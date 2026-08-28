# Member Attendance Requests Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Extend the served member check-in preview with attendance statistics, records, and clearly bounded leave and makeup request flows.

**Architecture:** Keep the page self-contained for local preview. A compact summary and history live below the check-in card; two actions open small local-only forms. The leave form accepts a proof image selection, while makeup states the iBeacon condition and never simulates a successful verification.

**Tech Stack:** Static HTML, CSS, vanilla JavaScript, Node built-in test runner.

---

### Task 1: Member attendance history

**Files:**
- Modify: `apps/web-admin/checkin-preview.html`
- Test: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1:** Add a failing test for attendance statistics and records.

**Step 2:** Run `node --test apps/web-admin/test/preview-shell.test.mjs` and confirm failure.

**Step 3:** Add a small history section showing cumulative statistics and recent entries.

**Step 4:** Re-run the test.

### Task 2: Leave and makeup requests

**Files:**
- Modify: `apps/web-admin/checkin-preview.html`
- Test: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1:** Add a failing test for proof upload, manager review, and iBeacon-required makeup.

**Step 2:** Run the test and confirm failure.

**Step 3:** Add local preview forms and submission notices without calling Bluetooth or storing real files.

**Step 4:** Run all tests, compile inline scripts, run `git diff --check`, and commit.
