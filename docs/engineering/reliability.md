# Reliability

## Expectations

- Plugin initialization should not perform network, shell, filesystem, or environment side effects unless the behavior is explicit, necessary, and tested.
- Bundled definitions should replace host defaults and let OpenCode apply user overrides.
- Validation commands should be runnable from a clean checkout after `pnpm install`.

## Current Validation

See [validation](validation.md) for check and build commands and [current test scope](testing-strategy.md#current-test-scope) for regression coverage.

## Failure Modes

- If a configured default agent is unavailable, including a stale `default_agent: "plan"`, OpenCode can fall back to `build`. Remove the stale setting to use the bundled `draft` default.
- `/docs-cleanup` does not submit a prompt if the switch to `build` fails.
