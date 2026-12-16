# `/deslop` Command

Run `/deslop [uncommitted|branch|full]` in a Git worktree. The bundled command runs [tests](deslop-tests-command.md), [implementation complexity](deslop-complexity-command.md), and [docs](deslop-docs-command.md), in order. A same-name configuration or Markdown override replaces `/deslop`. Overrides of the standalone commands apply only when you invoke them directly.

## Select a scope

All four commands accept the same modes. Specify a mode to use it directly, or omit it to let the plugin select once before opening a child:

| Worktree state | Mode |
| -------------- | ---- |
| Any staged, unstaged, or non-ignored untracked change anywhere in the worktree | `uncommitted` |
| Clean named non-default branch, even one without changes from its base | `branch` |
| Clean confirmed default branch, including when ahead of or behind its known tip | `full` |

The selector uses local Git status and branch names. It prefers the symbolic default of `origin` or the sole configured remote, then an unambiguous `main` or `master`. If permissions are denied, facts cannot be verified, or `HEAD` is detached and clean, no pass starts. Choose an explicit mode if you know the intended scope. Unsupported arguments, including `auto`, return command-specific usage before Git or child creation.

Each pass uses the selected mode and scans the worktree as it finds it, including earlier passes' unstaged edits.

- `uncommitted` compares the effective worktree to `HEAD`, or to the empty tree in an unborn repository. It includes staged and unstaged changes and non-ignored untracked files. A staged change canceled by the worktree can select this mode without making that path eligible.
- `branch` pins a verified [base tip](deslop-docs-command.md#stacked-branches) before the scan. The scan compares that commit directly to the effective worktree, including branch commits and local changes.
- `full` considers eligible tracked and non-ignored untracked files anywhere in the current worktree. Explicit `full` works without a named branch or an existing commit.

In diff modes, Explore screens changed tracked and non-ignored untracked paths across the worktree before inspecting relevant patches. An untracked path that existed in the baseline is compared against that version.

Implementation plans are never required or used to select candidates, even when Auto starts the run. Cleanup leaves active plan files and their housekeeping to implementation.

Each pass delegates one read-only candidate scan to `explore`. Only regular files in the current worktree are eligible. The scan skips generated, vendored, binary, machine-owned, and sensitive files, as well as unmerged or otherwise conflicted paths. It does not follow symlinks or enter submodules or sibling worktrees.

Build can include candidates it independently verifies during normal review and skips and reports local gaps without requiring an exhaustive scan.

A scan that establishes there is no eligible work completes as a no-op without widening scope. An unverified worktree or required baseline, unavailable delegation, or a failed or unusable scan blocks the pass without edits.

## Follow progress and review

The terminal client's existing right sidebar shows the latest run for the current session, with one spinner for scope selection or the running pass and checkmarks for successes. A stopped run distinguishes failure, interruption, and **Result unconfirmed** and labels later passes as skipped. Headless clients can run the commands too. Progress lasts until the next accepted run or a plugin reload.

Every pass runs in a separate linked `build` session with the parent's session permissions. Manual and automatic cleanup use the bundled Build preference, `openai/gpt-6.2-sol#high`, regardless of the parent's selected model or a local `agents.build.model` override. Cleanup requires access to that model and variant and does not retry on another model if OpenCode reports an error.

OpenCode delivers native child reports, and the parent keeps its agent and model. Set `experimental.subagent_depth` to at least `2` when starting from a main session, so each pass can delegate discovery to `explore`.

After a nonempty native scan report, `build` verifies the candidates and applies existing repository guidance before editing. Any delegated lookup is for a specific missing guidance topic, never per chunk. The complexity pass skips follow-up by default. `build` leaves edits unstaged, reviews the delta against the initial worktree, and runs applicable checks. See [cleanup permissions](../../engineering/security.md#slash-command-input) for what OpenCode enforces.

Only one bundled deslop can run in a parent session at a time. To cancel an active pass, interrupt its child through OpenCode's subagent controls. The sidebar can stay running after OpenCode acknowledges the interrupt while [owned work settles](../../architecture/adr/2026-12-10-cleanup-writer-settlement.md).

A pass also stays running while the plugin confirms its [result](../../architecture/api-contracts.md#command-contract). A blocked, failed, interrupted, or unconfirmed pass stops a manual run without replaying the pass. Review the child reports and unstaged diff for completed work and partial edits. For automatic runs, see [Auto's repair workflow](auto-agent.md#recover-from-a-cleanup-failure).

The report lists the selected mode when known, any base ref and its source, edits by file, checks and their results, and notable skips, blockers, or work left unreviewed. Failed reports lead with the check, a short diagnostic, and anchors for the related edits made by that pass. If no files changed, the report explains why.

Source of truth: [`src/commands/deslop.ts`](../../../src/commands/deslop.ts), [`src/commands/deslop-mode.ts`](../../../src/commands/deslop-mode.ts), [`src/commands/deslop-run.ts`](../../../src/commands/deslop-run.ts), and [`src/tui.tsx`](../../../src/tui.tsx).
