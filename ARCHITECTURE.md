# Architecture

This package is a TypeScript OpenCode server plugin published as `@n3ziniuka5/opencode-harness-engineering`. It uses pnpm for reproducible local development and emits ESM JavaScript into `dist/`.

See `docs/architecture/index.md` for detailed boundaries, dependency rules, API contracts, data-model notes, and ADRs.

## Package Shape

- `src/index.ts` default-exports an OpenCode v1 plugin module: `{ id, server }`.
- The plugin id is `n3ziniuka5.opencode-harness-engineering`.
- `package.json` exposes both `.` and `./server` to `dist/index.js`.
- OpenCode npm plugin loading prefers `exports["./server"]` for server plugins.
- `main` remains pointed at `dist/index.js` as a fallback for loaders that inspect package main.
- The server plugin registers bundled OpenCode agents and commands through the `config` hook by mutating `config.agent` and `config.command` before OpenCode resolves them; the same hook sets global config defaults.

## Runtime Boundary

- The plugin imports only `@opencode-ai/plugin` at runtime.
- The server function returns OpenCode hooks and bundled agent/command configuration.
- Agent definitions should keep prompts and static config in `src/agents/` once the prompt is large enough to obscure the plugin entrypoint.
- Command definitions should keep prompts and static config in `src/commands/` once the prompt is large enough to obscure the plugin entrypoint.
- Plugin options are treated as untrusted input and normalized before use.

## Key Flows

- Local OpenCode loading uses `opencode.json`, which points to `./src/index.ts`.
- Package consumers load the built package through `exports["./server"]`, which resolves to `dist/index.js`.
- During plugin initialization, OpenCode calls `server(input, options)`, and the returned hooks expose the config mutation hook.
- The config hook replaces same-named bundled agent entries and preserves user-defined commands. See the [agent contract](docs/architecture/api-contracts.md#agent-contract) for defaults and native agent overrides.

## Source Layout

- `src/index.ts`: plugin entrypoint, hook wiring, and exports.
- `src/agents/ask.ts`: `ask` primary answer agent prompt, model, permissions, and OpenCode agent config.
- `src/agents/brainstorm.ts`: `brainstorm` primary ideation agent prompt, model, permissions, and OpenCode agent config.
- `src/agents/discovery.ts`: shared discovery prompt section used by `ask`, `brainstorm`, `draft`, and `/docs-cleanup`.
- `src/agents/explore.ts`: `explore` subagent prompt, model, read-only permissions, and OpenCode agent config.
- `src/agents/draft.ts`: `draft` agent prompt and OpenCode agent config.
- `src/commands/init-harness-engineering.ts`: `/init-harness-engineering` command prompt and OpenCode command config.
- `src/commands/docs-cleanup.ts`: `/docs-cleanup` command prompt, OpenCode command config, and pre-dispatch mode validation.
- `test/`: executable plugin contract tests.
- `scripts/`: repository guardrails that agents and CI can run.
- `docs/`: durable project knowledge and harness-engineering operating docs.

## Bundled Agents

- `explore` retrieves and cites evidence without editing or making recommendations.
- `ask` answers from evidence, `brainstorm` develops options and tradeoffs, and `draft` writes plans for human review. The primary agent owns interpretation and decisions when it delegates retrieval to `explore`.
- `draft` is the default agent and can edit only dated active plans. The plugin disables native `plan` to avoid its plan-mode reminders and preserves native `build` configuration except for its color.

See the [agent feature docs](docs/features/opencode-plugin/index.md) and [security posture](docs/engineering/security.md#current-posture) for behavior and permissions.

## Bundled Commands

- `/init-harness-engineering` asks the active agent to create or update the Markdown documentation scaffold.
- `/docs-cleanup` runs on native `build`, which uses `explore` to discover Git scope and documentation guidance at invocation time. The plugin validates the mode before model dispatch; discovery, scope selection, and editing are prompt-driven.

## Growth Path

Future bundled agents should keep a predictable shape:

- Keep bundled agent definitions under `src/agents/` when their prompt or config is too large for the plugin entrypoint.
- Check the selected provider model's parameter constraints before adding agent config fields; GPT-6 agents at non-`none` reasoning effort must omit unsupported sampling parameters.
- Keep bundled command definitions under `src/commands/` when their prompt or config is too large for the plugin entrypoint.
- Add tools under `src/tools/` when a tool grows large enough to obscure the plugin entrypoint.
- Add harness or validation scripts under `scripts/` and wire them into `pnpm run check`.
- Promote repeated review feedback into docs first, then into mechanical checks when the rule is stable.
