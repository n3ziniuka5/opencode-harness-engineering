# `/docs-cleanup` Command

Use `/docs-cleanup [uncommitted|branch|full]` inside a Git worktree to compact authored documentation in place. The command handles extensionless docs and other prose formats as well as Markdown. It preserves structure, useful rationale, and operational details. Review the resulting worktree diff before staging it.

## Scope

| Mode | Compared against | Editable prose |
| ---- | ---------------- | -------------- |
| `uncommitted` | `HEAD`, or the empty tree in an unborn repository | Surviving staged and unstaged changes, plus new non-ignored docs. |
| `branch` | The resolved base tip | Surviving changes from branch commits and local work, plus new non-ignored docs. |
| `full` | No comparison base | All eligible tracked and non-ignored untracked docs. |

Diff modes allow edits only in affected prose and nearby text needed for coherence. New docs are eligible throughout. Already concise prose stays unchanged. An empty selection never widens the scope. Run `full` explicitly when you want to review untouched docs too.

With no argument, any uncommitted change selects `uncommitted`, even if no docs changed. If the worktree is clean, `branch` requires both a net tree change from the common ancestor with the resolved base and a nonempty direct diff from that base. Otherwise the command uses `full`, including when the branch is behind the base. If automatic selection cannot resolve the base or common ancestor, the command stops; rerun with explicit `full` if appropriate.

## Stacked branches

`branch` takes no ref argument. It resolves the current named branch's base using Aviator `av` or GitHub `gh-stack` metadata in the shared Git directory, including for linked worktrees. `av` supplies the recorded parent; `gh-stack` supplies the closest preceding branch that is not marked merged, or the stack trunk. If neither records the current branch, the command falls back to the repository default. A missing-file result needs verification; conflicting or unreadable metadata and unresolved recorded refs block cleanup. The command does not fetch or consult live pull-request state.

The command reports the resolved ref and where it came from. It compares directly to that ref's pinned tip, so a base change after divergence can appear in the diff. The merge base is used only for automatic mode selection. Inherited prose that is unchanged from the base stays out of scope, and cleanup does not restore base text.

## Permissions and review

The bundled command uses native `build`, so it works from a `draft` session without granting `draft` more permissions. It requires read-only `explore` delegation and stops if that is unavailable. Existing tool permissions apply, including approval for exact metadata paths outside a linked worktree. A user-defined `docs-cleanup` command takes precedence.

`explore` retrieves worktree facts and applicable guidance. `build` selects the scope, checks canonical sources and local guidance, edits, and reports edited paths, skips, and validation. Generated, vendored, legal, binary, secret-bearing, or machine-owned files are excluded. Scope and editing rules are prompt instructions, so review the cleanup delta; they are not a filesystem sandbox.

Use trusted interactive input. OpenCode can expand slash-command syntax before the plugin validates the mode; see [security notes](../../engineering/security.md#slash-command-input).

Source of truth: [`src/commands/docs-cleanup.ts`](../../../src/commands/docs-cleanup.ts) and [`src/index.ts`](../../../src/index.ts).
