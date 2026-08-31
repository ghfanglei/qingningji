# Real Attendance Export Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Export persisted attendance records for one activity while enforcing the authenticated administrator workspace.

**Architecture:** Extend the existing `export.query` contract with an `attendance` kind and required `activityId`. The query service uses the same trusted scope as other exports, and the CloudBase source reads denormalized rows from `attendanceRecords` with organization, manager, and activity filters.

**Tech Stack:** TypeScript, CloudBase, Node test runner, existing export cloud function and web gateway.

---

### Task 1: Add attendance to the export contract

**Files:**
- Modify: `cloudfunctions/export/test/manager-query.test.mjs`
- Modify: `cloudfunctions/export/src/manager-query.ts`
- Modify: `cloudfunctions/export/src/command-handler.ts`

1. Add a failing test for a selected activity and a missing-activity validation error.
2. Run the focused test and confirm it fails because `attendance` is unsupported.
3. Add stable attendance columns and rows; require `activityId` in the command handler.
4. Run the focused test and confirm it passes.

### Task 2: Read CloudBase attendance records and expose the web gateway

**Files:**
- Modify: `cloudfunctions/export/test/cloudbase-sources.test.mjs`
- Modify: `cloudfunctions/export/src/cloudbase-sources.ts`
- Modify: `apps/web-admin/src/test/export-workspace.test.mjs`
- Modify: `apps/web-admin/src/services/export-workspace.ts`

1. Add failing tests that verify CloudBase filters by organization, manager, and activity, and that the browser sends only `kind` and `activityId`.
2. Implement the paged attendance source and optional activity parameter in the web gateway.
3. Build the export cloud function and run all export, management, workspace, and type checks.
4. Commit with `feat: query real attendance exports`.
