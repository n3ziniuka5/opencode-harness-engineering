# `/deslop-complexity` Command

Run `/deslop-complexity [uncommitted|branch|full]` inside a Git worktree to simplify implementation while preserving observable behavior and external contracts. Invalid arguments, including explicit `auto` and branch refs, return `Usage: /deslop-complexity [uncommitted|branch|full]` before creating a child.

## Scope

| Mode | Starting selection |
| ---- | ------------------ |
| `uncommitted` | Authored implementation changed in the effective worktree relative to `HEAD`, or the empty tree if unborn. Includes staged, unstaged, and non-ignored untracked changes. |
| `branch` | Authored implementation changed relative to the pinned base tip, including branch commits and local changes. |
| `full` | Eligible tracked and non-ignored untracked implementation and scripts throughout the current worktree. No base lookup. |

Omit the argument for the [shared Git mode selector](deslop-command.md#select-a-scope). Any uncommitted change selects `uncommitted`, even if it yields no eligible implementation. An empty diff-mode selection never widens to `full`.

`branch` uses the shared [stack-base resolution rules](deslop-docs-command.md#stacked-branches). It compares against the base tip rather than the merge base, so changes made on the parent after divergence can affect the selection. Cleanup never restores base text.

## Refactor boundaries

In diff modes, start with changed implementation, including surviving code affected by removed lines. Deleted files, pure renames, conflicts, and docs-only or test-only changes do not seed cleanup. Edit unchanged regions or files only as needed for a specific refactor of changed code. For example, if a changed caller no longer needs a private helper branch, simplify them together. Supporting files do not become new starting points.

For each refactor, identify what a reader no longer has to track, such as an avoidable branch, a second source of truth, a repeated policy decision, or an extra jump through a trivial helper or pass-through wrapper. Keep abstractions that clarify a domain concept, enforce an invariant, or preserve a meaningful boundary. Leave the code unchanged when a refactor would only move complexity elsewhere or no eligible refactor would make the behavior easier to follow.

Preserve observable behavior, including relevant errors, side effects, and ordering, and external contracts such as HTTP APIs and CLI behavior. For code interfaces, preserve compatibility only for the public API of code used as a library by another repository. Repository-internal interfaces, including exported ones, can change if all affected callers are updated together.

Remove a runtime check only when its exact condition is already guaranteed on every path to it. Trace the relevant call sites: confirm that earlier trust-boundary validation still holds for an internal argument, or verify a trusted callee's guarantee on success against its contract or implementation. A type annotation alone is insufficient. Keep checks that protect a trust boundary or an independent invariant, or whose removal could change a reachable error.

Change tests, fixtures, or repository-required docs only as needed to support the refactor and without weakening assertions. Skip a refactor if it would break an external contract, conflicts with local guidance, or cannot be meaningfully verified.

## Permissions and review

The bundled command starts a linked background `build` session with the parent's selected model. The parent keeps its agent and model and receives the report. Set `experimental.subagent_depth` to at least `2` when starting from a main session.

Read-only `explore` retrieves Git facts, repository rules, affected contracts and call sites, and nearby checks. `build` verifies the selected scope, edits, and validates. Cleanup stops if delegation is unavailable or the overall scope cannot be verified. Scope and editing rules are prompt instructions; tool permissions still govern access. Same-name JSON or Markdown commands override the bundled executor.

Only regular files in the current worktree are eligible. Skip generated, vendored, binary, machine-owned, and known sensitive files, as well as symlink targets, submodules, and sibling worktrees. `build` leaves edits unstaged, reviews the delta against the original worktree, and runs affected behavior and repository-required checks. The [report](deslop-docs-command.md#permissions-and-review) explains each simplification and why cross-file edits were needed, and lists passing, failing, and unavailable checks.

Source of truth: [`src/commands/deslop-complexity.ts`](../../../src/commands/deslop-complexity.ts) and [`src/commands/deslop.ts`](../../../src/commands/deslop.ts).
