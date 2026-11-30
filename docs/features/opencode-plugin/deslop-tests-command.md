# `/deslop-tests` Command

Run `/deslop-tests [uncommitted|branch|full]` inside a Git worktree to remove low-value tests and consolidate repeated scenarios while preserving distinct application behavior.

## Scope

The command uses the [shared Git scope](deslop-command.md#select-a-scope). With no mode argument, a source-only change still selects `uncommitted`. In `full`, the command finds eligible tests using the repository's runner and conventions.

## Coverage and review

In diff modes, surviving changes to test cases or test-only setup and new test files seed the review. A source-only diff, deletion, or pure rename does not seed edits. An unchanged case can be edited, even across files, if it directly overlaps an affected case in observable behavior, preconditions, and dependency boundary. Only the changes needed for that consolidation are in scope.

The command removes assertions that protect no independent behavior, such as tautologies, implementation mirrors, framework-only checks, or absence assertions that merely prove an edit. It keeps absence checks backed by the public contract, along with application-specific wiring, invariants, and known regressions. Expensive real-dependency setups should cover a representative happy path and distinct risks that cheaper tests cannot cover. Consolidated tests still follow project isolation and validation requirements.

`explore` retrieves coverage evidence. The `build` child edits authored tests and necessary test-only support.

In addition to the [shared review and reporting requirements](deslop-command.md#follow-progress-and-review), the report identifies the surviving check for each consolidation or explains why the removed case protected no separate behavior. It covers the affected suite and project-required checks, including failures, unavailable checks, and what remains unverified.

Source of truth: [`src/commands/deslop-tests.ts`](../../../src/commands/deslop-tests.ts) and [`src/commands/deslop.ts`](../../../src/commands/deslop.ts).
