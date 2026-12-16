# Preserve Auto workflow ownership through Build steering

Status: Superseded for post-claim ownership by [cleanup writer settlement](2026-12-10-cleanup-writer-settlement.md).

## Context

[Auto orchestration](2026-12-01-auto-agent-orchestration.md) confirms the initial Build before claiming one cleanup. Treating every parent prompt as a new workflow drops an otherwise valid Build when the user steers Auto.

## Decision

Use OpenCode's typed `steer` delivery to preserve ownership between initial Build admission and the cleanup claim. Validate delivered steers against the original parent user turn and tool call. At the claim, freeze the accepted steer IDs. New parent input after that point supersedes cleanup, including any [repair](2026-12-02-auto-cleanup-repair.md).

Use the live plugin gate both to reject overlapping Build handoffs and to tell Auto what phase it is waiting on.

## Consequences

The persisted attempt claim prevents replay without restoring an active workflow. Retained sidebar progress and earlier replies can describe work that has already settled. See [Auto's cleanup workflow](../../features/opencode-plugin/auto-agent.md#follow-implementation-and-cleanup) for review edits and delivery.
