# Data Export Implementation Plan

> **For Codex:** Implement the steps in this session and verify the real web admin flow.

**Goal:** Export one or more groups, document tasks, and sign-in sessions into one Excel workbook with member summaries and detail sheets.

**Architecture:** Read manager-scoped data through the existing authenticated web API. Aggregate historical participant snapshots in the browser, then write a self-contained XLSX file. Never substitute preview data for failed reads.

**Tech Stack:** TypeScript, browser DOM, OOXML XLSX, Node test runner.

---

1. Add and test pure aggregation for selected groups, task submissions, and sign-in rosters. Keep the latest task submission and distinguish approved or pending leave from missing sign-ins.
2. Add a small XLSX writer and verify its ZIP and worksheet contents with an independent reader.
3. Add a manager export page with multi-select filters, visible selection counts, loading and errors, and a single download action.
4. Link the export page from every manager sidebar and wire its route.
5. Run web admin typecheck, tests, build, and inspect the resulting workbook.
