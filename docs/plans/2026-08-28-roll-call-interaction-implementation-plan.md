# Roll Call Interaction Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Provide a lightweight administrator interaction flow to record an on-the-spot answer score for a member in an activity.

**Architecture:** Add a local interaction record list and a modal opened from each activity row. The modal lists members in the activity group, uses small score buttons, and saves the selected member and score to in-memory preview data only.

**Tech Stack:** Static HTML, CSS, vanilla JavaScript, Node test runner.

---

### Task 1: Add a failing interaction contract

**Files:**
- Modify: `apps/web-admin/test/preview-shell.test.mjs`

Add a test requiring an activity “点名互动” entry, an interaction record list, score choices `+2`, `+1`, `0`, `−1`, and a save action. Run the test to verify it fails.

### Task 2: Implement the local interaction modal

**Files:**
- Modify: `apps/web-admin/preview-v2.html`

Add the action beside the attendance board. In the modal, list the matching group’s members and their latest scores; selection plus one score button enables saving. Keep entries local to the preview and do not add a new module or affect attendance.

### Task 3: Verify and commit

**Files:**
- Modify: `apps/web-admin/preview-v2.html`
- Modify: `apps/web-admin/test/preview-shell.test.mjs`
- Create: `docs/plans/2026-08-28-roll-call-interaction-implementation-plan.md`

Run the full preview test file, compile inline scripts, request the local preview, check the diff, and commit only these files.
