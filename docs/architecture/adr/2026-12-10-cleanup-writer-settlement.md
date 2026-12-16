# Defer Build while cleanup writers settle

Status: Accepted

## Context

[Per-admission cleanup](2026-12-10-per-admission-auto-cleanup.md) can coexist with follow-up requests in the same parent. Releasing ownership on a follow-up or on interrupt acknowledgement can admit a second writer while cleanup is still active. A delegate's completion can wake an interrupted owner again.

## Decision

Defer native Build requests in the Auto parent while implementation confirmation or cleanup owns the slot. Return a retryable explanation before admission instead of keeping a tool call open across permission prompts or cleanup. Ordinary requests do not cancel an active cleanup or change pass ordering.

The runner waits for the pass and its linked descendants, then rechecks any owner that a delegate can wake. Observed detached jobs require a recorded terminal report. If settlement is uncertain, retain ownership and recheck on subsequent lifecycle activity or a conflicting handoff. Once writers settle, the runner can close the run even if [result confirmation](../api-contracts.md#command-contract) expires.

## Consequences

Read-only inspection remains available. The barrier applies to the tracked workflow in this runtime; it is not a worktree lock for unrelated sessions or external processes.
