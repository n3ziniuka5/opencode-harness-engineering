# `/deslop-tests` Command

Run `/deslop-tests [uncommitted|branch|full]` inside a Git worktree to remove low-value tests and consolidate repeated scenarios while preserving distinct application behavior. The bundled command uses a background `build` child with the parent's selected model and leaves edits unstaged. The parent keeps its agent and model and receives the child's report. Unsupported arguments, including explicit `auto`, return `Usage: /deslop-tests [uncommitted|branch|full]` before creating a child.

## Scope

| Mode | Starting selection |
| ---- | ------------------ |
| `uncommitted` | Affected test cases and new non-ignored test files in the effective worktree compared to `HEAD`, or the empty tree if unborn. |
| `branch` | Affected cases and new files compared directly to the pinned base tip, including branch commits and local changes. |
| `full` | All eligible tracked and non-ignored untracked tests found using the repository's runner and conventions. No base lookup. |

Omit the argument for automatic selection. A dirty worktree selects `uncommitted`, even for a source-only change. In a clean worktree, `branch` requires both a net tree change from the common ancestor and a nonempty diff from the resolved base tip; otherwise the command selects `full`. If the base or common ancestor cannot be verified, rerun with explicit `full` if a worktree-wide review is appropriate. An empty selection never widens the scope.

The command shares [stack-base resolution](deslop-docs-command.md#stacked-branches) with `/deslop-docs`: Aviator, `gh-stack`, and repository-default refs are resolved locally. A parent that advanced after divergence can affect the selection. The merge base is used only for automatic mode selection.

## Coverage and review

In diff modes, surviving changes to test cases or test-only setup and new test files seed the review. A source-only diff, deletion, or pure rename does not seed edits. An unchanged case can be edited, even across files, if it directly overlaps an affected case in observable behavior, preconditions, and dependency boundary. Only the changes needed for that consolidation are in scope.

The command removes assertions that protect no independent behavior, such as tautologies, implementation mirrors, framework-only checks, or absence assertions that merely prove an edit. It keeps absence checks backed by the public contract, along with application-specific wiring, invariants, and known regressions. Expensive real-dependency setups should cover a representative happy path and distinct risks that cheaper tests cannot cover. Consolidated tests still follow project isolation and validation requirements.

Read-only `explore` retrieves worktree facts, repository rules, and coverage evidence. `build` chooses scope, edits authored tests and necessary test-only support, and validates the result. Set `experimental.subagent_depth` to at least `2` when launching from a main session so the `build` child can delegate to `explore`. The command stops if delegation is unavailable or scope cannot be verified. Existing OpenCode permissions apply; Git scope and editing rules are prompt instructions. Same-name JSON or Markdown commands override the bundled executor.

Review the unstaged cleanup delta before staging. The report follows the [shared cleanup reporting requirements](deslop-docs-command.md#permissions-and-review). For each consolidation, it identifies the surviving check or explains why the removed case protected no separate behavior. It covers the affected suite and project-required checks, including failures, unavailable checks, and what remains unverified.

Source of truth: [`src/commands/deslop-tests.ts`](../../../src/commands/deslop-tests.ts) and [`src/commands/deslop.ts`](../../../src/commands/deslop.ts).
