# Security

## Plugin Security Rules

- Treat plugin options as untrusted input.
- Do not read secrets unless a tool explicitly documents why it needs them.
- Do not log secrets, tokens, raw environment dumps, or credentials in tool metadata.
- Avoid installing dependencies with lifecycle scripts in automation unless explicitly required.
- Keep filesystem, network, and shell access behind explicit tools with narrow arguments.

## Current Posture

The plugin registers bundled agents and commands without accessing the network, shell, filesystem, or environment during initialization.

The `explore` agent denies wildcard access, edits, nested task delegation, and todowrite. It allows local read/search tools, `webfetch`, `websearch`, `context7_*`, ask-gated external directory reads, and bash only for read-only commands that do not modify files or add/change git-tracked files. Its prompt separately limits recursive search roots to the active workspace or an exact external repository or dependency cache; default guidance lookup is bounded by the current Git worktree (or the current directory outside Git). These are prompt instructions, not filesystem enforcement.

The `ask` and `brainstorm` agents deny edits, explicitly allow common discovery and coordination tools, and allow task delegation only to `explore`. They leave unspecified non-edit tools unset so OpenCode can apply its default ask behavior.

The `draft` agent denies edits by default except dated active plan files under `docs/exec-plans/active/`, allows read-oriented discovery tools, `webfetch`, `websearch`, `skill`, `todowrite`, narrow user questions, and allows task delegation only to `explore`. Native `plan` is disabled so OpenCode's native plan-mode reminder cannot override the bundled write allowance for active plan files.

## Slash Command Input

Only pass trusted input to `/docs-cleanup`. [OpenCode 1.14.25](https://github.com/anomalyco/opencode/blob/v1.14.25/packages/opencode/src/session/prompt.ts#L1564-L1600) and [1.19.6](https://github.com/anomalyco/opencode/blob/v1.19.6/packages/opencode/src/session/prompt.ts#L1372-L1409) append unused arguments and expand inline shell syntax before `command.execute.before`. The plugin rejects invalid modes before model dispatch, after expansion. Do not forward untrusted strings to the command from automation. OpenCode 1.19.6 displays the usage error in server logs and may show a generic error to the client.

Cleanup uses existing `build` and `explore` permissions. The worktree scope and editorial rules are prompt instructions, not an access boundary.

## Dependency Review

- Runtime dependency additions need a clear package-level benefit and should be reflected in `package.json` intentionally.
- Development dependency additions should support tests, builds, docs, or formatting and should be covered by repository scripts when practical.
