# Reliability

## Expectations

- Plugin initialization should not perform network, shell, filesystem, or environment side effects unless the behavior is explicit, necessary, and tested.
- Bundled agent registration should overwrite same-named config entries.
- Bundled command registration should preserve user-defined config entries.
- Validation commands should be runnable from a clean checkout after `pnpm install`.

## Current Validation

See [validation](validation.md) for check and build commands and [current test scope](testing-strategy.md#current-test-scope) for regression coverage.

## Failure Modes

- Existing `explore`, `ask`, `brainstorm`, and `draft` agent entries are overwritten by bundled config.
- Existing native or user-defined `plan` entries are overwritten with `{ disable: true }` so native plan-mode reminders cannot conflict with the bundled `draft` workflow.
- Existing `agent.build` entries are preserved except `color`, which is forced to `secondary`.
- Existing `default_agent` config is always set to `"draft"`, including when it was unset or named another agent.
- Existing global `subagent_depth` values, including `0`, are preserved; an unset depth defaults to `3` on runtimes that support it.
- Existing user-defined slash commands take precedence over bundled commands.
