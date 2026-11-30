# API Contracts

## NPM Package Contract

Source of truth: `package.json`.

The package name is `@n3ziniuka5/opencode-harness-engineering`. It is ESM (`type: module`) and exposes TypeScript declarations plus JavaScript output from `dist/`. The public exports are `.` and `./server`, both resolving to `dist/index.js` with declarations at `dist/index.d.ts`. The package publishes publicly to npm with `publishConfig.access: "public"`.

## OpenCode Plugin Contract

Source of truth: `src/index.ts`.

Plugin `2.x` targets OpenCode `>=2.4.2 <3`; use the published plugin `1.x` line on OpenCode v1. The default export is `Plugin.define({ id, setup })` with id `n3ziniuka5.opencode-harness-engineering`. Setup registers agent and command transforms. The v1 `server` and registration helper exports are removed. Named agent and command content exports remain; agent `*_CONFIG` values now use v2 fields (`system`, `model` reference, and ordered `permissions`).

## Agent Contract

Source of truth: `src/index.ts` and `src/agents/`. See the [agent feature docs](../features/opencode-plugin/index.md) for behavior and the README for the [preferred models and variant](../../README.md#what-it-adds).

[`explore`](../features/opencode-plugin/explore-agent.md) is a read-only subagent. It returns source matches, limitations, and a scope handoff where needed; the caller owns analysis and judgment. Registration replaces OpenCode's native `explore` where present.

[`ask`](../features/opencode-plugin/ask-agent.md) is a primary answer agent with a purple color. Its permissions allow retrieval and `explore` delegation, and ask for edits, other delegation, and unspecified actions.

[`brainstorm`](../features/opencode-plugin/brainstorm-agent.md) is a primary ideation agent with a green color and the same permissions as `ask`.

[`draft`](../features/opencode-plugin/draft-agent.md) is the planning agent with an orange color. Plans distinguish documentation governance to read first from candidate files to evaluate. Deprecated `PLAN_AGENT_NAME`, `PLAN_AGENT_DESCRIPTION`, and `PLAN_AGENT_CONFIG` remain aliases of the corresponding `DRAFT_AGENT_*` exports. Use `DRAFT_AGENT_PROMPT`; `PLAN_AGENT_PROMPT` is not exported.

The transform removes native `plan` and nominates `draft` as the default. It supplies a blue `build` color and appends discovery and test-selection guidance to `build.instructions`, with a blank line after any existing active text. For a `{ selected, unselected }` pair, only `selected` changes. The transform leaves `build.system`, model, mode, and permissions intact.

Config-backed `agents` fields, permissions, and `default_agent` apply afterward. OpenCode owns delegation depth (`experimental.subagent_depth`, default `1`), including explicit values such as `0`.

## Command Contract

Source of truth: `src/commands/` and the [command feature docs](../features/opencode-plugin/index.md). OpenCode applies `commands` entries and local command Markdown after bundled registrations, so a same-name command overrides the bundled executor.

`/init-harness-engineering` inserts raw user focus literally at `$ARGUMENTS` and inherits the session agent and model.

`/deslop-docs`, `/deslop-tests`, and `/deslop-complexity` trim arguments and accept `uncommitted`, `branch`, `full`, or blank input (normalized to `auto`). Invalid input, including explicit `auto`, yields `Usage: /<command> [uncommitted|branch|full]` before any session calls.

On valid input, the executor creates a linked `build` child with the parent's selected model and submits the template with one normalized final mode line (`Complexity cleanup mode: <mode>` for `/deslop-complexity`). It forwards attachments and delivery without evaluating shell syntax. The parent keeps its agent, model, and conversation. OpenCode delivers the child's report, which follows shared [cleanup reporting requirements](../features/opencode-plugin/deslop-docs-command.md#permissions-and-review).

Both package entrypoints export the `DESLOP_DOCS_COMMAND_*`, `DESLOP_TESTS_COMMAND_*`, and `DESLOP_COMPLEXITY_COMMAND_*` name, description, template, and config constants. The old `DOCS_CLEANUP_COMMAND_*` and `TESTS_CLEANUP_COMMAND_*` export names remain aliases; they do not register additional slash commands.

## Local Development Config Contract

Source of truth: `opencode.json`.

Run `pnpm run build` before starting OpenCode in the checkout. `plugins: ["./"]` loads the built package directory without plugin options.

## Documentation Scaffold Contract

Source of truth: `src/commands/init-harness-engineering.ts`, this `docs/` scaffold, and `scripts/check-docs.ts` for this repository.

The scaffold requires concise index tables for documentation directories, top-level `AGENTS.md` rules for [task-start docs discovery and documentation edit preflight](../features/opencode-plugin/init-harness-engineering-command.md#scaffold-contract), execution-plan lifecycle rules without child plan indexes, and generated documentation headers when generated references are created. Relevant sibling repository maps belong in optional `docs/references/sibling-repositories.md`; sibling relationships that define contracts, runtime/package boundaries, or feature behavior are still documented in the matching architecture or feature docs.
