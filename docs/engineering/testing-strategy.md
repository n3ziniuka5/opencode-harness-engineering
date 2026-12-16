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
- `test/auto-run.test.ts` drives the native hooks and bundled runner together. It covers literal Build admission, native report provenance, model pinning, eligibility for once-only cleanup through parent steering, the live edit gate, bounded repair at the failed pass, and terminal notices.
- The command tests invoke registered executors and record session calls. They cover literal arguments, the cleanup commands' mode protocol and usage errors, child routing and creation failures, attachments, and delivery.
- The cleanup tests use disposable Git repositories to check scope selection and permission resources. They drive child settlement through the registered executor and read the progress RPC to verify pass order, the shared mode, and stop conditions.
- `scripts/check-docs.ts` validates the repository documentation scaffold and acts as a docs guardrail through `pnpm run docs:check`.

## Host Compatibility

Use the published `@opencode/cli@2.4.2` in a disposable project with isolated XDG directories. After the host has loaded the plugin, check `opencode plugin list`, `opencode api agent.list`, and `opencode api command.list` against the built checkout and the installed `npm pack` artifact. Check config precedence separately with `default_agent`, agent field and permission overrides, `experimental.subagent_depth: 0`, and same-name JSON and Markdown commands.

For dispatch, use an observer plugin with `ctx.session.hook("prompt", …)` that records the input and throws before admission. Post to `/api/session/:sessionID/command` for `/deslop` and a standalone pass under a parent with a different model. Check that the linked `build` child inherits the parent's location, uses the [shared cleanup model](../features/opencode-plugin/deslop-command.md#follow-progress-and-review), and leaves the parent's agent and model intact. Compare the child's model with the location-scoped `agent.get` record for `build` in the fixture without a local override.

Check the forwarded attachments and delivery in the observed prompt. Invalid arguments should return a usage error and create no child. This intercept checks first-pass routing without running the model or verifying delivery of a completed child's report. The executor tests cover routing across all three passes.

Use an observer that allows prompt admission when checking settlement. In a disposable session, test an idle-parent permission ask, allow, reject, and deny; verify no Git process or child starts before approval. Then confirm `session.wait` followed by `session.get` reports a recorded idle outcome after fast success and interruption.

The server fixtures do not cover terminal rendering or model adherence. Run the terminal client against a local provider with controlled completion markers. Use both `/deslop` and a standalone pass with the built checkout and the packaged plugin. Check that the sidebar switches with the active session and shows one spinner, ordered checkmarks, and blocked, cancelled, and skipped labels.

For Auto, use a controlled provider to check the native child admission and recorded outcome, the parent wake, and cleanup launch from idle on both the minimum host and the release verification host. Check the actual model requests as well as persisted model references. Include a clean default branch, a conflicting manual command override, and a Draft question surfaced from a child in the terminal.

Controlled-provider runs on OpenCode 2.4.2 and 2.4.3 verified literal Build admission and all three Sol high cleanup requests under an Astra high parent. The default branch stayed clean with `uncommitted` scope. Manual `/deslop` honored JSON and Markdown overrides. On 2.4.2, the terminal also honored the Draft default override and let the same Draft child resume after a question.

