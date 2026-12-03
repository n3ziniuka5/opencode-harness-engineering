# OpenCode Agents for Harness Engineering

This OpenCode plugin routes requests through specialist agents and takes clear implementation requests from planning through cleanup. It also provides commands to set up documentation, consolidate test coverage, and simplify code.

## What It Adds

**Use Auto by default.** Describe what you want and Auto will choose the right specialist.

| Agent | Use it for | Preferred model |
| ----- | ---------- | ----------- |
| [`auto`](docs/features/opencode-plugin/auto-agent.md) | Delegate to Ask, Brainstorm, Draft, or Build and coordinate the result. | `openai/gpt-6.2-astra` |
| `draft` | Writing implementation plans for human review in `docs/exec-plans/active/`. | `openai/gpt-6.2-sol` |
| `ask` | Concise, evidence-backed answers and reviews. | `openai/gpt-6.2-sol` |
| `brainstorm` | Weighing practical options and tradeoffs before implementation. | `openai/gpt-6.2-sol` |
| `build` | Implement and verify changes with OpenCode's native Build agent. | `openai/gpt-6.2-sol` |
| `explore` | Read-only search across code, docs, and the web, with precise citations. | `openai/gpt-6-luna-fast` |

These preferences use the `high` reasoning variant. An explicit session selection overrides the standalone preference. See [Auto's model selection](docs/features/opencode-plugin/auto-agent.md#follow-implementation-and-cleanup) for delegated Build and cleanup.

## Harness-Engineering Posture

The plugin nudges repositories toward the practices described in OpenAI's [Harness engineering](https://openai.com/index/harness-engineering/) article:

- Short `AGENTS.md` maps that route agents to the right durable context.
- Durable documentation as the system of record for product, architecture, engineering rules, and operational knowledge.
- Agent-legible architecture and engineering boundaries that are explicit enough for future agents to follow.
- Agent instructions that scan existing repository documentation before making repo-specific claims or plans, giving agents the best chance to conform to project rules and source-of-truth docs.
- Verifiable feedback loops through tests, scripts, docs checks, and other fast validation commands.

## Install From npm

For OpenCode `>=2.4.2 <3`, use the plugin's `2.x` line. Add the plugin under `plugins` in `~/.config/opencode/opencode.json` and set `experimental.subagent_depth` to `3` for [Auto's nested delegation](#configure-subagent-depth). Keep your existing value if it is higher than `3`.

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["@n3ziniuka5/opencode-harness-engineering@2.x"],
  "experimental": {
    "subagent_depth": 3
  }
}
```

When upgrading, remove the old entry for this package from `plugin` and add the new one to `plugins`. Keep the rest of your configuration.

For OpenCode v1, use the previous plugin major under the singular `plugin` key:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugin": ["@n3ziniuka5/opencode-harness-engineering@1.x"]
}
```

On OpenCode v1, restart OpenCode after updating `plugin`.

## Using the Plugin

### Choose an agent

When Auto is the default, the agent cycle starts with teal Auto, then Draft. Set `"default_agent": "draft"` to start with Draft instead. The plugin removes native `plan`; replace a stale `default_agent: "plan"` with your preferred agent.

See [how to ask Auto to plan or implement a change](docs/features/opencode-plugin/auto-agent.md#route-a-request).

You can still select Ask, Brainstorm, Draft, or Build directly. Native Build keeps its system prompt and permissions.

### Set up repository documentation

Run [`/init-harness-engineering`](docs/features/opencode-plugin/init-harness-engineering-command.md) in the target repository to create or update a documentation scaffold. Add optional focus text to tell the agent what to emphasize.

Keep the documentation under the repository's `docs/` directory. You can customize its structure and style as long as agents have a way to find the context they need, such as through `index.md` files.

### Run all cleanup passes

See [automatic cleanup in Auto](docs/features/opencode-plugin/auto-agent.md#follow-implementation-and-cleanup) for when cleanup runs on its own and what it includes.

To run cleanup yourself, use `/deslop [uncommitted|branch|full]` in a Git worktree. It cleans up tests, implementation, and docs in that order. The terminal's right sidebar shows progress. Review the unstaged edits and child reports when the run finishes. See the [`/deslop` reference](docs/features/opencode-plugin/deslop-command.md) for mode selection, permissions, and cancellation.

You can also run one pass on its own:

- [`/deslop-tests`](docs/features/opencode-plugin/deslop-tests-command.md) consolidates test coverage while preserving distinct application behavior.
- [`/deslop-complexity`](docs/features/opencode-plugin/deslop-complexity-command.md) simplifies implementation while preserving observable behavior and external contracts.
- [`/deslop-docs`](docs/features/opencode-plugin/deslop-docs-command.md) consolidates authored documentation and prunes redundant content.

### Configure subagent depth

Set `experimental.subagent_depth` to `3` in your OpenCode config. Auto delegates to a specialist like Draft or Build, which can then delegate research to Explore. A depth of `2` covers that typical chain; `3` leaves room for future workflows.

OpenCode v2 defaults to `1`, and the plugin cannot change this setting for you. A depth of `0` disables tool-based subagent delegation. Agent permissions still apply independently.

## Model and Prompt Defaults

All bundled agents prefer OpenAI models. Use OpenCode's `agents` config to override bundled fields, including model, system prompt, color, or permission rules. The plugin doesn't rewrite your configuration.

Agent configs omit sampling parameters that GPT-6 does not support at non-`none` effort.

The prompts are reviewed against OpenAI's public GPT-6 prompting guidance. Broader prompt changes should follow evaluations or observed failures.

Use OpenCode's normal OpenAI authentication with access to the [models listed above](#what-it-adds). The plugin does not fall back when a configured model is unavailable.

## Developing This Repository

Requirements:

- Node.js `>=22`
- pnpm `10.33.2`
- OpenCode `>=2.4.2 <3`

Core contributor commands:

```sh
pnpm install --frozen-lockfile
pnpm run check
pnpm run build
```

Build before starting OpenCode from the checkout. The checked-in `opencode.json` uses `"plugins": ["./"]` to load the built package directory.

Targeted checks while iterating:

- `pnpm run typecheck`
- `pnpm run test`
- `pnpm run docs:check`
- `pnpm run format:check`

## Releases

The npm package is `@n3ziniuka5/opencode-harness-engineering`, and the exported OpenCode plugin id is `n3ziniuka5.opencode-harness-engineering`.

Release Please creates version and changelog PRs from Conventional Commits. After a release PR is merged, the published GitHub release triggers npm publishing through GitHub Actions OIDC and npm Trusted Publishing. The publish workflow does not use `NPM_TOKEN`.

See the [release process](docs/engineering/release-process.md) for setup and operating details.
