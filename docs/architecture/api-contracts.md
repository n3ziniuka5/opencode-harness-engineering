# API Contracts

## NPM Package Contract

Source of truth: `package.json`.

The package name is `@n3ziniuka5/opencode-harness-engineering`. It is ESM (`type: module`) and exposes TypeScript declarations plus JavaScript output from `dist/`. The public exports are `.` and `./server`, both resolving to `dist/index.js` with declarations at `dist/index.d.ts`. The package publishes publicly to npm with `publishConfig.access: "public"`.

## OpenCode Plugin Contract

Source of truth: `src/index.ts`.

Plugin `2.x` targets OpenCode `>=2.4.2 <3`; use the published plugin `1.x` line on OpenCode v1. The default export is `Plugin.define({ id, setup })` with id `n3ziniuka5.opencode-harness-engineering`. Setup registers agent and command transforms. The v1 `server` and registration helper exports are removed. Named agent and command content exports remain; agent `*_CONFIG` values now use v2 fields (`system`, `model` reference, and ordered `permissions`).

## Agent Contract

Source of truth: `src/agents/` and the [agent feature docs](../features/opencode-plugin/index.md). See the README for the [preferred models and variant](../../README.md#what-it-adds).

[`explore`](../features/opencode-plugin/explore-agent.md) is a read-only subagent. It returns source matches, limitations, and a scope handoff where needed; the caller owns analysis and judgment. Registration replaces OpenCode's native `explore` where present.

[`ask`](../features/opencode-plugin/ask-agent.md) is a primary answer agent with a purple color. Its permissions allow retrieval and `explore` delegation, and ask for edits, other delegation, and unspecified actions.

[`brainstorm`](../features/opencode-plugin/brainstorm-agent.md) is a primary ideation agent with a green color and the same permissions as `ask`.

[`draft`](../features/opencode-plugin/draft-agent.md) is the planning agent with an orange color. Plans distinguish documentation governance to read first from candidate files to evaluate. Deprecated `PLAN_AGENT_NAME`, `PLAN_AGENT_DESCRIPTION`, and `PLAN_AGENT_CONFIG` remain aliases of the corresponding `DRAFT_AGENT_*` exports. Use `DRAFT_AGENT_PROMPT`; `PLAN_AGENT_PROMPT` is not exported.

The transform removes native `plan`, nominates `draft` as the default, and supplies a blue `build` color without altering other `build` settings. Config-backed `agents` fields, permissions, and `default_agent` apply afterward. OpenCode owns delegation depth (`experimental.subagent_depth`, default `1`), including explicit values such as `0`.

## Command Contract

Source of truth: `src/commands/` and the [command feature docs](../features/opencode-plugin/index.md). OpenCode applies `commands` entries and local command Markdown after bundled registrations, so a same-name command overrides the bundled executor.

`/init-harness-engineering` inserts raw user focus literally at `$ARGUMENTS` and inherits the session agent and model.

`/docs-cleanup [uncommitted|branch|full]` accepts a blank argument for automatic mode. Invalid input yields `Usage: /docs-cleanup [uncommitted|branch|full]` before switching agents or submitting a prompt. Valid input selects `build` for the session and submits the template with one normalized mode line, retaining the selected model. Both executors forward command attachments and delivery without evaluating shell syntax.

## Local Development Config Contract

Source of truth: `opencode.json`.

Run `pnpm run build` before starting OpenCode in the checkout. `plugins: ["./"]` loads the built package directory without plugin options.

## Documentation Scaffold Contract

Source of truth: `src/commands/init-harness-engineering.ts`, this `docs/` scaffold, and `scripts/check-docs.ts` for this repository.

The scaffold requires concise index tables for documentation directories, a top-level `AGENTS.md` documentation preflight rule, execution-plan lifecycle rules without child plan indexes, and generated documentation headers when generated references are created. Relevant sibling repository maps belong in optional `docs/references/sibling-repositories.md`; sibling relationships that define contracts, runtime/package boundaries, or feature behavior are still documented in the matching architecture or feature docs.
