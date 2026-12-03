# `/deslop-docs` Command

Use `/deslop-docs [uncommitted|branch|full]` inside a Git worktree to prune and consolidate authored documentation. The command handles extensionless docs and other prose formats as well as Markdown.

## Scope

The command uses the [shared Git scope](deslop-command.md#select-a-scope). A dirty worktree selects `uncommitted` when no mode is supplied, even if no docs changed.

In diff modes, cleanup starts with affected prose. It can edit unchanged regions of the same document as needed to complete that cleanup, such as merging changed prose into an existing section or updating a table of contents. Unrelated prose and wholly unchanged docs stay out of scope. New docs are eligible throughout. Run `full` explicitly when you want to review untouched docs too.

Cleanup identifies the canonical doc for overlapping topics and consolidates useful material there when the destination is in scope. It removes filler, duplication, and details the intended reader can easily find in code. Keep usage guidance, rationale, non-obvious constraints, and operational details that readers need from the docs, including recurring deployment or recovery procedures.

Cleanup assumes each change rolls out on merge. Within scope, it removes one-off rollout, migration, cutover, and temporary compatibility notes without checking deployment status. When those notes contain lasting guidance, keep it and use the source to describe the resulting behavior.

Cleanup can delete an eligible file when it is fully redundant or no longer serves a purpose and its unique useful material has been preserved. In diff modes, deleting a pre-existing file must follow from cleaning up affected prose without removing unrelated material. Required files and sections stay. Add links only where readers need them or local guidance requires them. Update needed references and remove obsolete ones; skip removal if it would break references outside the editable scope.

## Stacked branches

All cleanup passes use the same base lookup. `branch` takes no ref argument. It resolves the current named branch's base using Aviator `av` or GitHub `gh-stack` metadata in the shared Git directory, including for linked worktrees. `av` supplies the recorded parent; `gh-stack` supplies the closest preceding branch that is not marked merged, or the stack trunk. If neither has an applicable record or a record denotes the repository default, the pass resolves the default. A missing-file result needs verification; conflicting or unreadable metadata and unresolved recorded refs block cleanup. The pass does not fetch or consult live pull-request state.

The comparison uses the pinned tip, so a base change after divergence can appear in the diff. Cleanup does not restore base text.

## Permissions and review

See the [shared cleanup workflow](deslop-command.md#follow-progress-and-review) for delegation, permissions, and reporting. Base lookup can require approval for exact metadata paths outside a linked worktree.

`explore` locates applicable guidance and incoming references before a removal. `build` checks canonical sources and local guidance before editing. Generated, vendored, legal, binary, secret-bearing, or machine-owned files are excluded.

`build` reviews the cleanup delta, verifies affected links and anchors, and runs relevant approved documentation checks if available. The report names canonical destinations for consolidations and explains file removals.

Source of truth: [`src/commands/deslop-docs.ts`](../../../src/commands/deslop-docs.ts) and [`src/commands/deslop.ts`](../../../src/commands/deslop.ts).
