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
- The command tests invoke registered executors and record session calls. They cover literal arguments, the cleanup commands' mode protocol and usage errors, child routing and creation failures, attachments, and delivery.
- `scripts/check-docs.ts` validates the repository documentation scaffold and acts as a docs guardrail through `pnpm run docs:check`.

## Host Compatibility

Use the published `@opencode/cli@2.4.2` in a disposable project with isolated XDG directories. After the host has loaded the plugin, check `opencode plugin list`, `opencode api agent.list`, and `opencode api command.list` against the built checkout and the installed `npm pack` artifact. Check config precedence separately with `default_agent`, agent field and permission overrides, `experimental.subagent_depth: 0`, and same-name JSON and Markdown commands.

For dispatch, use an observer plugin with `ctx.session.hook("prompt", …)` that records the input and throws before admission. Post command arguments to `/api/session/:sessionID/command` and check the observer, usage error, and persisted agent/model routing. For cleanup, check that the prompt goes to a linked `build` child, the parent keeps its selection, and invalid arguments create no children. The intercepted call does not verify delivery of a completed child's report.

On v2.4.2, the built checkout and installed package registered the stable ID and all bundled commands, including `/deslop-complexity`. The observer confirmed that cleanup prompts reached `build` children with the parent's model and location and retained attachments and delivery. Invalid arguments created no child. Same-name JSON and Markdown overrides used OpenCode's templates and bypassed bundled validation.

Earlier v2 checks also verified cleanup session permission inheritance, literal init text, four bundled agents, `draft` first, `plan` absent, native `build` fields, and local overrides for the default agent, agent fields and permissions, and delegation depth `0`.

## Prompt Behavior

For prompt-driven cleanup checks, use disposable Git fixtures: compare the delta to the initial worktree, verify the index and stack metadata are unchanged, and inspect the trace for `explore` retrieval before edits. The dispatch smoke does not test model availability or behavior.

For test cleanup, include a changed case and a directly overlapping unchanged case, an independent application invariant, and an unrelated low-value case. Verify the diff modes only reach the affected coverage, including differences from an advanced parent tip in `branch`. Check that `full` reaches the unrelated case, a repeat of `full` adds no churn, and dirty source-only automatic selection does nothing. Include blocked delegation and unresolved required base cases. Use a representative real-dependency scenario to check that consolidation preserves meaningful wiring and outcomes without requiring a new dependency in this plugin.

A disposable Node fixture exercised the real HTTP boundary with a child process and on-disk state. Consolidation kept one live-server test for the receipt response and persistence, plus a separate negative-total regression check.

For complexity cleanup, use a changed source file that makes a private helper in an unchanged file redundant, plus an unrelated candidate. Run independent success and error checks before and after cleanup. Verify that diff modes reach only changed code and necessary support, automatic selection with docs-only changes makes no edits, and `full` reaches the unrelated candidate without churn on rerun. Blocked delegation or an unresolved required base should leave the worktree untouched. Record prompt behavior separately from dispatch with the fixture and model used.

In a disposable Node fixture (OpenCode 2.4.3, `openai/gpt-6.2-sol`), `uncommitted` removed a legacy pricing branch from a changed caller and its previously unchanged private helper, leaving an unrelated label function alone. The success and `RangeError` checks passed, and OpenCode delivered the report to the parent.

With only a README change, automatic mode made no edits; `full` simplified the label function. Its first repeat inlined a single-use pricing helper without changing behavior; the next made no edits. Blocked delegation and an unresolved required base left the worktree untouched. Traces showed `explore` retrieval before patches; staged entries and stack metadata stayed unchanged.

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
