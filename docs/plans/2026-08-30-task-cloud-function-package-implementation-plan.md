# Task Cloud Function Package Implementation Plan

**Goal:** Produce a repeatable, WeChat-compatible CommonJS deployment package for the tested task runtime without deploying it online.

**Architecture:** Keep TypeScript as the source of truth. A tiny SDK bootstrap imports `wx-server-sdk` and creates the task runtime; TypeScript compiles the task modules into CommonJS under `cloudfunctions/task/runtime/`, and the required root `index.js` exports that compiled `main`. CloudBase installs the SDK from the function-local `package.json`.

**Tech Stack:** TypeScript 5.8, wx-server-sdk, Node.js built-in test runner.

---

### Task 1: Prove the deployment package contract

**Files:**
- Create: `cloudfunctions/task/test/cloud-function-build.test.mjs`

**Step 1:** Require a function-local `package.json` with `index.js` as its main entry and a pinned `wx-server-sdk` dependency.

**Step 2:** Load the generated CommonJS entry with a fake SDK and verify it exports `main` and initializes the dynamic environment.

**Step 3:** Run the focused test and confirm it fails before the package and build output exist.

### Task 2: Add the repeatable build

**Files:**
- Create: `cloudfunctions/task/src/cloud-function-bootstrap.ts`
- Create: `cloudfunctions/task/src/package.json`
- Create: `cloudfunctions/task/index.js`
- Create: `cloudfunctions/task/package.json`
- Create: `cloudfunctions/task/tsconfig.cloudfunction.json`
- Modify: `package.json`
- Modify: `pnpm-workspace.yaml`
- Generate: `cloudfunctions/task/runtime/*.js`

**Step 1:** Add a bootstrap that imports the official WeChat server SDK and exports the composed task `main` function.

**Step 2:** Add a task-package build script that compiles TypeScript to Node-compatible CommonJS and keeps `wx-server-sdk` external.

**Step 3:** Keep the CloudBase deployment package independent from the root pnpm lock, pin its runtime SDK and TypeScript versions, then generate the runtime modules with the locally available compiler.

**Step 4:** Run the focused build test and confirm it passes.

### Task 3: Verify and commit

**Step 1:** Rebuild from source.

**Step 2:** Run task, mini-program, management preview, and infrastructure regression tests.

**Step 3:** Run `git diff --cached --check` and commit the verified batch.
