# Security

## Plugin Security Rules

- Treat plugin options as untrusted input.
- Do not read secrets unless a tool explicitly documents why it needs them.
- Do not log secrets, tokens, raw environment dumps, or credentials in tool metadata.
- Avoid installing dependencies with lifecycle scripts in automation unless explicitly required.
- Keep filesystem, network, and shell access behind explicit tools with narrow arguments.

## Current Posture

The plugin registers bundled agents and commands without running shell commands or accessing files or the network. It uses the host user's home directory to anchor package-cache permission rules.

Auto's default permissions allow Read, Skill, Question, and delegation to Ask, Brainstorm, Draft, and Build. They deny direct edits, Shell, and other delegation. OpenCode applies user overrides and checks the native delegation; the plugin rechecks Build delegation before automatic cleanup without saving a broader rule.

Ask, Brainstorm, Draft, and Explore allow `context7_*`, all loaded skills, and Shell. Their prompts restrict Shell to read-only retrieval. Explore denies unlisted actions, including edits and nested delegation. Its read-only shell rule and narrow recursive search roots are prompt instructions, not sandbox enforcement.

Ask, Brainstorm, and Draft pre-approve `explore` delegation and ask for approval for other targets. Ask and Brainstorm are instructed to avoid edits; an edit request would ask for approval. Draft pre-approves edits to dated Markdown plans directly inside `docs/exec-plans/active/`; other edits, including nested paths, ask for approval. The `edit` permission action covers edit, write, and patch.

`external_directory` allows common per-user package caches for JavaScript/TypeScript, Python, Go, Rust, .NET, Ruby, PHP, and the Java, Kotlin, and Scala ecosystems. The latter includes Maven, Gradle, Kotlin/Native, Ivy cache and local repository, Coursier, and sbt boot directories. Parent directories, unrelated external paths, and custom cache paths outside the allowlist ask for approval. See `src/agents/permissions.ts` for the allowlist.

## Slash Command Input

On v2, the bundled executors receive raw arguments without shell expansion. Init inserts them as prompt text; cleanup rejects unsupported modes before creating a child or submitting a prompt. Same-name config or Markdown overrides use OpenCode's own command-template semantics, not these executors. On plugin `1.x`, the legacy host can expand inline shell syntax before the cleanup hook, so only pass trusted interactive input there.

Cleanup uses existing `build` and `explore` permissions. Before automatic mode selection runs a Git query, the plugin asserts the literal shell resource and any needed external-directory resource using the `explore` rules and the invoking session's overrides. The queries run with bounded `execFile` calls, optional locks, fsmonitor, and lazy fetching disabled, and inherited Git overrides removed. As with ordinary `git status`, trust local Git configuration, which can register clean filters. No general approval is saved.

OpenCode carries the parent's session permissions into the cleanup child. The passes' worktree scope and editorial rules are prompt instructions, not an access boundary.

## Dependency Review

- Runtime dependency additions need a clear package-level benefit and should be reflected in `package.json` intentionally.
- Development dependency additions should support tests, builds, docs, or formatting and should be covered by repository scripts when practical.
