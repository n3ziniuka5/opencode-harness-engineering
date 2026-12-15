# Acceptance Criteria

## Repository-Level Done Rules

- The top-level `AGENTS.md` stays short and points to `README.md`, `ARCHITECTURE.md`, and `docs/index.md`.
- Durable product, feature, architecture, engineering, quality, operational, and reference knowledge lives under `docs/`.
- Behavior changes update relevant Markdown docs when they affect user-visible behavior, package contracts, architecture, operating rules, or quality posture.
- Follow the [testing strategy](../engineering/testing-strategy.md) for executable behavior, bug fixes, and documentation or prompt changes.
- `pnpm run check` passes before handoff when dependencies are installed.

## Plugin Product Rules

- The package exports an OpenCode server plugin with id `n3ziniuka5.opencode-harness-engineering`.
- The npm package exposes `.` and `./server` to the built plugin entrypoint.
- The plugin configures `explore` as a read-only discovery subagent, `ask` as an evidence-backed answer agent, `brainstorm` as an option-generation agent, and `draft` as the human-reviewed planning agent, including explicit GPT-6 model and `high` variant values while omitting unsupported sampling parameters.
- The plugin removes native `plan` and nominates Auto as the default. An explicit `default_agent` takes precedence, and Draft remains directly selectable for plan-first work.
- [Auto](../features/opencode-plugin/auto-agent.md) waits at requested approval checkpoints, sends standalone operations directly to Build, and finishes each authorized slice before starting the next. It attempts cleanup at most once per confirmed implementation admission and follows the [delivery requirements](../features/opencode-plugin/auto-agent.md#deliver-an-authorized-slice).
- The plugin replaces native definitions for its bundled agents. OpenCode applies user agent and slash command overrides afterward.
- Plugin setup does not access the network or filesystem, run shell commands, or read the environment. Bundled permissions use the user's home directory to scope package-cache access.
- Plugin options are treated as untrusted input if future options are added.

## Documentation Scaffold Rules

- [`/init-harness-engineering`](../features/opencode-plugin/init-harness-engineering-command.md#behavior) preserves the parent session's agent and model.
- The scaffold command instructs agents to inspect real repository context before writing docs.
- Unknown or unsupported facts are documented as explicit `TODO:` markers, not invented claims.
- Legacy docs are migrated into the scaffold when useful and removed when they would become stale duplicates.
- Generated docs are only created when there is a clear source of truth and regeneration command.