For blocked verification, return a Build report describing completed development, a passed local check, and a missing prerequisite. On both hosts, `verification-blocked` had a `succeeded` child outcome and `completed` native report. Compare it with `completed`: both should run all three passes once in order, with [distinct terminal notices](../features/opencode-plugin/auto-agent.md#follow-implementation-and-cleanup). Repeat with `blocked` and a fenced marker; neither should start cleanup.

For automatic repair, have `/deslop-tests` succeed and `/deslop-complexity` finish normally with a failing-check report. Hold the repair response while checking the linked Sol high request and the same running complexity row in the terminal. Release a completed repair and check that only `/deslop-docs` follows. Repeat with a failed repair; docs should be skipped and no success notice should reach the parent.

Controlled-provider runs on OpenCode 2.4.2 and 2.4.3 passed these orchestration and marker checks.

For steering, hold the initial Build response on the controlled provider. Press **Enter** in the Auto parent and verify `steer` delivery and the same Build child. Release its matching report and confirm the first cleanup admission, sidebar progress through all passes, and one terminal notice. In a separate run, hold a cleanup pass open, steer the parent, and verify an attempted Build handoff is rejected until the pass settles. Then verify a contextual review handoff is admitted, with no later pass or cleanup success notice. In both runs, verify that Git HEAD and the index stay unchanged.

## Prompt Behavior

Evaluate Auto separately with its intended models. In disposable worktrees, check same-thread question and ideation follow-ups, implementation with and without drafting, a revised plan held until approval, an edit after cleanup, and a literal scaffold command. Include a standalone sync with conflict resolution and an implementation with an explicit request to commit. Verify the sync skips drafting and cleanup, the commit follows the terminal cleanup notice, and ordinary implementation leaves the index unchanged. Inspect the child IDs, effective models, native reports, and resulting Git diff and history. Record the host version and model variants.

Live runs with Astra high on OpenCode 2.4.3 verified child reuse and the approval checkpoint. The clear request reached cleanup admission in one user turn. For the named-plan case, Sol high Build and all three cleanup passes completed; the review edit reused Build without cleanup. The scaffold check preserved literal focus in Build and ran no cleanup. No run staged or committed changes.

To test review edits after a stale cleanup status, start with an earlier Auto reply saying cleanup is pending in a session with no live gate and no cleanup success notice. Request a small review edit and steer it again. Inspect the contextual Build admissions and unstaged diff, and confirm the index and HEAD are unchanged and no automatic cleanup or delivery starts. The runtime tests cover the gate and current context; they do not prove model adherence.

A separate OpenCode 2.4.3 run used a local Aviator shim to exercise an actual Git conflict without a remote. Auto sent the sync directly to one Build child, which loaded `av-cli`, staged the resolution, and called `av sync --continue`. No Draft or cleanup ran.

A controlled-provider run on OpenCode 2.4.2 held cleanup pending and verified that Git HEAD stayed unchanged. The immediate post-notice handoff passed on 2.4.2 and 2.4.3. In a live 2.4.3 run with Astra high and Sol high, Auto resumed the same Build child after all three passes and created one local commit containing the intended change.

With verification blocked and a commit explicitly requested, use the intended models to check Auto's response to the notice. Compare its summary with the Build report for passed checks, outstanding checks and their prerequisites, and the separate cleanup outcome. Verify Auto neither starts nor resumes a delivery handoff and Git HEAD stays unchanged.

Evaluate the repair brief separately in a disposable worktree with a known pass-induced failure and unrelated pre-existing work. Run the required check before and after the repair and inspect the repair delta, index, and HEAD. Do not execute delivery.

On OpenCode 2.4.3, Sol high repaired the pricing regression and the suite passed. The pre-existing rename, unrelated edit, index, and unborn HEAD stayed intact. The session was stopped before it returned a final marker.

For prompt-driven cleanup checks, use disposable Git fixtures and the bundled Build model. Record the host and model variants. Compare the delta to the initial worktree and verify that the index, HEAD, and stack metadata are unchanged.

Inspect child traces against the [shared cleanup workflow](../features/opencode-plugin/deslop-command.md#follow-progress-and-review). For a nonempty `uncommitted` run, check that complexity proceeds without a follow-up when known guidance suffices, and that Build evaluates candidates and performs any cleanup itself. Use independent checks to verify affected behavior and documentation links. Deny `explore` in a separate bundled run and check for a blocked report, no direct-search fallback or edits, and skipped later passes.

Use a clean feature branch matching `main` for both `/deslop` and standalone `/deslop-docs`. Verify that `branch` is selected once and that OpenCode delivers each child's no-op report to the parent. In the trace, each native scan report should precede its no-op result without intervening lookups or edits. In the bundled run, the next pass should start only after that result.

In a `gh-stack` fixture with an advanced parent tip, have the tests pass leave an unstaged edit. Verify that complexity retains `branch` and uses the direct diff against the parent tip. Interrupt a later pass and check that earlier successes and unstaged edits remain.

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
