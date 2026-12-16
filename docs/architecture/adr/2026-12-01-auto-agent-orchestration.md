# Auto Agent Orchestration

Status: Superseded for claim scope by [per-admission Auto cleanup](2026-12-10-per-admission-auto-cleanup.md).

## Context

The default agent needs to distinguish questions, planning, and authorized implementation. A successful initial implementation should get one cleanup without changing user-selected session settings or bypassing OpenCode controls.

## Decision

Nominate Auto through OpenCode's default agent transform. Let the model interpret intent and explicit approvals, using native subagents for specialists so OpenCode owns depth, permissions, session links, and continuation. This keeps plan-first work available through Draft.

Restrict the server's automation to confirming one initial Build handoff. Require its entire admitted prompt to be `implement <path>` with a literal worktree-relative Markdown path. Require a matching native child report and recorded settled result before claiming cleanup. Persist an attempt flag per parent session before invoking the runner so a reload cannot replay a partially executed run. Reuse the bundled runner and progress RPC so both entry points share pass ordering, progress reporting, and stop conditions.

## Consequences

Routing and approval interpretation need model evaluation in addition to contract tests. A claimed attempt can fail before any cleanup pass starts. See [Auto's cleanup workflow](../../features/opencode-plugin/auto-agent.md#follow-implementation-and-cleanup) for manual recovery.
