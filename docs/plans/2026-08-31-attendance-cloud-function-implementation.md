# Attendance Cloud Function Implementation Plan

**Goal:** Package administrator activity commands behind a trusted WeChat CloudBase function without enabling member iBeacon check-in.

**Architecture:** Resolve the administrator and organization from WeChat `OPENID` plus active role grants. The cloud-function entry builds the CloudBase repository and command handler, strips browser-controlled identity fields from command input, and exposes a CommonJS deployment package.

### Task 1: Add trusted CloudBase entry

1. Write a failing entry test covering activity creation/listing and untrusted identity rejection.
2. Add the administrator context resolver and cloud-function entry.
3. Keep the supported command set limited to activity creation and administrator reads.

### Task 2: Add local deployment package

1. Write a failing CommonJS package test.
2. Add bootstrap, package metadata, TypeScript build configuration, and root build script integration.
3. Build locally, run attendance and full project tests, and commit without deploying.
