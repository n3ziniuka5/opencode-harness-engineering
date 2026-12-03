# `draft` Agent

## Intent

`draft` creates human-reviewed implementation plans while avoiding OpenCode's native `plan` agent reminder path.

## Source Of Truth

- Agent config: `src/agents/draft.ts`
- Shared discovery section: `src/agents/discovery.ts`
- Registration: `src/index.ts`
- Tests: `test/plugin.test.ts`
- Prompt references: `docs/references/openai-gpt-6-prompting.md`
- Discovery dependency: `docs/features/opencode-plugin/explore-agent.md`

## Behavior

- Agent id is `draft`.
- Prefers `high` reasoning with its [bundled model](../../../README.md#what-it-adds).
- Unsupported sampling parameters are absent because GPT-6 does not accept them at non-`none` reasoning effort.
- The bundled color is orange.
- Mode is `all`.
- Select Draft directly for plan-only work, or set `"default_agent": "draft"` for a plan-first default. [Auto](auto-agent.md) also delegates planning to Draft. The plugin removes native `plan` to avoid its reminders.
- The [shared discovery prompt](../../../src/agents/discovery.ts) guides retrieval of local instructions, engineering boundaries, similar implementation patterns, and nearby tests. Proposed changes must follow discovered engineering guidance.
- Draft's verification plan follows the target repository's testing strategy and validation rules. It names existing tests to reuse and the behavior each check protects, and justifies changes to coverage by behavioral need. See this repository's [testing strategy](../../engineering/testing-strategy.md) for detailed coverage and assertion guidance.
- Draft takes applicable documented guarantees of external software and tools as given. It skips tests and manual checks whose only purpose is to reconfirm those guarantees. Plans still include required repository checks and exercise dependencies where needed to verify changes to the project's usage, configuration, integration contracts, or observable behavior.
- Bug-fix verification prefers meaningful automated fail-before/pass-after reproduction. When the harness cannot supply it, plans must name concrete alternative checks, expected evidence, reasons, limitations, and absent automated regression protection; unmet mandatory repository gates must be surfaced. Instruction-only changes use review and relevant existing checks.
- `draft` delegates concrete retrieval to `explore` and owns synthesis, conflict resolution, and the final plan. It must not delegate plan review, recommendations, or verdicts.
- The agent must ask a focused question before writing when materially different valid outcomes remain.
- The agent may include `mermaid` diagrams only when they materially clarify larger plans, such as module dependencies or complex flows; routine or small plans should not include diagrams.
- The agent writes active plan files under `docs/exec-plans/active/YYYY-MM-DD-slug.md`.
- The agent must not implement the plan or edit files outside the active plan path.
- The completion handoff tells the implementer to update durable docs from the final implementation and verification, then delete the active plan before reporting done. This applies even without repository lifecycle guidance; `draft` flags conflicting archive rules without handing them off as steps.
- Users must restart OpenCode after installing or upgrading the plugin before a running session sees changed agent definitions.
- Upgrading the plugin does not rewrite previously generated plans.

## Permission Contract

Uses the same [bundled permissions as `ask`](ask-agent.md#permission-contract), with edits to `docs/exec-plans/active/????-??-??-*.md` pre-approved directly in `active/`. Other edits, including nested paths, ask for approval.

## Non-Obvious Constraints

- Keep this workflow registered as `draft`, not `plan`, so OpenCode does not inject native read-only plan reminders.
- Keep external contract changes first in the implementation plan when they are added, removed, or behaviorally changed.
- The `Documentation updates` handoff is for implementation follow-up and does not replace conforming to scanned documentation and local instructions while drafting.
- Generated plans split the handoff into `Documentation governance to read first:` and `Candidate documentation touchpoints:` so implementers evaluate candidate files after reading governing indexes, lifecycle notes, generated-document rules, local instructions, or other nearby guidance.
- Candidate documentation touchpoints are files to evaluate, not direct edit instructions; governing documentation may require creating a different file, replacing or superseding content elsewhere, regenerating an artifact, deleting temporary documentation, or leaving a candidate unchanged.
- Avoid generic omnibus sections for compatibility, auth, error handling, retries, observability, privacy, or migration unless those details materially affect implementation.
- Keep parent-agent `explore` retrieval, source-inspection, reasoning-ownership, and follow-up behavior centralized in `src/agents/discovery.ts` instead of duplicating agent-specific copies.
