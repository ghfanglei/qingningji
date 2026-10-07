# Export Cloud Function Package Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build the export source into a WeChat CloudBase-compatible CommonJS function package without deploying it.

**Architecture:** TypeScript compiles the export source and shared authorization module into `cloudfunctions/export/runtime`. A small CommonJS root entry loads the compiled bootstrap, matching the proven task cloud-function package.

**Tech Stack:** TypeScript 5.8, CommonJS, `wx-server-sdk` 3.0.1, Node test runner.

---

### Task 1: Prove the deployment package contract

**Files:**
- Create: `cloudfunctions/export/test/cloud-function-build.test.mjs`

1. Write a failing test that reads the expected package metadata, mocks `wx-server-sdk`, and requires the built root entry.
2. Run `node --experimental-strip-types --test cloudfunctions/export/test/cloud-function-build.test.mjs`; expect failure because the package files do not exist.

### Task 2: Add and verify the package

**Files:**
- Create: `cloudfunctions/export/package.json`
- Create: `cloudfunctions/export/tsconfig.cloudfunction.json`
- Create: `cloudfunctions/export/src/package.json`
- Create: `cloudfunctions/export/src/cloud-function-bootstrap.ts`
- Create: `cloudfunctions/export/index.js`
- Modify: `package.json`

1. Add the CommonJS package metadata, TypeScript build config, bootstrap, and root entry.
2. Include both task and export in the root cloud-function build command.
3. Run the local build, then run the build test and confirm it passes.
4. Run all export and management tests, `pnpm test`, `pnpm typecheck`, `pnpm build:cloudfunctions`, and `git diff --check`.
5. Commit with `build: package the export cloud function`.
