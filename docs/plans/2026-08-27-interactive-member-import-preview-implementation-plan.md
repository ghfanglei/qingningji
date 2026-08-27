# Interactive Member Import Preview Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 让管理端预览页的成员名册导入可完整演示预检、确认和成员／群组刷新。

**Architecture:** 保持真实 Excel 导入走已定义的 Web 网关与云端命令；静态预览页不伪造 Excel 解析，选择文件后明确使用本地演示名册进行预检。确认后把演示成员去重写入 `memberWorkspaceDemo`，再从成员数据汇总群组并刷新当前页面。

**Tech Stack:** 原生 HTML、CSS、JavaScript、Node 内置 `node:test` 静态预览测试。

---

### Task 1: 可执行的导入预检与确认

**Files:**
- Modify: `apps/web-admin/preview-v2.html`
- Modify: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1: Write a failing test**

验证预览包含本地演示名册、预检状态、确认导入处理与成员／群组刷新函数。

**Step 2: Run test to verify it fails**

Run: `node --test apps/web-admin/test/preview-shell.test.mjs`

Expected: FAIL，因为当前预检明确不执行导入。

**Step 3: Write minimal implementation**

加入演示名册、预检和确认逻辑；确认导入后关闭弹窗、重置筛选并刷新成员页。

**Step 4: Run test to verify it passes**

Run: `node --test apps/web-admin/test/preview-shell.test.mjs`

Expected: PASS。

### Task 2: 完整静态回归与提交

**Files:**
- Verify: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1: Run preview test and diff check**

Run: `node --test apps/web-admin/test/preview-shell.test.mjs`, then `git diff --check`.

Expected: PASS。
