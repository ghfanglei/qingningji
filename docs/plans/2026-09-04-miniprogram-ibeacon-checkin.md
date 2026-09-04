# Mini Program iBeacon Check-In Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make foreground iBeacon detection the primary Mini Program activity entry and require server-side beacon validation for check-in.

**Architecture:** The Mini Program fetches discoverable UUIDs, starts foreground discovery, and asks the attendance cloud function to resolve a detected UUID/major/minor tuple to a current activity. Check-in sends the same tuple; the cloud function validates the active device and activity again before writing attendance.

**Tech Stack:** WeChat Mini Program TypeScript/JavaScript/WXML/WXSS, CloudBase cloud functions, Node test runner.

---

### Task 1: Beacon detection state and homepage

**Files:**
- Modify: `apps/miniprogram/services/beacon.ts`
- Create: `apps/miniprogram/services/beacon.js`
- Modify: `apps/miniprogram/pages/today/index.ts`
- Modify: `apps/miniprogram/pages/today/index.js`
- Modify: `apps/miniprogram/pages/today/index.wxml`
- Modify: `apps/miniprogram/pages/today/index.wxss`
- Test: `apps/miniprogram/test/beacon-home.test.mjs`

**Steps:** Write failing tests for automatic foreground discovery, full beacon identity forwarding, cleanup, and fallback UI. Run them and confirm failure. Implement the smallest state flow. Run all Mini Program tests and commit.

### Task 2: Resolve a nearby activity

**Files:**
- Modify: `cloudfunctions/attendance/src/cloud-function-entry.ts`
- Modify: `cloudfunctions/attendance/src/cloudbase-repository.ts`
- Test: `cloudfunctions/attendance/test/cloud-function-entry.test.mjs`

**Steps:** Write failing tests for UUID discovery and full UUID/major/minor activity resolution. Confirm failure. Add read-only commands that return active UUIDs and a current public activity. Verify cloud-function tests and commit.

### Task 3: Enforce beacon validation during check-in

**Files:**
- Modify: `cloudfunctions/attendance/src/participant-entry.ts`
- Modify: `apps/miniprogram/pages/claim/index.ts`
- Modify: `apps/miniprogram/pages/claim/index.js`
- Test: `cloudfunctions/attendance/test/participant-entry.test.mjs`
- Test: `apps/miniprogram/test/activity-entry-page.test.mjs`

**Steps:** Write failing tests proving QR-only, UUID-only, wrong-device, disabled-device, and time-invalid requests fail. Confirm failure. Validate the full beacon tuple inside the transaction and store `method: 'ibeacon'`. Verify attendance and Mini Program tests and commit.

### Task 4: Device identifiers

**Files:**
- Modify: `cloudfunctions/device/src/repository.ts`
- Modify: `cloudfunctions/device/src/cloudbase-repository.ts`
- Modify: `cloudfunctions/device/src/manager-command-handler.ts`
- Modify: `apps/web-admin/src/App.ts`
- Test: `cloudfunctions/device/test/repository.test.mjs`
- Test: `apps/web-admin/test/preview-shell.test.mjs`

**Steps:** Write failing tests for UUID/major/minor storage and duplicate tuple rejection. Confirm failure. Add device fields and administrator form validation. Run device and Web tests and commit.

### Task 5: Final verification

Run all repository tests, cloud-function builds, type checks, and diff checks. Review the complete flow. Do not deploy or enable production iBeacon.
