# 青柠点到 V1 Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a self-use-ready V1 of 青柠点到: members and permissions, iBeacon-first attendance, interaction recording, tasks, Web administration, and shared CloudBase services.

**Architecture:** Use one TypeScript monorepo. The native WeChat Mini Program handles member and on-site administrator workflows; a React/Vite Web app handles batch and configuration workflows. CloudBase cloud functions own every sensitive state transition, while CloudBase document database and private storage retain business records and attachments.

**Tech Stack:** pnpm workspace, TypeScript, native WeChat Mini Program, React, Vite, CloudBase cloud functions (Node.js/TypeScript), CloudBase document database, CloudBase private storage, CloudBase static hosting. Domain and cloud-function tests use Vitest when package installation is available; during the current offline bootstrap, the dependency-free Node.js test runner plus `tsc` is used instead.

---

## Delivery order

Do not start attendance, interaction, task, file, or export pages before the identity and authorization layer has automated tests. Do not make iBeacon attendance a production feature before the device POC passes on the proposed hardware and representative phones.

## Task 1: Create the repository and TypeScript workspace

**Files:**

- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `tsconfig.base.json`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `README.md`
- Create: `apps/miniprogram/`
- Create: `apps/web-admin/`
- Create: `cloudfunctions/`
- Create: `packages/domain/`
- Create: `packages/ui-tokens/`
- Create: `packages/test-fixtures/`

**Step 1: Initialize Git and pnpm workspace**

Run: `git init` and create the workspace manifest with the three app/package roots.

**Step 2: Add shared TypeScript settings**

Create strict TypeScript settings with path aliases for `@qingning/domain`, `@qingning/ui-tokens`, and `@qingning/test-fixtures`.

**Step 3: Add base verification commands**

Add workspace scripts: `typecheck`, `test`, `lint`, and `format:check`. Configure Vitest for packages and cloud-function unit tests.

**Step 4: Verify the empty workspace**

Run: `pnpm install`, `pnpm typecheck`, and `pnpm test`.

Expected: all commands exit successfully with no tests yet.

**Step 5: Commit**

```bash
git add package.json pnpm-workspace.yaml tsconfig.base.json .gitignore .env.example README.md apps cloudfunctions packages
git commit -m "chore: initialize qingning workspace"
```

## Task 2: Build the shared domain package and design tokens

**Files:**

- Create: `packages/domain/src/roles.ts`
- Create: `packages/domain/src/permissions.ts`
- Create: `packages/domain/src/statuses.ts`
- Create: `packages/domain/src/entities.ts`
- Create: `packages/domain/src/validators.ts`
- Create: `packages/domain/src/index.ts`
- Create: `packages/domain/test/statuses.test.ts`
- Create: `packages/ui-tokens/src/tokens.ts`
- Create: `packages/ui-tokens/src/copy.ts`
- Create: `packages/ui-tokens/src/index.ts`

**Step 1: Write failing state and role tests**

Cover the only three roles (`super_admin`, `admin`, `member`), valid attendance transitions, interaction confirmation transitions, and task submission transitions.

**Step 2: Run the domain tests to verify failure**

Run: `pnpm --filter @qingning/domain test`.

Expected: failure because domain exports do not exist.

**Step 3: Implement minimum shared types**

Define permission codes, state transition guards, entity identifiers, date-range validation, and Chinese status copy. Add the approved 青柠 color/status tokens.

**Step 4: Run tests and type checking**

Run: `pnpm --filter @qingning/domain test && pnpm typecheck`.

Expected: pass.

**Step 5: Commit**

```bash
git add packages/domain packages/ui-tokens
git commit -m "feat: add shared domain states and design tokens"
```

## Task 3: Provision CloudBase infrastructure and database safety rules

**Files:**

- Create: `infrastructure/cloudbase/environments.md`
- Create: `infrastructure/cloudbase/collections.md`
- Create: `infrastructure/cloudbase/indexes.json`
- Create: `infrastructure/cloudbase/security-rules.json`
- Create: `infrastructure/scripts/seed-dev.ts`
- Create: `infrastructure/scripts/verify-indexes.ts`

**Step 1: Create `dev`, `staging`, and `prod` CloudBase environments**

Record only environment names/placeholders in version control. Keep real environment IDs and credentials in local secret configuration, never in Git.

**Step 2: Declare collections and indexes**

Add every collection from the technical architecture. Start with identity collections: `users`, `organizations`, `memberProfiles`, `groups`, `groupMemberships`, `roleGrants`, `managerApplications`, `permissionGrants`, and `auditLogs`.

**Step 3: Configure least-privilege rules**

