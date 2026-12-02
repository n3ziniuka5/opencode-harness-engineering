# User Journeys

## Develop The Plugin Locally

1. Install dependencies with `pnpm install`.
2. Edit TypeScript sources under `src/`, tests under `test/`, docs under `docs/`, or guardrails under `scripts/`.
3. Run targeted checks while iterating.
4. Run `pnpm run check` before handoff.
5. Run `pnpm run build` when package artifacts need to be produced under `dist/`.

## Load The Local Plugin In OpenCode

1. Run `pnpm run build` in the checkout.
2. Start or restart OpenCode. The project's `opencode.json` loads the built package directory.
3. The plugin provides the [bundled agents and commands](../features/opencode-plugin/index.md), removes native `plan`, and nominates Auto as the default.

## Create A Human-Reviewed Plan

1. A user selects Draft or asks Auto for a plan and a review before implementation.
2. The agent inspects enough repository context to make a concrete plan.
3. The agent asks a focused question before writing when the requested outcome is materially ambiguous.
4. The agent writes one plan file under `docs/exec-plans/active/YYYY-MM-DD-slug.md` and does not edit implementation files.
5. To continue in Auto, the user explicitly approves implementation of the reviewed plan.

## Implement With Auto

1. Ask Auto to implement a change, with a [review checkpoint](../features/opencode-plugin/auto-agent.md#route-a-request) if you want to approve the plan first.
2. [Follow the build and cleanup](../features/opencode-plugin/auto-agent.md#follow-implementation-and-cleanup). Review the unstaged diff and request any follow-up edits.

## Initialize Harness Documentation In A Target Repository

1. A user runs `/init-harness-engineering` in a repository.
2. The command prompt instructs the active implementation agent to inspect high-signal repository context.
3. The agent creates or updates Markdown scaffold docs from verified facts.
4. The agent migrates useful existing content, removes stale duplicates when safe, and marks unknown facts with `TODO:`.
5. The agent reports created and updated files, migrated content, and unresolved `TODO:` markers.
