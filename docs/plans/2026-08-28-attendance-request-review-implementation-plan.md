# Attendance Request Review Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let an administrator review local demo leave requests from the workbench without adding a new navigation item.

**Architecture:** Keep a small local request array beside the existing preview data. Render a workbench review card with its pending count; clicking it opens a focused dialog showing the request reason, proof placeholder, and approve/reject controls. Decisions only update local demo state.

**Tech Stack:** Static HTML, CSS, vanilla JavaScript, Node test runner.

---

### Task 1: Add an executable preview contract

**Files:**
- Modify: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1: Write the failing test**

Add one test requiring a workbench review entry, a leave-request label, proof preview copy, and explicit approve/reject controls.

**Step 2: Run the test to verify it fails**

Run: `node --test apps/web-admin/test/preview-shell.test.mjs`

Expected: the new test fails because the workbench does not yet render the attendance review interface.

### Task 2: Render and operate the local review dialog

**Files:**
- Modify: `apps/web-admin/preview-v2.html`

**Step 1: Add minimal local request data and count it**

Use a single pending leave request with member name, activity, reason, proof placeholder, and requested time.

**Step 2: Put the entry in the existing workbench**

Replace the fixed “0 项审核” card with a button showing the pending count. Do not add a navigation item.

**Step 3: Add one modal dialog**

Render request details, a non-network proof screenshot placeholder, and buttons labelled “通过” and “驳回”. A decision updates only in-memory preview state and refreshes the workbench.

**Step 4: Run the full test file**

Run: `node --test apps/web-admin/test/preview-shell.test.mjs`

Expected: all tests pass.

### Task 3: Verify and commit

**Files:**
- Modify: `apps/web-admin/preview-v2.html`
- Modify: `apps/web-admin/test/preview-shell.test.mjs`
- Create: `docs/plans/2026-08-28-attendance-request-review-implementation-plan.md`

**Step 1: Verify page JavaScript and local serving**

Compile every inline script with Node, request the page from `127.0.0.1:4173`, and run `git diff --check`.

**Step 2: Commit the verified batch**

Run `git add` only on the three listed files, then commit with message `feat: add attendance request review preview`.