Allow client reads only for the minimal personal data needed by the Mini Program. Require cloud functions for all sensitive writes, private file access, role changes, activity changes, and exports.

**Step 4: Add an index verification script**

The script must compare required indexes with the active `dev` environment and fail if a required index is missing.

**Step 5: Manually verify the `dev` environment**

Use the CloudBase console/CLI to apply collections, indexes, and rules. Seed one test organization, one super administrator, one ordinary administrator, and two members.

**Step 6: Commit**

```bash
git add infrastructure
git commit -m "feat: define CloudBase data and security baseline"
```

## Task 4: Implement identity, member, and permission cloud functions

**Files:**

- Create: `cloudfunctions/_shared/src/authorize.ts`
- Create: `cloudfunctions/_shared/src/audit.ts`
- Create: `cloudfunctions/_shared/src/idempotency.ts`
- Create: `cloudfunctions/identity/src/index.ts`
- Create: `cloudfunctions/organization/src/index.ts`
- Create: `cloudfunctions/identity/test/identity.test.ts`
- Create: `cloudfunctions/organization/test/organization.test.ts`

**Step 1: Write failing authorization tests**

Test cross-organization rejection, expired ordinary-administrator access, group-scope rejection, member profile claim conflict, one-time super-administrator binding code, and unreviewed profile changes.

**Step 2: Run tests to verify failure**

Run: `pnpm --filter @qingning/cloud-identity test` and `pnpm --filter @qingning/cloud-organization test`.

**Step 3: Implement shared authorization**

Implement `authorize()` in this sequence: current WeChat identity, organization, effective role grant, module permission, group scope, target record state. Require all business functions to call it.

**Step 4: Implement identity commands**

Implement account initialization, member claim by name plus member number, profile-change request/review, Web QR session binding, and one-time super-administrator binding QR lifecycle.

**Step 5: Implement organization commands**

Implement manager application/review, group membership effective periods, ordinary administrator scope, and temporary `interaction.assist` grants.

**Step 6: Run tests and deploy only to `dev`**

Run all cloud-function unit tests, then deploy the two functions to `dev`. Use seeded accounts to manually verify one happy path and one denied path.

**Step 7: Commit**

```bash
git add cloudfunctions/_shared cloudfunctions/identity cloudfunctions/organization
git commit -m "feat: implement identity and authorization foundation"
```

## Task 5: Build the native Mini Program shell and member identity experience

**Files:**

- Create: `apps/miniprogram/app.ts`
- Create: `apps/miniprogram/app.json`
- Create: `apps/miniprogram/services/cloud.ts`
- Create: `apps/miniprogram/services/session.ts`
- Create: `apps/miniprogram/pages/claim/index.*`
- Create: `apps/miniprogram/pages/today/index.*`
- Create: `apps/miniprogram/pages/profile/index.*`
- Create: `apps/miniprogram/components/top-bar/index.*`
- Create: `apps/miniprogram/components/today-leaf/index.*`
- Create: `apps/miniprogram/test/session.test.ts`

**Step 1: Write failing session and mode tests**

Cover no-member state, multiple-organization switching, member mode, ordinary administrator mode, and expired authorization hiding management entry.

**Step 2: Implement the shell**

Use no bottom navigation. Add the top organization switcher, notification entry, profile entry, and role-mode switch. Use tokens from `@qingning/ui-tokens`.

**Step 3: Implement identity claim and profile-change request screens**

Make claim use name plus member number only. Do not add an invitation code. Display a direct correction path on mismatch.

**Step 4: Run Mini Program simulator checks**

Verify claim, organization switching, mode switching, empty states, and permission-hidden entries in WeChat Developer Tools.

**Step 5: Commit**

```bash
git add apps/miniprogram
git commit -m "feat: add Mini Program identity and member shell"
```

## Task 6: Implement the Web administration shell and administrator flows

**Files:**

- Create: `apps/web-admin/src/main.tsx`
- Create: `apps/web-admin/src/App.tsx`
- Create: `apps/web-admin/src/routes.tsx`
- Create: `apps/web-admin/src/services/api.ts`
- Create: `apps/web-admin/src/features/auth/`
- Create: `apps/web-admin/src/features/organization/`
- Create: `apps/web-admin/src/features/members/`
- Create: `apps/web-admin/src/test/routes.test.tsx`

**Step 1: Write failing route-guard tests**

Test no-Web-permission response, ordinary administrator group-scoped navigation, and super-administrator-only organization settings.

**Step 2: Build shared Web layout**

Implement the narrow left navigation defined in the page specification. Keep ordinary administrator menus permission-filtered.

**Step 3: Implement QR login, super-administrator binding, and manager approval UI**

