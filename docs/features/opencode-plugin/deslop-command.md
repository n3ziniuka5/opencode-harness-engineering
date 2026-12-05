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

Each pass uses the selected mode and inventories the worktree as it finds it:

- `uncommitted` compares the effective worktree to `HEAD`, or to the empty tree in an unborn repository. It includes staged and unstaged changes and non-ignored untracked files. A staged change canceled by the worktree can select this mode without making that path eligible.
- `branch` compares the effective worktree, including branch commits and local changes, directly to a verified [base tip](deslop-docs-command.md#stacked-branches). Each pass pins the tip before inventorying files.
- `full` considers all eligible tracked and non-ignored untracked files in the current worktree without a base lookup.

A verified empty selection is a successful no-op and never widens the scope.

## Follow progress and review

The terminal client's existing right sidebar shows the latest run for the current session, with one spinner for scope selection or the running pass, checkmarks for successes, and failure, interruption, or skipped labels when a run stops. Headless clients can run the commands too. Progress lasts until the next accepted run or a plugin reload.

Every pass runs in a separate linked `build` session with the parent's session permissions. Manual and automatic cleanup use the bundled Build preference, `openai/gpt-6.2-sol#high`, regardless of the parent's selected model or a local `agents.build.model` override. Cleanup requires access to that model and variant and does not retry on another model if OpenCode reports an error.

OpenCode delivers native child reports, and the parent keeps its agent and model. Set `experimental.subagent_depth` to at least `2` when starting from a main session, so each pass can delegate discovery to `explore`.

Each pass requires read-only `explore` discovery before editing. The `build` child verifies the scope, edits, and validates. If delegation is unavailable or scope cannot be verified, the pass stops. See [cleanup permissions](../../engineering/security.md#slash-command-input) for what OpenCode enforces.

Only one bundled deslop can run in a parent session at a time. To cancel an active pass, interrupt its child through OpenCode's subagent controls. Interrupting the parent alone does not interrupt that child on OpenCode 2.4.2.

A blocked, failed, interrupted, or unconfirmed pass stops a manual run. Review the child reports and unstaged worktree diff for completed work and any partial edits. For automatic runs, see [Auto's repair workflow](auto-agent.md#recover-from-a-cleanup-failure).

The report lists the selected mode when known, any base ref and its source, edits by file, checks and their results, and notable skips, blockers, or work left unreviewed. If no files changed, it explains whether cleanup was unnecessary or blocked.

Source of truth: [`src/commands/deslop-mode.ts`](../../../src/commands/deslop-mode.ts), [`src/commands/deslop-run.ts`](../../../src/commands/deslop-run.ts), and [`src/tui.tsx`](../../../src/tui.tsx).
