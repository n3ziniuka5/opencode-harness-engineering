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
- Uses `high` reasoning with its [fixed model](../../../README.md#what-it-adds).
- Unsupported sampling parameters are absent because GPT-6 does not accept them at non-`none` reasoning effort.
- Color is `accent`.
- Mode is `primary` so users can select it directly without surfacing it as a subagent.
- Registration assigns `config.agent.ask` directly so this bundled config replaces a preexisting same-named agent entry while the plugin is loaded.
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

- `edit` is explicitly denied.
- `question`, `skill`, `webfetch`, `websearch`, `glob`, `grep`, `read`, and `list` are explicitly allowed.
- `task.explore` is explicitly allowed for discovery delegation.
- No wildcard deny is configured, and non-edit tools that are not explicitly allowed are left unset so OpenCode can apply its default ask behavior.

## Non-Obvious Constraints

- Keep this agent answer-oriented. Do not add file-write permissions or implementation instructions without a product decision.
- Use official/public web references instead of sending proprietary snippets externally.
