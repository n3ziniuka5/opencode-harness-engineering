# OpenCode Agents for Harness Engineering

This OpenCode server plugin adds agents for exploring, answering questions, brainstorming, and drafting implementation plans. It also provides commands to set up and compact repository documentation, consolidate test coverage, and simplify implementation code.

## What It Adds

| Agent | Use it for | Preferred model |
| ----- | ---------- | ----------- |
| `explore` | Read-only search across code, docs, and the web, with precise citations. | `openai/gpt-6-luna` |
| `ask` | Concise, evidence-backed answers and reviews. | `openai/gpt-6.2-sol` |
| `brainstorm` | Weighing practical options and tradeoffs before implementation. | `openai/gpt-6.2-sol` |
| `draft` | Writing implementation plans for human review in `docs/exec-plans/active/`. | `openai/gpt-6.2-sol` |

All four agents prefer the `high` reasoning variant. An explicitly selected session model takes precedence.

## Harness-Engineering Posture

The plugin nudges repositories toward the practices described in OpenAI's [Harness engineering](https://openai.com/index/harness-engineering/) article:

- Short `AGENTS.md` maps that route agents to the right durable context.
- Durable documentation as the system of record for product, architecture, engineering rules, and operational knowledge.
- Agent-legible architecture and engineering boundaries that are explicit enough for future agents to follow.
- Agent instructions that scan existing repository documentation before making repo-specific claims or plans, giving agents the best chance to conform to project rules and source-of-truth docs.
- Verifiable feedback loops through tests, scripts, docs checks, and other fast validation commands.

## Install From npm

For OpenCode `>=2.4.2 <3`, use the plugin's `2.x` line. Add the plugin under `plugins` in `~/.config/opencode/opencode.json` and set `experimental.subagent_depth` to `3` to enable nested delegation. Keep your existing value if it is higher than `3`.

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

The plugin removes native `plan` and nominates `draft` as the default. Your `default_agent` takes precedence. Remove a stale `default_agent: "plan"` to use `draft`; OpenCode can fall back to `build` when the configured agent is unavailable. You can switch to `ask` or `brainstorm` as you would with any primary agent.

Primary agents can delegate evidence retrieval to `explore` while retaining responsibility for analysis, recommendations, decisions, and the final response. For implementation tasks that need substantial discovery, OpenCode's built-in `build` agent is prompted to delegate focused searches and run independent ones in parallel. Build is also prompted to reuse existing test coverage and add or extend tests only for meaningful gaps. It keeps its system prompt and permissions.

### Set up repository documentation

Run `/init-harness-engineering` in the target repository to have the session agent create or update a documentation scaffold. The command keeps the session model and treats optional focus text literally.

Keep the documentation under the repository's `docs/` directory. You can customize its structure and style as long as agents have a way to find the context they need, such as through `index.md` files.

### Compact existing documentation

Run `/deslop-docs` inside a Git worktree to tighten authored docs across text formats. Choose `uncommitted` for local changes, `branch` for changes against the branch's base tip, or `full` for the whole worktree. With no argument, the command chooses a scope from the worktree state. Cleanup runs in a background `build` session using your selected model and leaves edits unstaged. See the [command reference](docs/features/opencode-plugin/deslop-docs-command.md) for scope and permissions.

### Consolidate test coverage

Run `/deslop-tests` inside a Git worktree to remove low-value cases and consolidate redundant tests while preserving distinct application behavior. It uses the same Git modes and background execution as `/deslop-docs`. In a diff mode it starts with changed tests and may edit an unchanged case when it directly overlaps a changed case. See the [command reference](docs/features/opencode-plugin/deslop-tests-command.md) for scope and validation.

### Simplify implementation code

Run `/deslop-complexity` inside a Git worktree to simplify code without changing behavior or public contracts. It shares the Git modes and background execution of `/deslop-docs` and leaves edits unstaged. In `uncommitted` and `branch`, it can also edit unchanged files needed to refactor changed code. See the [command reference](docs/features/opencode-plugin/deslop-complexity-command.md) for scope and validation.

Same-name entries in `commands` or local command Markdown override the bundled slash commands.

### Configure subagent depth

If `experimental.subagent_depth` is omitted, OpenCode v2 defaults to `1`. Use at least `2` when running a cleanup command from the main session so its `build` child can delegate to `explore`. A depth of `0` disables tool-based subagent delegation. Agent permissions still apply independently.

## Model and Prompt Defaults

All bundled agents prefer OpenAI models. Use OpenCode's `agents` config to override bundled fields, including model, system prompt, color, or permission rules. The plugin doesn't rewrite your configuration.

Agent configs omit sampling parameters that GPT-6 does not support at non-`none` effort.

The prompts are reviewed against OpenAI's public GPT-6 prompting guidance. Primary agents explicitly prioritize user instructions over skill guidance and identify skill instructions that make them pause or diverge; broader prompt changes should follow evaluations or observed failures.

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