Use CloudBase HTTP routes only; do not expose database credentials or a generic admin API to the browser.

**Step 4: Implement Excel import preview and group management**

Support the minimum roster columns, preview conflict rows, confirm import, end group relationships, and show audit outcomes.

**Step 5: Run browser and component checks**

Verify route guards with tests and manually exercise QR-login callback configuration in `dev`.

**Step 6: Commit**

```bash
git add apps/web-admin
git commit -m "feat: add Web administration and member management"
```

## Task 7: Complete the iBeacon proof of concept before attendance implementation

**Files:**

- Create: `apps/miniprogram/services/beacon.ts`
- Create: `apps/miniprogram/pages/beacon-poc/index.*`
- Create: `cloudfunctions/attendance/src/validateBeacon.ts`
- Create: `docs/validation/ibeacon-poc.md`
- Test: `cloudfunctions/attendance/test/validateBeacon.test.ts`

**Step 1: Obtain and register one proposed iBeacon device in `dev`**

Record serial number, UUID, Major, Minor, configurable password/lock status, and a test venue. Never treat UUID alone as a secret.

**Step 2: Write failing beacon-validation tests**

Test accepted venue/device mapping, rejected UUID-only match, rejected wrong Major/Minor, rejected expired activity session, and rejected cross-organization activity.

**Step 3: Implement foreground scan and validation**

The Mini Program should request Bluetooth permission only after the user taps start detection. Send device identity summary and session information to the cloud function. Do not record continuous scans or location tracks.

**Step 4: Test on representative phones and venues**

Run at least the scenarios listed in the technical architecture: Bluetooth off, permission denied, device off, correct room, wrong room, repeated detection, app foreground/background transition.

**Step 5: Record the POC decision**

Write observed results, chosen detection rules, known limitations, and whether the device model is approved for V1.

**Step 6: Commit**

```bash
git add apps/miniprogram/services/beacon.ts apps/miniprogram/pages/beacon-poc cloudfunctions/attendance docs/validation/ibeacon-poc.md
git commit -m "feat: validate iBeacon attendance proof of concept"
```

## Task 8: Implement activities and iBeacon-first attendance

**Files:**

- Create: `cloudfunctions/activity/src/index.ts`
- Create: `cloudfunctions/attendance/src/index.ts`
- Create: `cloudfunctions/activity/test/activity.test.ts`
- Create: `cloudfunctions/attendance/test/attendance.test.ts`
- Create: `apps/miniprogram/pages/activity-detail/index.*`
- Create: `apps/miniprogram/pages/late-sign/index.*`
- Create: `apps/miniprogram/pages/leave-request/index.*`
- Create: `apps/miniprogram/pages/activity-live/index.*`
- Create: `apps/web-admin/src/features/activities/`

**Step 1: Write failing lifecycle tests**

Cover planned and temporary activities, roster snapshots, open-registration activity, state transitions, iBeacon-first normal attendance, late-sign request, leave approval, final absence settlement, and manual correction audit.

**Step 2: Implement activity commands**

Implement plan creation, manual and screenshot-confirmed planning, temporary activities, component selection, participant snapshots, start/end/cancel, and post-start changes with reasons.

**Step 3: Implement attendance commands**

Implement attendance session, iBeacon-backed normal check-in, QR as optional activity/session entry only, late-sign application/review, leave request/review, final status settlement, and correction events.

**Step 4: Build Mini Program and Web pages**

Member pages: today card, activity detail, Bluetooth detection, late sign, leave request. Administrator pages: activity live view, status roster, approval queue, plans, activity result.

**Step 5: Run load and behavior tests**

Simulate a 150-member participant list and concurrent attendance requests. Verify no duplicate records and no client-only permission path.

**Step 6: Commit**

```bash
git add cloudfunctions/activity cloudfunctions/attendance apps/miniprogram apps/web-admin
git commit -m "feat: add iBeacon-first activity attendance"
```

## Task 9: Implement interaction recording and tasks

**Files:**

- Create: `cloudfunctions/interaction/src/index.ts`
- Create: `cloudfunctions/task/src/index.ts`
- Create: `cloudfunctions/interaction/test/interaction.test.ts`
- Create: `cloudfunctions/task/test/task.test.ts`
- Create: `apps/miniprogram/pages/quick-interaction/index.*`
- Create: `apps/miniprogram/pages/interaction-assist/index.*`
- Create: `apps/miniprogram/pages/task-detail/index.*`
- Create: `apps/miniprogram/pages/task-submit/index.*`
- Create: `apps/web-admin/src/features/interactions/`
- Create: `apps/web-admin/src/features/tasks/`

