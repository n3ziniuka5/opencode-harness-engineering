# Boundaries

## Package Boundary

The [package contract](api-contracts.md#npm-package-contract) exposes separate server and terminal entrypoints. The server can execute all commands without a terminal client.

## Runtime Boundary

Server setup registers the bundled transforms, runtime hooks, and progress RPC without performing local I/O. The server owns run state; the terminal client reads progress through the [location-scoped RPC](api-contracts.md#deslop-progress-rpc).

## Agent Boundary

Each module under `src/agents/` owns its agent's prompt and static config. `src/agents/discovery.ts` owns the shared guidance for delegation and skill priority. `src/index.ts` owns registration, defaults, and native agent overrides; see the [agent contract](api-contracts.md#agent-contract).

Auto interprets intent and sequences authorized implementation and delivery. The server owns [automatic cleanup admission](adr/2026-12-10-per-admission-auto-cleanup.md) and [writer sequencing](adr/2026-12-10-cleanup-writer-settlement.md). OpenCode owns specialist sessions, native permissions and depth, questions, and report delivery.

## Command Boundary

Bundled command prompts and executors live under `src/commands/`. The server owns mode selection and child scheduling. Stack-base lookup, candidate scans, and edits stay in the passes' permissioned tools. `src/commands/session.ts` isolates OpenCode's experimental idle and wait behavior. OpenCode resolves local overrides and owns child links, delivery, and reports.

## Tool Boundary

No bundled tools currently exist. Move future larger tools under `src/tools/` when they would obscure the entrypoint.

## Validation Boundary

Executable plugin contract tests live under `test/`. Repository guardrail scripts live under `scripts/` and should be wired into `pnpm run check` when they protect durable behavior.

## Documentation Boundary

`AGENTS.md` is only a short map. Durable product, feature, architecture, engineering, quality, runbook, generated, and reference knowledge belongs under `docs/`.
