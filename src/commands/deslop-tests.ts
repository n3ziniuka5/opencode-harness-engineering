import type { CleanupMode } from "../deslop-progress-rpc.js";
import {
  type CleanupPassDefinition,
  cleanupCandidateDiscoverySection,
  DESLOP_CLEANUP_SUMMARY,
} from "./deslop.js";

export const DESLOP_TESTS_COMMAND_NAME = "deslop-tests";

export const DESLOP_TESTS_COMMAND_DESCRIPTION =
  "remove low-value tests and consolidate redundant coverage [uncommitted|branch|full]";

const MODE_LINE = "Tests cleanup mode: ";

function renderTestsPrompt(mode?: CleanupMode): string {
  const diffMode = mode !== "full";

  return `You are running /deslop-tests as build in a background child session. Remove low-value tests and consolidate redundant coverage while preserving independently specified application behavior. Leave edits unstaged.

${cleanupCandidateDiscoverySection({
  mode,
  modeLinePrefix: MODE_LINE,
  candidateFocus: `Locate eligible authored tests using the repository's runner conventions.${
    diffMode
      ? " In diff modes, map pre-edit hunks to surviving changed cases, cases in new test files, or scenarios affected by changes to test-only setup or fixtures. Source-only changes, pure renames, and deletions do not seed edits."
      : ""
  }`,
})}

## Review coverage and edit

Edit only authored tests and directly related test-only setup or fixtures needed for a specific cleanup. Never edit production code or runner or coverage configuration.${
    diffMode
      ? `

In diff modes, before editing an unchanged case, name the affected seed and identify the same observable behavior, inputs or preconditions, and relevant dependency boundary in both cases. A direct overlap in another test file is eligible only as needed for that specific consolidation. Do not clean up unrelated neighbors or follow chains of overlaps. If evidence or guidance is insufficient, retain the case and report the uncertainty.`
      : ""
  }

1. Apply the repository's testing strategy when evaluating coverage. Check independently specified behavior, nearby coverage, and relevant dependency boundaries and setup costs. Ask what observable application regression each case would catch. Remove tautologies, expectations computed by the same logic under test, mirrors of private implementation, framework- or library-only guarantees, and assertions that merely confirm an edit or contribute to a test count without covering an independent contract. Treat an absence assertion as a sign to look for an independent requirement: proving that removed text, a config key, or a private symbol is gone usually adds no value. Keep absence checks when the public contract requires it, such as rejected input producing no side effects. Keep application-specific outcomes and wiring checks even when they exercise a framework. Derive expectations independently from the public behavior.
2. Consolidate repeated scenarios when the surviving case can carry their meaningful assertions together. For example, call a function once and check the meaningful fields of its returned struct in that scenario. Do not merge unrelated behavior into a broad test. Keep the smallest useful set of real-dependency scenarios (Testcontainers or equivalent), emphasizing a representative happy path. Retain distinct high-risk failures and known regressions with useful guarantees. Move edge coverage to a cheaper layer only if it preserves the relevant guarantee. Preserve isolation, required gates, and the coverage those gates rely on. Do not add cases to exhaust an edge-case matrix or remove a failing test merely to get a passing run.
3. Before editing, capture each target's initial worktree content, including new files and unchanged overlap targets. Skip files changed since inspection. Edit in bounded batches with normal edit tools. Never stage, reset, commit, modify stack metadata, or overwrite unrelated work.
4. Review the cleanup delta against the initial worktree, including untracked files and unchanged overlap targets. Run the affected suite and project-required checks with approved tooling. For each consolidation, identify the surviving check or explain why the removed case protected no separate behavior.

${DESLOP_CLEANUP_SUMMARY}`;
}

export const DESLOP_TESTS_COMMAND_TEMPLATE = renderTestsPrompt();

export const DESLOP_TESTS_COMMAND_CONFIG = {
  description: DESLOP_TESTS_COMMAND_DESCRIPTION,
  template: DESLOP_TESTS_COMMAND_TEMPLATE,
  agent: "build",
} as const;

export const deslopTestsPass = {
  name: DESLOP_TESTS_COMMAND_NAME,
  ...DESLOP_TESTS_COMMAND_CONFIG,
  template: renderTestsPrompt,
  modeLinePrefix: MODE_LINE,
} satisfies CleanupPassDefinition;
