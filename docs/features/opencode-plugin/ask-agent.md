# `ask` Agent

## Intent

`ask` is a primary OpenCode agent for concise, evidence-backed answers. It is for codebase, architecture, product, process, library, and troubleshooting questions where the user wants an answer rather than code changes or an implementation plan.

## Source Of Truth

- Agent config: `src/agents/ask.ts`
- Shared discovery section: `src/agents/discovery.ts`
- Registration: `src/index.ts`
- Tests: `test/plugin.test.ts`
- Prompt references: `docs/references/openai-gpt-6-prompting.md`
- Discovery dependency: `docs/features/opencode-plugin/explore-agent.md`

## Behavior

- Agent id is `ask`.
- Prefers `high` reasoning with its [bundled model](../../../README.md#what-it-adds).
- Unsupported sampling parameters are absent because GPT-6 does not accept them at non-`none` reasoning effort.
- The bundled color is purple.
- Mode is `all` so users can select it directly and [Auto](auto-agent.md) can delegate to it.
- OpenCode applies user-configured `agents.ask` fields after the bundled definition.
- The agent answers directly, prefers repository/source-backed evidence over speculation, cites local files/line ranges or URLs when sources matter, and states limitations.
- When the user asks for judgment or next steps, the agent labels recommendations as recommendations and keeps them evidence-based.
- When asked to assess a plan, code, or proposal, `ask` retrieves evidence as needed and performs the correctness, sufficiency, and goal-achievement assessment itself.
- When the user asks how to implement something and needs options, tradeoffs, or creative approaches, the agent recommends switching to `brainstorm`.
- The [shared discovery prompt](../../../src/agents/discovery.ts) delegates concrete retrieval to `explore` and keeps synthesis, judgment, and the final answer with `ask`. For code, planning, or verification questions, discovery includes the relevant engineering rules and tests.
- The agent must ask a focused question when ambiguity materially changes the answer.
- Users must restart OpenCode after installing or upgrading the plugin before a running session sees changed agent definitions.

## Output Contracts

Responses start with the answer, then concise supporting evidence. Caveats and next steps appear only when useful.

## Permission Contract

- `question`, `webfetch`, `websearch`, `glob`, `grep`, `read`, `shell`, `context7_*`, and all loaded skills are allowed. The prompt restricts shell use to read-only retrieval.
- Delegation to `explore` is pre-approved. Other delegation targets, edits, and unspecified actions ask for approval.
- Common package caches are pre-approved for [external-directory access](../../engineering/security.md#current-posture).

## Non-Obvious Constraints

- Keep this agent answer-oriented. Do not add file-write permissions or implementation instructions without a product decision.
- Use official/public web references instead of sending proprietary snippets externally.
