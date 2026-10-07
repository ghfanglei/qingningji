# Standalone Attendance Board Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Move the activity attendance board into a standalone projection-friendly page and provide a companion member check-in preview.

**Architecture:** The management preview opens an independent `attendance-board-preview.html` window with an activity id query parameter. The standalone board reads that parameter to select local demo activity data; a separate mobile-width check-in preview explains that iBeacon is primary and QR is supplementary.

**Tech Stack:** Static HTML, CSS, vanilla JavaScript, Node built-in test runner.

---

### Task 1: Standalone board route

**Files:**
- Create: `apps/web-admin/attendance-board-preview.html`
- Modify: `apps/web-admin/preview-v2.html`
- Test: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1:** Add a failing test for the separate board file and a new-window board link from the activity list.

**Step 2:** Run `node --test apps/web-admin/test/preview-shell.test.mjs` and confirm failure.

**Step 3:** Create the self-contained board with activity identity, automatic attendance state, QR helper and no manual start control. Change the activity action to open it in a new tab.

**Step 4:** Re-run the test and compile inline scripts.

### Task 2: Member check-in preview

**Files:**
- Create: `apps/miniprogram/checkin-preview.html`
- Test: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1:** Add a failing test requiring the member page to state iBeacon as the primary verification method and QR as auxiliary.

**Step 2:** Run the focused test and confirm failure.

**Step 3:** Create a phone-width preview that explains automatic check-in timing and gives a non-functional local demonstration state without enabling iBeacon scanning.

**Step 4:** Run all preview tests, compile scripts, run `git diff --check`, and commit the verified batch.
