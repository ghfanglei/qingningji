# Administrator Activity Command Chain Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let an authenticated administrator create roster activities, list their activities, and read each activity attendance snapshot.

**Architecture:** A persistent service validates activity times and participant snapshots, then calls the attendance repository. A command handler derives organization and manager scope from the authenticated context and ignores browser-supplied scope. The Web gateway sends only editable activity fields.

**Tech Stack:** TypeScript, existing authorization service, Node test runner, Web API command gateway.

---

### Task 1: Add the persistent activity service and manager handler

**Files:**
- Create: `cloudfunctions/attendance/test/persistent-manager-command-handler.test.mjs`
- Create: `cloudfunctions/attendance/src/persistent-service.ts`
- Create: `cloudfunctions/attendance/src/persistent-manager-command-handler.ts`
- Modify: `cloudfunctions/attendance/src/repository.ts`

1. Write a failing test for `activity.create`, `activity.list`, and `activity.attendance` with a forged manager scope.
2. Verify the test fails because the modules do not exist.
3. Implement activity time validation, unique participant validation, automatic published status, and permission checks.
4. Run the focused attendance tests and confirm they pass.

### Task 2: Add the Web activity gateway

**Files:**
- Create: `apps/web-admin/src/test/activity-workspace.test.mjs`
- Create: `apps/web-admin/src/services/activity-workspace.ts`

1. Write a failing test that confirms the gateway does not forward organization or manager identifiers.
2. Implement `create`, `list`, and `listAttendance` methods.
3. Run attendance, export, management, workspace, project, and type checks.
4. Commit with `feat: add administrator activity commands`.
