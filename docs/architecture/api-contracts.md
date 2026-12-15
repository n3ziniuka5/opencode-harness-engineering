# API Contracts

## NPM Package Contract

Source of truth: `package.json`.

The package name is `@n3ziniuka5/opencode-harness-engineering`. It is ESM (`type: module`). Both `.` and `./server` resolve to `dist/index.js` with declarations at `dist/index.d.ts`. `main` points to the same server module for loaders that use it as a fallback. `./tui` resolves to `dist/tui.jsx` and `dist/tui.d.ts`. See the [OpenCode loader reference](../references/opencode-plugin-reference.md#sdk-and-host) for host resolution and terminal discovery.

## OpenCode Plugin Contract

Source of truth: `src/index.ts`.

Plugin `2.x` targets OpenCode `>=2.4.2 <3`; use the published plugin `1.x` line on OpenCode v1. The default export is `Plugin.define({ id, setup })` with id `n3ziniuka5.opencode-harness-engineering`. Setup registers agent and command transforms. The v1 `server` and registration helper exports are removed. Named agent and command content exports remain; agent `*_CONFIG` values now use v2 fields (`system`, `model` reference, and ordered `permissions`).

## Agent Contract

Source of truth: `src/index.ts` and `src/agents/`. See the [agent feature docs](../features/opencode-plugin/index.md) for behavior and the README for the [preferred models and variant](../../README.md#what-it-adds).

[`explore`](../features/opencode-plugin/explore-agent.md) is a read-only subagent. It returns source matches, limitations, and a scope handoff where needed; the caller owns analysis and judgment. Registration replaces OpenCode's native `explore` where present.

Both server entrypoints export `AUTO_AGENT_NAME`, `AUTO_AGENT_DESCRIPTION`, `AUTO_AGENT_PROMPT`, and `AUTO_AGENT_CONFIG`.

[`ask`](../features/opencode-plugin/ask-agent.md) and [`brainstorm`](../features/opencode-plugin/brainstorm-agent.md) are directly selectable and delegable (`mode: all`). See the [permission defaults](../engineering/security.md#current-posture).

[`draft`](../features/opencode-plugin/draft-agent.md) is the planning agent with an orange color. Plans distinguish documentation governance to read first from candidate files to evaluate. Deprecated `PLAN_AGENT_NAME`, `PLAN_AGENT_DESCRIPTION`, and `PLAN_AGENT_CONFIG` remain aliases of the corresponding `DRAFT_AGENT_*` exports. Use `DRAFT_AGENT_PROMPT`; `PLAN_AGENT_PROMPT` is not exported.

The transform removes native `plan`, nominates `auto`, and places `auto` and `draft` at the front of the registry. OpenCode promotes the effective default ahead of that order. The transform sets native `build` to mode `all`, supplies a blue color and `openai/gpt-6.2-sol#high` preference, and appends discovery and test-selection guidance to `build.instructions`. Bundled cleanup and repair prompts supply their own discovery procedure. For a `{ selected, unselected }` pair, only `selected` changes. Build retains its native system prompt and permissions.

Config-backed `agents` fields, permissions, and `default_agent` apply afterward. OpenCode owns delegation depth (`experimental.subagent_depth`, default `1`), including explicit values such as `0`.

## Command Contract

Source of truth: `src/commands/` and the [command feature docs](../features/opencode-plugin/index.md). OpenCode applies `commands` entries and local command Markdown after bundled registrations, so a same-name command overrides the bundled executor.

`/init-harness-engineering` inserts raw user focus literally at `$ARGUMENTS` and submits to the current session.

The cleanup executors trim input and validate it against the [shared mode rules](../features/opencode-plugin/deslop-command.md#select-a-scope). Invalid input yields `Usage: /<command> [uncommitted|branch|full]` before any session calls.

Once the scope is resolved, the executor admits the first child prompt before returning. Each linked `build` child uses the [shared cleanup model](../features/opencode-plugin/deslop-command.md#follow-progress-and-review). The executor forwards attachments and delivery and ends the prompt with the resolved mode line. [Auto's automatic cleanup](../features/opencode-plugin/auto-agent.md#follow-implementation-and-cleanup) calls the runner directly, outside slash-command resolution.

The runner does not pass Auto's implementation path or admission identity to cleanup or repair.

To advance, the runner requires a successful terminal outcome and the final Build reply ending in the plain-text marker `Deslop result: completed`, both from the latest recorded execution of the admitted prompt. Cancellation requires a recorded interruption.

The idle hook can fire before the terminal outcome is recorded. Terminal notifications prompt a fresh read of persisted evidence. A new execution during confirmation requires another [writer settlement](adr/2026-12-10-cleanup-writer-settlement.md) check. After settlement, result confirmation has a five-second window for manual passes and a two-second window for automatic passes. Late evidence cannot change a closed run's result.

Both server entrypoints export the `DESLOP_DOCS_COMMAND_*`, `DESLOP_TESTS_COMMAND_*`, and `DESLOP_COMPLEXITY_COMMAND_*` name, description, template, and config constants. The exported `*_TEMPLATE` and `*_CONFIG.template` values are strings with conditional scope instructions keyed to the final mode line. The old `DOCS_CLEANUP_COMMAND_*` and `TESTS_CLEANUP_COMMAND_*` export names remain aliases; they do not register additional slash commands.

## Deslop Progress RPC

Source of truth: [`src/deslop-progress-rpc.ts`](../../src/deslop-progress-rpc.ts).

`n3ziniuka5.opencode-harness-engineering.deslop` is scoped to the OpenCode location. `getProgress({ sessionID })` returns `{ snapshot: null }` when there is no recorded run, or `{ snapshot: { sessionID, command, scope, passes } }` for the latest run. `scope` has status `resolving`, `resolved` with its mode, or `blocked` with a reason. The ordered `passes` carry command names and status (`pending`, `running`, `succeeded`, `failed`, `cancelled`, or `skipped`). Reasons are fixed codes. The live `changed` event carries only `{ sessionID }` and tells clients to read the current snapshot.

## Local Development Config Contract

Source of truth: `opencode.json`.

Run `pnpm run build` before starting OpenCode in the checkout. `plugins: ["./"]` loads the built package directory without plugin options.

## Documentation Scaffold Contract

Source of truth: `src/commands/init-harness-engineering.ts`, this `docs/` scaffold, and `scripts/check-docs.ts` for this repository.

The scaffold requires concise index tables for documentation directories, top-level `AGENTS.md` rules for [task-start docs discovery and documentation edit preflight](../features/opencode-plugin/init-harness-engineering-command.md#scaffold-contract), execution-plan lifecycle rules without child plan indexes, and generated documentation headers when generated references are created. Relevant sibling repository maps belong in optional `docs/references/sibling-repositories.md`; sibling relationships that define contracts, runtime/package boundaries, or feature behavior are still documented in the matching architecture or feature docs.
