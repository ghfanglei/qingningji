# Linked And Independent Tasks Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Support both activity-linked tasks and independent tasks in one task model.

**Architecture:** A task keeps its target group and may optionally hold `activityId`. When an activity is selected, the task inherits the group by default; when left empty, it remains independent. The task list exposes source and simple filters.

**Tech Stack:** Static HTML, CSS, vanilla JavaScript, Node test runner.

---

### Task 1: Add a failing task-source contract

Update `apps/web-admin/test/preview-shell.test.mjs` to require an optional `activityId`, an “关联活动（可不选）” field, and linked/independent filters. Run the test and confirm it fails.

### Task 2: Update the task editor and list

Modify `apps/web-admin/preview-v2.html` so task creation selects an optional activity, inherits its group, saves the source, and renders source/filter controls.

### Task 3: Add entry from activity context

Add an activity-row action that opens the task editor prefilled with that activity, then verify it does not affect independent-task creation.

### Task 4: Verify and commit

Run full preview tests, compile scripts, inspect the local page, run diff checks, and commit only the related files.
