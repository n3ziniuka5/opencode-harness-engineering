# Agent Map

This repository is an OpenCode plugin bundle for harness-engineering agents. Keep this file short: it is a table of contents and operating rule map, not the encyclopedia.

## Start Here

- `README.md`: brief user-facing overview, setup, usage, and essential development info; avoid implementation/internal details irrelevant to users.
- `ARCHITECTURE.md`: high-level package shape, runtime boundaries, and key flows.
- `docs/index.md`: full knowledge-base map for product, features, architecture, engineering, quality, and references.

## Operating Rules

- Prefer the smallest correct change that preserves explicit plugin behavior.
- Before planning or doing any repository task, including code-only work, start at `docs/index.md` and use the relevant indexes to find and apply repository guidance.
- Keep relevant Markdown docs updated when behavior, architecture, product decisions, package entrypoints, agent behavior, or operating rules change.
- Before changing documentation, read `docs/index.md`. For each target doc, read the whole file when it is short; otherwise inspect its purpose, headings/table of contents, the section being changed, and enough surrounding context to edit safely. Also follow any relevant parent/sibling `index.md`, lifecycle, generated-doc, or local instruction guidance.
- Keep repository-owned skills as thin prompts at `.agents/skills/<name>/SKILL.md`: keep the trigger and agent-specific instructions in the skill, and link directly to canonical guides or runbooks for shared procedures.
- Write guides, runbooks, and other durable docs so people can use them without a coding agent. Put agent-specific instructions in skills.
- Reuse sufficient behavioral coverage; when coverage must change, extend a suitable test if the scenario remains cohesive, otherwise add a focused test. Avoid duplicate coverage and edit-mirroring assertions. Follow `docs/engineering/testing-strategy.md`.
- Run `pnpm run check` before handing off when dependencies are installed.

## Anti-Bloat Rule

Do not create or update docs for:

- trivial implementation details obvious from code
- temporary debugging notes
- generated facts that should come from source or tooling
- speculative future ideas without an owner

## Current Plugin

Plugin id `n3ziniuka5.opencode-harness-engineering` exports an OpenCode server plugin from `src/index.ts`, bundles agents from `src/agents/` and slash commands from `src/commands/`, and disables OpenCode's native `plan` agent. See [OpenCode plugin features](docs/features/opencode-plugin/index.md).
