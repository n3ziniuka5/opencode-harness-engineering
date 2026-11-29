# Testing Strategy

## Entry Points First

Target application entrypoints, not internals. For this package, exercise the built exports, the default plugin's `setup`, and the registered agent transform and command executors.

## Coverage Selection

Identify existing tests and the observable behavior they protect. Reuse sufficient coverage. Extend a suitable test when the scenario stays cohesive; otherwise add a focused case. Avoid duplicate checks and tests justified only by an implementation change.

## Bug Verification

For bug fixes, plan verification first and prefer meaningful automated reproduction that fails before the fix and passes afterward. Reuse, modify, or add coverage as appropriate.

If the available harness cannot supply meaningful automated reproduction, document the concrete alternative check, expected evidence, why it is necessary, and its limitations, including what automated regression protection remains absent. Alternatives must satisfy repository verification requirements; surface any unmet mandatory gate rather than silently waiving it or claiming completion. Do not fabricate a textual or self-confirming test to satisfy a reproduction rule.

## Current Test Scope

- `test/plugin.test.ts` covers the v2 export, default nomination, native-agent handling, replay isolation, preferred models, permissions, and prompt boundaries.
- The command tests invoke registered executors and record session calls. They cover literal arguments, mode normalization and rejection, switch failure, attachments, and delivery.
- `scripts/check-docs.ts` validates the repository documentation scaffold and acts as a docs guardrail through `pnpm run docs:check`.

## Host Compatibility

Use the published `@opencode/cli@2.4.2` in a disposable project with isolated XDG directories. After the host has loaded the plugin, check `opencode plugin list`, `opencode api agent.list`, and `opencode api command.list` against the built checkout and the installed `npm pack` artifact. Check config precedence separately with `default_agent`, agent field and permission overrides, `experimental.subagent_depth: 0`, and same-name JSON and Markdown commands.

For dispatch, use an observer plugin with `ctx.session.hook("prompt", …)` that records the input and throws before admission. Post command arguments to `/api/session/:sessionID/command` and check the observer, usage error, and persisted agent/model routing rather than treating the intercepted call as a success.

On v2.4.2, the pre-port v1 build did not register its inventory. Both ported artifacts showed the stable ID, four bundled agents, both commands, `draft` first, `plan` absent, and preserved native `build` fields. The override fixture reported `ask` first, honored agent fields and permissions, retained depth `0` in resolved config, and dispatched both local commands, bypassing bundled cleanup validation. The observer confirmed literal init text, attachments and delivery, cleanup switching to `build` without a model change, and invalid cleanup input producing the usage error without a prompt or switch.

For prompt-driven cleanup checks, use disposable Git fixtures: compare the delta to the initial worktree, verify the index and stack metadata are unchanged, and inspect the trace for `explore` retrieval before edits. The dispatch smoke does not test model availability or behavior.

## Unit Tests

Unit tests are fine for small, self-contained functions where they add value, such as parsers, pure logic, option normalization, and algorithms. Use property-based testing only if the repository already supports the infrastructure.

## Mocking

Minimize mocking. Mocking whole classes, traits, or modules couples tests to implementation and hides real bugs. For infrastructure dependencies such as Kafka, Postgres, Redis, etc. use testcontainers or the repo-standard equivalent and run the real service against throwaway state. For third-party HTTP APIs, mock at the protocol boundary with tools such as wiremock so serialization, headers, retries, and error handling are still exercised.

## Assertions

Assert behavior, not implementation. Assert observable outputs such as package exports, OpenCode hook shape, tool output, metadata, command config, CLI output, emitted messages, or package API results. Avoid tests that primarily re-test framework or library guarantees; exercise those dependencies when verifying application-specific behavior or integration contracts. Do not assert on log lines, internal method calls, or private struct shapes unless the repo has a documented reason.

Derive expected outcomes from the observable contract, independently of the implementation under test. An absence assertion is meaningful when the contract requires absence; a config removal alone does not justify one.

For instruction-wording and documentation-only changes, review the instructions and run relevant existing checks rather than adding text-presence/absence assertions just to confirm the edit. Existing registration and prompt checks do not evaluate an agent's test-selection decisions: instruction review establishes coherent policy, not guaranteed future model behavior. Registration, permissions, config handling, and other executable contracts still need meaningful behavioral verification even when adjacent to prompts.

## Determinism

Keep tests deterministic. Avoid real sleeps, wall-clock `now()`, and unseeded randomness. Use the repo's virtual time, injected clocks, seeded RNGs, or equivalent deterministic mechanisms when time or randomness becomes necessary.

## Isolation

Maintain test isolation. Each test owns setup and teardown and must not depend on ordering or shared state. When sharing testcontainers for speed, each test still needs fresh data, such as a fresh DB schema or transaction, unique topic, or equivalent isolated state.
