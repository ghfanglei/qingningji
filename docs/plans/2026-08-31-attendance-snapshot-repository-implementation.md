# Attendance Snapshot Repository Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Persist a roster activity and its initial attendance snapshot atomically, without enabling live iBeacon check-in.

**Architecture:** The attendance repository stores one manager-owned activity and one denormalized `pending` record for every participant snapshot. Both in-memory and CloudBase adapters enforce organization and manager scope; the CloudBase adapter writes through one transaction.

**Tech Stack:** TypeScript, CloudBase transactions, Node test runner, existing in-memory CloudBase fixture.

---

### Task 1: Define and prove the repository contract

**Files:**
- Create: `cloudfunctions/attendance/src/repository.ts`
- Create: `cloudfunctions/attendance/test/repository.test.mjs`

1. Write a failing test that publishes a roster activity, initializes one `pending` record per participant, and keeps other administrators out.
2. Run the test and confirm the repository module is missing.
3. Add the stored activity, participant snapshot, attendance record, and repository types plus an in-memory implementation.
4. Run the test and confirm it passes.

### Task 2: Add the CloudBase transaction adapter

**Files:**
- Create: `cloudfunctions/attendance/src/cloudbase-repository.ts`
- Create: `cloudfunctions/attendance/test/cloudbase-repository.test.mjs`

1. Write a failing test against the shared memory CloudBase database.
2. Implement atomic writes to `activities` and `attendanceRecords`, paged manager reads, and workspace ownership checks.
3. Run attendance, export, management, workspace, and type checks.
4. Commit with `feat: persist activity attendance snapshots`.
