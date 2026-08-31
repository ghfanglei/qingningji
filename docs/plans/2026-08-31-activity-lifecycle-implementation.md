# Activity Lifecycle Implementation Plan

**Goal:** Complete the administrator activity lifecycle with scoped update and delete operations.

1. Extend command and Web gateway tests for update and delete while rejecting forged workspace fields.
2. Extend both repositories so updating replaces the participant snapshot and deleting removes the activity plus its attendance snapshot.
3. Keep permissions server-derived and reject missing or cross-workspace activities.
4. Rebuild the attendance cloud function, run the complete regression suite, and commit one batch.
