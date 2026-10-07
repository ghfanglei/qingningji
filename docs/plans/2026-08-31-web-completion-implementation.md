# Web Completion Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Turn the existing Web prototype into the primary, buildable Qingningji application for administrators and members.

**Architecture:** Compile a dependency-light TypeScript SPA to native browser modules. Keep rendering, route/session state, and service gateways separate; use the current preview only as a visual reference while production screens call trusted command endpoints.

**Tech Stack:** TypeScript, native DOM APIs, CSS, Node test runner, existing CloudBase command gateways.

---

### Task 1: Establish the production Web build and shell

**Files:**
- Create: `apps/web-admin/package.json`
- Create: `apps/web-admin/tsconfig.json`
- Create: `apps/web-admin/scripts/build.mjs`
- Create: `apps/web-admin/test/build.test.mjs`
- Modify: `apps/web-admin/index.html`
- Modify: `apps/web-admin/src/main.ts`
- Modify: `apps/web-admin/src/App.ts`
- Modify: `apps/web-admin/src/routes.ts`
- Modify: `apps/web-admin/src/styles.css`

1. Write a failing build test for deployable HTML, JavaScript, CSS, assets, and route labels.
2. Add the no-bundler TypeScript build and copy static resources.
3. Replace the placeholder shell with role-aware navigation, account menu, loading/error/empty regions, logout, and mobile navigation.
4. Run focused tests and commit.

### Task 2: Connect administrator members and reviews

1. Test loading, search, paging, Excel import handoff, member detail, correction review, and scoped errors.
2. Build the members controller using `member-workspace.ts` and `member-review.ts`.
3. Verify desktop/mobile rendering and commit.

### Task 3: Connect activity management

1. Test create, list, edit, delete, attendance list, and forged-scope rejection.
2. Build the activity controller using `activity-workspace.ts`.
3. Preserve automatic attendance timing and separate board links; do not enable real iBeacon.
4. Verify and commit.

### Task 4: Connect tasks and member submissions

1. Test linked/independent task flows, file rules, edit/delete, submission review, return, and scoring.
2. Build administrator and member task controllers with the existing task gateway.
3. Verify and commit.

### Task 5: Connect devices, authorization, and exports

1. Test role-specific device actions, administrator applications, and scoped CSV exports.
2. Build the remaining controllers and preserve super-administrator boundaries.
3. Verify and commit.

### Task 6: Finish responsive and release checks

1. Test keyboard focus, mobile navigation, loading/error/empty states, logout, and direct routes.
2. Run all cloud-function builds, business tests, Web build, and type checks.
3. Produce a local preview; do not deploy online.
