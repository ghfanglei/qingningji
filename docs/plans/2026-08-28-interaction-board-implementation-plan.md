# Interaction Board Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Open classroom roll-call interaction in a dedicated page for each activity.

**Architecture:** Keep the activity list as the entry point and open a standalone static interaction page with the selected activity id. The page presents member selection and quick answer scores, storing only local demo feedback.

**Tech Stack:** Static HTML, CSS, vanilla JavaScript, Node test runner.

---

### Task 1: Define the page contract

Add a failing test that requires the activity entry to open `interaction-board-preview.html` and requires the dedicated page to expose scores and saving.

### Task 2: Build the dedicated interaction page

Create `apps/web-admin/interaction-board-preview.html` and change the activity action to open it in a new tab.

### Task 3: Verify and commit

Run the preview tests, compile inline scripts, request the local page, inspect the diff, and commit only the changed page, test, and plan files.
