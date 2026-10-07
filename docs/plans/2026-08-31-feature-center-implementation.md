# 青柠集功能中心 Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** 把管理端功能中心从占位提示改为可扩展的能力目录。

**Architecture:** 在现有 `moduleRegistry` 旁增加独立的功能目录数据和渲染函数。已开放模块通过现有 `render()` 切换，规划模块只展示状态和范围，不创建虚假操作。

**Tech Stack:** HTML、CSS、原生 JavaScript、Node.js test runner

---

### Task 1: 实现轻量能力目录

**Files:**
- Modify: `apps/web-admin/preview-v2.html`
- Test: `apps/web-admin/test/preview-shell.test.mjs`

**Step 1: Write the failing test**

增加测试，检查 `renderFeatureCenterWorkspace`、当前可用模块、后续规划模块、状态标签和现有模块跳转入口。

**Step 2: Run test to verify it fails**

Run: `node --test apps/web-admin/test/preview-shell.test.mjs`

Expected: FAIL，因为功能中心仍是占位内容。

**Step 3: Write minimal implementation**

在 `preview-v2.html` 中增加功能目录数据、渲染函数、现有模块入口点击处理和响应式卡片样式。移除无意义的“新增模块”主按钮，改为“查看规划”。

**Step 4: Run test to verify it passes**

Run: `node --test apps/web-admin/test/preview-shell.test.mjs`

Expected: PASS。

**Step 5: Verify browser layout and commit**

在桌面和 390px 手机宽度下检查页面，确认已开放模块可以切换，规划模块没有可点击假入口。运行 `pnpm test`、`pnpm typecheck` 和 `git diff --check` 后提交。
