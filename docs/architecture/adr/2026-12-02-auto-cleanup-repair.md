# Repair automatic cleanup at the failed pass

Status: Accepted

## Context

[Auto orchestration](2026-12-01-auto-agent-orchestration.md) claims cleanup once per parent and shares pass ordering and progress with manual `/deslop`. A pass can finish normally and report a failed required check after editing. Replaying the whole run would repeat successful work; letting the Auto model retry on its own would create a second writer outside the runner's ownership.

## Decision

Keep repair inside the shared runner under the original cleanup claim. Auto alone opts in and supplies the initiating-turn and Build-permission checks. The runner limits repair to one child at the failed pass and ties both the failure report and the repair result to their admitted Build turns. Turn ownership must still hold before the runner advances.

## Consequences

Repair does not replace the original Build's verification outcome: delivery still depends on that outcome and the result of the whole cleanup run. See the [Auto repair workflow](../../features/opencode-plugin/auto-agent.md#recover-from-a-cleanup-failure) for user-visible behavior.
