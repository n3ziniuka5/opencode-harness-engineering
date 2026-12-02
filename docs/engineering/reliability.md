# Reliability

## Expectations

- Plugin initialization should not perform network, shell, filesystem, or environment side effects unless the behavior is explicit, necessary, and tested.
- Bundled definitions should replace host defaults and let OpenCode apply user overrides.
- Validation commands should be runnable from a clean checkout after `pnpm install`.

## Current Validation

See [validation](validation.md) for check and build commands and [current test scope](testing-strategy.md#current-test-scope) for regression coverage.

## Failure Modes

- If a configured default agent is unavailable, including a stale `default_agent: "plan"`, OpenCode can fall back to `build`. Remove the stale setting to use Auto, or select `draft` explicitly for plan-first work.
- The cleanup commands do not submit a prompt if child creation fails. They stop without edits if the child cannot delegate to `explore`.
- Reload discards Auto's pending Build tracking. See [automatic cleanup recovery](../features/opencode-plugin/auto-agent.md#follow-implementation-and-cleanup) if a run is lost or unconfirmed.
