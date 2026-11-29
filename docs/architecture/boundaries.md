# Boundaries

## Package Boundary

The package is an OpenCode server plugin bundle published to npm as `@n3ziniuka5/opencode-harness-engineering`. `package.json` exposes the built ESM entrypoint through both `.` and `./server`, with TypeScript declarations in `dist/index.d.ts`.

## Runtime Boundary

`src/index.ts` is the runtime entrypoint. Setup registers the bundled agent and command transforms and performs no filesystem, shell, network, or environment side effects.

## Agent Boundary

Each module under `src/agents/` owns its agent's prompt and static config. `src/agents/discovery.ts` owns the shared guidance for delegation and skill priority. `src/index.ts` owns registration, defaults, and native agent overrides; see the [agent contract](api-contracts.md#agent-contract).

## Command Boundary

Bundled command prompts and executors live under `src/commands/`. The cleanup commands share mode validation, background child creation through the session SDK, and Git scoping instructions. Each command owns its candidate inventory and editing rules. OpenCode resolves local overrides and handles prompt delivery and child reports. Git discovery and editing are prompt-driven through OpenCode's permissioned tools.

## Tool Boundary

No bundled tools currently exist. Move future larger tools under `src/tools/` when they would obscure the entrypoint.

## Validation Boundary

Executable plugin contract tests live under `test/`. Repository guardrail scripts live under `scripts/` and should be wired into `pnpm run check` when they protect durable behavior.

## Documentation Boundary

`AGENTS.md` is only a short map. Durable product, feature, architecture, engineering, quality, runbook, generated, and reference knowledge belongs under `docs/`.
