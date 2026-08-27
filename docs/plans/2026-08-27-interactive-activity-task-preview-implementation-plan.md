# Interactive Activity and Task Preview Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 让管理端预览页可本地新建活动计划和任务，并即时展示在各自列表中。

**Architecture:** 静态预览维护独立的活动与任务演示数组。模块页面只负责渲染列表；统一弹窗根据创建类型收集名称、时间和目标群组，保存后更新相应数组并刷新当前模块。不会创建真实签到任务或连接设备。

**Tech Stack:** 原生 HTML、CSS、JavaScript、Node 内置 `node:test`。

---

### Task 1: 可操作的活动与任务列表

**Files:**
- Modify: `apps/web-admin/preview-v2.html`
- Modify: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1: Write a failing test**

验证预览定义活动和任务数据、渲染函数、统一新建弹窗和保存处理。

**Step 2: Run test to verify it fails**

Run: `node --test apps/web-admin/test/preview-shell.test.mjs`

Expected: FAIL，因为活动与任务仍为固定表格。

**Step 3: Write minimal implementation**

把两个模块改为数据渲染，使用创建弹窗保存本地演示记录并刷新列表。

**Step 4: Run test to verify it passes**

Run: `node --test apps/web-admin/test/preview-shell.test.mjs`

Expected: PASS。

### Task 2: 静态回归与提交

**Files:**
- Verify: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1: Run preview test and diff check**

Run: `node --test apps/web-admin/test/preview-shell.test.mjs`, then `git diff --check`.

Expected: PASS。
