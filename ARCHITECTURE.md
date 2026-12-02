# Architecture

This package is a TypeScript OpenCode plugin published as `@n3ziniuka5/opencode-harness-engineering`. It uses pnpm for reproducible local development and emits ESM JavaScript and JSX into `dist/`.

See the [architecture docs](docs/architecture/index.md) for detailed boundaries, dependency rules, API contracts, data-model notes, and ADRs.

## Package Shape

- `src/index.ts` default-exports an OpenCode v2 `Plugin.define({ id, setup })` definition.
- The plugin id is `n3ziniuka5.opencode-harness-engineering`.
- The package has a server entrypoint and a companion terminal entrypoint. See the [package contract](docs/architecture/api-contracts.md#npm-package-contract) for export paths.

## Runtime Boundary

- The server owns cleanup execution and progress. The terminal entrypoint displays progress when a terminal client is connected. See the [runtime boundary](docs/architecture/boundaries.md#runtime-boundary).
- Setup does not access the worktree, network, or shell.
- Agent definitions should keep prompts and static config in `src/agents/` once the prompt is large enough to obscure the plugin entrypoint.
- Command definitions should keep prompts and static config in `src/commands/` once the prompt is large enough to obscure the plugin entrypoint.
- Plugin options are treated as untrusted input and normalized before use.

## Key Flows

- Local OpenCode loading uses `opencode.json`, which points to the built package directory with `./`.
- The transforms replace bundled definitions and register command executors. The [plugin contracts](docs/architecture/api-contracts.md) describe defaults, precedence, and dispatch.
- [Auto's handoff](docs/architecture/boundaries.md#agent-boundary) spans the routing model, native subagents, and server-side cleanup.

## Source Layout

- `src/index.ts`: plugin entrypoint, transform registration, and exports.
- `src/tui.tsx`, `src/deslop-progress-rpc.ts`: right-sidebar contribution and its shared progress contract.
- `src/agents/auto.ts`, `src/agents/auto-run.ts`: Auto routing prompt, initial Build confirmation, and automatic cleanup handoff.
- `src/agents/ask.ts`: `ask` answer agent prompt, model, permissions, and OpenCode agent config.
- `src/agents/brainstorm.ts`: `brainstorm` ideation agent prompt, model, permissions, and OpenCode agent config.
- `src/agents/discovery.ts`: shared discovery prompt section used by `ask`, `brainstorm`, `build`, `draft`, and the cleanup commands.
- `src/agents/explore.ts`: `explore` subagent prompt, model, read-only permissions, and OpenCode agent config.
- `src/agents/draft.ts`: `draft` agent prompt and OpenCode agent config.
- `src/commands/init-harness-engineering.ts`: scaffold prompt and literal argument handling.
- `src/commands/deslop*.ts`: shared cleanup dispatch, Git mode selection, sequential execution, and domain-specific prompts.
- `test/`: executable plugin contract tests.
- `scripts/`: repository guardrails that agents and CI can run.
- `docs/`: durable project knowledge and harness-engineering operating docs.

## Bundled Agents

- `explore` retrieves and cites evidence without editing or making recommendations.
- `ask` answers from evidence, `brainstorm` develops options and tradeoffs, and `draft` writes plans for human review. The primary agent owns interpretation and decisions when it delegates retrieval to `explore`.
- `auto` is the bundled default. `draft` can edit dated active plans without approval. The plugin removes native `plan`.
- The agent transform gives native `build` a default color and model, makes it selectable and delegable, and adds discovery and test-selection guidance to its active instructions. OpenCode supplies the base system prompt and enforces delegation permissions and depth.

See the [agent feature docs](docs/features/opencode-plugin/index.md) and [security posture](docs/engineering/security.md#current-posture) for behavior and permissions.

## Bundled Commands

- `/init-harness-engineering` asks the active agent to create or update the Markdown documentation scaffold.
- [`/deslop`](docs/features/opencode-plugin/deslop-command.md) runs the bundled cleanup passes. Each pass can also run on its own.

## Growth Path

Future bundled agents should keep a predictable shape:

- Keep bundled agent definitions under `src/agents/` when their prompt or config is too large for the plugin entrypoint.
- Check the selected provider model's parameter constraints before adding agent config fields; GPT-6 agents at non-`none` reasoning effort must omit unsupported sampling parameters.
- Keep bundled command definitions under `src/commands/` when their prompt or config is too large for the plugin entrypoint.
- Add tools under `src/tools/` when a tool grows large enough to obscure the plugin entrypoint.
- Add harness or validation scripts under `scripts/` and wire them into `pnpm run check`.
- Promote repeated review feedback into docs first, then into mechanical checks when the rule is stable.