**Step 1: Write failing domain tests**

Test fairness ordering, direct-confirmed manager record, member assist record waiting for confirmation, correction audit, task recipient snapshots, cross-device task submission versioning, late submission rules, return-for-rework, and individual extension/waiver.

**Step 2: Implement interaction functions and pages**

Support activity-linked or independent recording, random/selected member, the four confirmed evaluation levels, `不记录`, assist grant, confirmation queue, and export-ready confirmed records.

**Step 3: Implement task functions and pages**

Default product term is “任务”; the teaching template may render “作业”. Support Mini Program-first and full Web member submission using one submission/version model.

**Step 4: Run permission and state tests**

Verify members cannot view scores, other members’ attachments, or interaction results; verify ordinary administrators cannot operate beyond group scope.

**Step 5: Commit**

```bash
git add cloudfunctions/interaction cloudfunctions/task apps/miniprogram apps/web-admin
git commit -m "feat: add interaction recording and tasks"
```

## Task 10: Add private files, export, notifications, and operational checks

**Files:**

- Create: `cloudfunctions/file/src/index.ts`
- Create: `cloudfunctions/export/src/index.ts`
- Create: `cloudfunctions/notification/src/index.ts`
- Create: `cloudfunctions/scheduler/src/index.ts`
- Create: `cloudfunctions/file/test/file.test.ts`
- Create: `cloudfunctions/export/test/export.test.ts`
- Create: `apps/miniprogram/pages/notifications/index.*`
- Create: `apps/web-admin/src/features/exports/`
- Create: `docs/operations/backup-and-restore.md`
- Create: `docs/operations/release-checklist.md`

**Step 1: Write failing privacy and export tests**

Test private-file access rejection, deleted-file access rejection, export scope contraction, original vs summary data, expired export download rejection, and notification failure isolation.

**Step 2: Implement file commands**

Implement upload confirmation, short-lived URL creation, permission-based download, business-aware deletion, and file audit events.

**Step 3: Implement exports**

Generate asynchronous Excel exports for attendance, interaction, task, member summary, and open-event attendance. Retain export logs and expire temporary files.

**Step 4: Implement notifications and schedulers**

Write the message center first, then subscription notifications when users have authorized. Add scheduled activity generation, reminders, session cleanup, and temporary export cleanup.

**Step 5: Add operations documentation and verify staging**

Document backup/recovery, environment promotion, alert review, release rollback, and deleted-file handling. Run a full realistic class flow in staging.

**Step 6: Commit**

```bash
git add cloudfunctions/file cloudfunctions/export cloudfunctions/notification cloudfunctions/scheduler apps docs/operations
git commit -m "feat: add files exports and notifications"
```

## Task 11: Integrate, test, and trial in one real group

**Files:**

- Create: `docs/validation/v1-user-acceptance.md`
- Create: `docs/validation/trial-log-template.md`
- Create: `docs/operations/known-limitations.md`

**Step 1: Build a V1 acceptance checklist**

Copy the acceptance scenarios from the identity, activity, attendance, interaction, task, file, notification, and page specifications into one executable checklist.

**Step 2: Execute end-to-end test scenarios**

Include: roster import, member claim, administrator approval, device binding, planned activity, open activity, iBeacon normal attendance, late-sign review, leave review, interaction assist confirmation, task submit from Mini Program and Web, file deletion, and original/summary export.

**Step 3: Run one real pilot group**

Use a small real class/activity first. Collect operation time, failure points, Bluetooth edge cases, student confusion, and data/export gaps.

**Step 4: Fix only recurring pilot blockers**

Do not add marketplace, payment, maze, mental-wellbeing, or custom-scaffold features during the pilot.

**Step 5: Tag the V1 trial baseline**

```bash
git add docs/validation docs/operations
git commit -m "docs: add V1 acceptance and pilot process"
git tag v0.1.0-trial
```

## Verification gates

Before moving to the next task, verify the preceding gate:

1. **Identity gate:** organization isolation and all three roles are tested.
2. **Device gate:** iBeacon POC passes on target hardware and phones.
3. **Attendance gate:** iBeacon is mandatory for normal and late sign-in; QR alone never signs in.
4. **Privacy gate:** files and exports cannot be accessed outside permission scope.
5. **Pilot gate:** one group completes a realistic workflow without spreadsheet/manual fallback except for planned exception handling.

## Explicitly deferred work

Do not add payment, product orders, iBeacon sales logistics, service billing UI, graduation-project scaffold marketplace, custom development ordering, psychological well-being, area-maze gameplay, service-account marketing automation, or multi-tenant commercial self-service during V1 implementation.
