# OpenCode Plugin Reference

## SDK and host

The plugin uses the Promise SDK published as `@opencode/plugin@2.4.2`. See the [v2 migration guide](https://opencode.ai/docs/build/plugins/migrate-v1/), [SDK definition](https://github.com/anomalyco/opencode/blob/v2.4.2/packages/plugin/src/promise/plugin.ts), and [config schema](https://opencode.ai/config.json).

OpenCode v2.4.2 resolves `exports["./server"]` before the root export when loading a package directory. Local entries under `plugins` point to a built directory such as `./`; bare `.` is interpreted as a package spec. See the [local setup instructions](../../README.md#developing-this-repository).

The [terminal loader](https://github.com/anomalyco/opencode/blob/v2.4.2/packages/tui/src/plugin/context.tsx) discovers `./tui` from the server plugin inventory. The [TUI slot API](https://opencode.ai/docs/build/plugins/cli/#slots) provides a reactive session ID for `sidebar.content`; [RPC events](https://opencode.ai/docs/build/plugins/rpc/#subscribe) are live-only, so a client reads a snapshot on connection and invalidation.

## Transform precedence

The [plugin supervisor](https://github.com/anomalyco/opencode/blob/v2.4.2/packages/core/src/plugin/supervisor.ts) and [internal plugin ordering](https://github.com/anomalyco/opencode/blob/v2.4.2/packages/core/src/plugin/internal.ts) put external transforms after native agents and commands, but before config-backed transforms. `agent.update` creates a missing agent from host defaults. `command.add` replaces a definition of the same name. The host owns the transform lifecycle and has no public root config mutation hook.

The first entry returned by the agent inventory is the effective default. The TUI keeps this order after filtering out hidden or subagent-only entries. The [native subagent tool](https://github.com/anomalyco/opencode/blob/v2.4.2/packages/core/src/tool/plugin/subagent.ts) rejects `primary` targets and validates an explicit chat model and variant on both fresh and resumed children. The [depth check](https://github.com/anomalyco/opencode/blob/v2.4.2/packages/core/src/session/subagent-depth.ts) defaults to `1` when `experimental.subagent_depth` is absent. The [permission wildcard matcher](https://github.com/anomalyco/opencode/blob/v2.4.2/packages/core/src/util/wildcard.ts) matches `*` and `?` across `/`, so the filename allow rule needs a subsequent rule that restores approval for nested paths.

## Command execution

The [command definition](https://github.com/anomalyco/opencode/blob/v2.4.2/packages/plugin/src/promise/command.ts) receives raw text and attachments in `prompt`, plus `sessionID` and `delivery`. The executor submits prepared input with `ctx.session.prompt`. Use `ctx.session.switchAgent` when a command should persistently change the session agent. See the [package contracts](../architecture/api-contracts.md#command-contract) for bundled dispatch behavior.

On v2.4.2 a session can go idle before background subagents report back. Cleanup uses the SDK's [idle hook](https://github.com/anomalyco/opencode/blob/v2.4.2/packages/plugin/src/promise/session.ts) to wait for owned passes' direct delegates, allowing native reports to resume the same drain.

The native tool adds a fixed prefix to a fresh child prompt before prompt admission. Its immediate `running` result identifies the child but says nothing about completion. The [completion notice](https://github.com/anomalyco/opencode/blob/v2.4.2/packages/core/src/session/subagent-completion.ts) is a synthetic parent message with child ID and state in metadata. The parent can wake on this notice after the host records the child's outcome.
