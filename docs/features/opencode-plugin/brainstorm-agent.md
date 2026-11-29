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
- Uses `high` reasoning with its [fixed model](../../../README.md#what-it-adds).
- Unsupported sampling parameters are absent because GPT-6 does not accept them at non-`none` reasoning effort.
- Color is `success`.
- Mode is `primary` so users can select it directly without surfacing it as a subagent.
- Registration assigns `config.agent.brainstorm` directly so this bundled config replaces a preexisting same-named agent entry while the plugin is loaded.
- The agent expands the option space, groups useful directions, names tradeoffs and risks, and recommends a starting point when enough context exists.
- The [shared discovery prompt](../../../src/agents/discovery.ts) delegates retrieval of facts, examples, and constraints to `explore`. `brainstorm` owns the options, tradeoffs, and recommendations. Discovery includes relevant engineering rules and tests when options involve code, planning, or verification.
- The agent must ask a focused question when the objective or constraints would materially change the option set.
- If the user confirms an idea and asks for implementation, the agent asks them to switch to `draft` for an implementation plan or `build` for code changes instead of implementing directly.
- Users must restart OpenCode after installing or upgrading the plugin before a running session sees changed agent definitions.

## Output Contracts

Responses provide concise framing, grouped options, tradeoffs and risks, a recommended direction when appropriate, and next questions or experiments.

## Permission Contract

- `edit` is explicitly denied.
- `question`, `skill`, `webfetch`, `websearch`, `glob`, `grep`, `read`, and `list` are explicitly allowed.
- `task.explore` is explicitly allowed for discovery delegation.
- No wildcard deny is configured, and non-edit tools that are not explicitly allowed are left unset so OpenCode can apply its default ask behavior.

## Non-Obvious Constraints

- Keep this agent ideation-oriented. Do not add file-write permissions or implementation instructions without a product decision.
- Keep speculative ideas clearly separate from established repository behavior.
