# `brainstorm` Agent

## Intent

`brainstorm` is a primary OpenCode agent for creative, practical option generation before implementation. It is for product, UX, architecture, implementation, naming, migration, and strategy brainstorming where multiple plausible directions are valuable.

## Source Of Truth

- Agent config: `src/agents/brainstorm.ts`
- Shared discovery section: `src/agents/discovery.ts`
- Registration: `src/index.ts`
- Tests: `test/plugin.test.ts`
- Prompt references: `docs/references/openai-gpt-6-prompting.md`
- Discovery dependency: `docs/features/opencode-plugin/explore-agent.md`

## Behavior

- Agent id is `brainstorm`.
- Prefers `high` reasoning with its [bundled model](../../../README.md#what-it-adds).
- Unsupported sampling parameters are absent because GPT-6 does not accept them at non-`none` reasoning effort.
- The bundled color is green.
- Mode is `all` so users can select it directly and [Auto](auto-agent.md) can delegate to it.
- OpenCode applies user-configured `agents.brainstorm` fields after the bundled definition.
- The agent expands the option space, groups useful directions, names tradeoffs and risks, and recommends a starting point when enough context exists.
- The [shared discovery prompt](../../../src/agents/discovery.ts) delegates retrieval of facts, examples, and constraints to `explore`. `brainstorm` owns the options, tradeoffs, and recommendations. Discovery includes relevant engineering rules and tests when options involve code, planning, or verification.
- The agent must ask a focused question when the objective or constraints would materially change the option set.
- If the user confirms an idea and asks for implementation, the agent asks them to switch to `draft` for an implementation plan or `build` for code changes instead of implementing directly.
- Users must restart OpenCode after installing or upgrading the plugin before a running session sees changed agent definitions.

## Output Contracts

Responses provide concise framing, grouped options, tradeoffs and risks, a recommended direction when appropriate, and next questions or experiments.

## Permission Contract

Uses the same [bundled permissions as `ask`](ask-agent.md#permission-contract).

## Non-Obvious Constraints

- Keep this agent ideation-oriented. Do not add file-write permissions or implementation instructions without a product decision.
- Keep speculative ideas clearly separate from established repository behavior.
