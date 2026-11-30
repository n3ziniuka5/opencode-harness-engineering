# `/deslop-docs` Command

Use `/deslop-docs [uncommitted|branch|full]` inside a Git worktree to compact authored documentation in place. The command handles extensionless docs and other prose formats as well as Markdown. It preserves the document's purpose, useful rationale, and operational details. Review the resulting worktree diff before staging it.

Unsupported arguments return `Usage: /deslop-docs [uncommitted|branch|full]` without shell expansion, child creation, or prompt submission.

## Scope

| Mode | Compared against | Cleanup starts with |
| ---- | ---------------- | ------------------- |
| `uncommitted` | `HEAD`, or the empty tree in an unborn repository | Surviving staged and unstaged changes, plus new non-ignored docs. |
| `branch` | The resolved base tip | Surviving changes from branch commits and local work, plus new non-ignored docs. |
| `full` | No comparison base | All eligible tracked and non-ignored untracked docs. |

In diff modes, cleanup starts with affected prose. It can edit unchanged regions of the same document as needed to complete that cleanup, such as merging changed prose into an existing section or updating a table of contents. Unrelated prose and wholly unchanged docs stay out of scope. New docs are eligible throughout. An empty selection never widens the scope. Run `full` explicitly when you want to review untouched docs too.

Within the editable scope, cleanup can merge sections, rename headings, or remove redundant headings to improve flow, make information easier to find, or reduce repetition. It keeps concise prose intact, retains required sections, and keeps links and navigation working.

With no argument, any uncommitted change selects `uncommitted`, even if no docs changed. If the worktree is clean, `branch` requires both a net tree change from the common ancestor with the resolved base and a nonempty direct diff from that base. Otherwise the command uses `full`, including when the branch is behind the base. If automatic selection cannot resolve the base or common ancestor, the command stops; rerun with explicit `full` if appropriate.

## Stacked branches

`branch` takes no ref argument. It resolves the current named branch's base using Aviator `av` or GitHub `gh-stack` metadata in the shared Git directory, including for linked worktrees. `av` supplies the recorded parent; `gh-stack` supplies the closest preceding branch that is not marked merged, or the stack trunk. If neither records the current branch, the command falls back to the repository default. A missing-file result needs verification; conflicting or unreadable metadata and unresolved recorded refs block cleanup. The command does not fetch or consult live pull-request state.

The command reports the resolved ref and where it came from. It compares directly to that ref's pinned tip, so a base change after divergence can appear in the diff. The merge base is used only for automatic mode selection. Cleanup does not restore base text.

## Permissions and review

The bundled command starts a background `build` child using the parent's selected model. The parent keeps its agent and model and receives the child's report. Cleanup requires read-only `explore` delegation and stops if it is unavailable. Set `experimental.subagent_depth` to at least `2` when launching from a main session. Existing tool permissions apply, including approval for exact metadata paths outside a linked worktree. A same-name JSON or Markdown command takes precedence and bypasses bundled mode validation.

`explore` retrieves worktree facts and applicable guidance. `build` selects the scope, checks canonical sources and local guidance, and edits. Generated, vendored, legal, binary, secret-bearing, or machine-owned files are excluded. The prompt sets scope and editing rules; tool permissions govern filesystem access.

`build` reviews the cleanup delta, verifies affected links and anchors, and runs relevant approved documentation checks if available. The report lists the mode if known, any base ref and its source, edits by file, checks run and their results, and notable skips, blockers, or unreviewed work. If no files changed, it explains whether cleanup was unnecessary or blocked.

Source of truth: [`src/commands/deslop-docs.ts`](../../../src/commands/deslop-docs.ts) and [`src/commands/deslop.ts`](../../../src/commands/deslop.ts).
