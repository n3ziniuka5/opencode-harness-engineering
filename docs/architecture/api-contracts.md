# API Contracts

## NPM Package Contract

Source of truth: `package.json`.

The package name is `@n3ziniuka5/opencode-harness-engineering`. It is ESM (`type: module`) and exposes TypeScript declarations plus JavaScript output from `dist/`. The public exports are `.` and `./server`, both resolving to `dist/index.js` with declarations at `dist/index.d.ts`. The package publishes publicly to npm with `publishConfig.access: "public"`.

## OpenCode Plugin Contract

Source of truth: `src/index.ts`.

The default export is a plugin module with explicit id `n3ziniuka5.opencode-harness-engineering` and a `server` function. The server returns the config and `command.execute.before` hooks.

## Agent Contract

Source of truth: `src/agents/explore.ts`, `src/agents/ask.ts`, `src/agents/brainstorm.ts`, `src/agents/draft.ts`, and the matching files under `docs/features/opencode-plugin/`. See the README for the [fixed model and variant of each agent](../../README.md#what-it-adds).

[`explore`](../features/opencode-plugin/explore-agent.md) is a read-only subagent. It returns source matches, limitations, and a scope handoff where needed; the caller owns analysis and judgment. Registration replaces OpenCode's native `explore` where present.

[`ask`](../features/opencode-plugin/ask-agent.md) is a primary answer agent with `color: "accent"`. It denies edits, allows only `explore` delegation, and leaves unspecified non-edit tools to OpenCode's default ask behavior.

[`brainstorm`](../features/opencode-plugin/brainstorm-agent.md) is a primary ideation agent with `color: "success"` and the same permissions as `ask`.

[`draft`](../features/opencode-plugin/draft-agent.md) is the planning agent with `color: "primary"`. Plans distinguish documentation governance to read first from candidate files to evaluate. Deprecated `PLAN_AGENT_NAME`, `PLAN_AGENT_DESCRIPTION`, and `PLAN_AGENT_CONFIG` remain aliases of the corresponding `DRAFT_AGENT_*` exports. Use `DRAFT_AGENT_PROMPT`; `PLAN_AGENT_PROMPT` is not exported.

While loaded, the plugin replaces same-named bundled `agent` entries, disables `plan` to avoid native plan-mode reminders, forces `default_agent: "draft"`, and preserves `build` config except for `color: "secondary"`. It defaults global `subagent_depth` to `3` only when unset, preserving configured values including `0` and leaving agent-level permissions unchanged. Restart OpenCode after installing or upgrading the plugin.

## Command Contract

Source of truth: `src/commands/` and the [command feature docs](../features/opencode-plugin/index.md). Bundled registrations preserve existing `config.command` entries with the same id.

`/init-harness-engineering` accepts user focus through `$ARGUMENTS` and leaves `agent`, `model`, and `subtask` unset.

`/docs-cleanup [uncommitted|branch|full]` selects `build` and leaves `model` and `subtask` unset. Its hook only prepares the bundled template: it replaces appended arguments with the normalized mode or rejects invalid input before model dispatch. A blank argument requests automatic selection. No other argument text or ref is accepted.

## Local Development Config Contract

Source of truth: `opencode.json`.

Local OpenCode usage loads `./src/index.ts` without plugin options.

## Documentation Scaffold Contract

Source of truth: `src/commands/init-harness-engineering.ts`, this `docs/` scaffold, and `scripts/check-docs.ts` for this repository.

The scaffold requires concise index tables for documentation directories, a top-level `AGENTS.md` documentation preflight rule, execution-plan lifecycle rules without child plan indexes, and generated documentation headers when generated references are created. Relevant sibling repository maps belong in optional `docs/references/sibling-repositories.md`; sibling relationships that define contracts, runtime/package boundaries, or feature behavior are still documented in the matching architecture or feature docs.
