import type { CleanupMode } from "../deslop-progress-rpc.js";
import {
  type CleanupPassDefinition,
  cleanupCandidateDiscoverySection,
  DESLOP_CLEANUP_SUMMARY,
} from "./deslop.js";

export const DESLOP_COMPLEXITY_COMMAND_NAME = "deslop-complexity";

export const DESLOP_COMPLEXITY_COMMAND_DESCRIPTION =
  "simplify unnecessarily complex code without changing behavior [uncommitted|branch|full]";

const MODE_LINE = "Complexity cleanup mode: ";

function renderComplexityPrompt(mode?: CleanupMode): string {
  const diffMode = mode !== "full";

  return `You are running /deslop-complexity as build in a background child session. Simplify unnecessarily complex implementation while preserving observable behavior and external contracts. Leave edits unstaged for review.

${cleanupCandidateDiscoverySection({
  mode,
  modeLinePrefix: MODE_LINE,
  candidateFocus: `Locate eligible authored implementation and scripts using repository conventions.${
    diffMode
      ? " In diff modes, locate changed implementation, including surviving code affected by a deletion hunk. Deleted paths, pure renames, and documentation-only or test-only changes do not seed a refactor."
      : ""
  }`,
  guidanceFocus:
    "By default, proceed without another explore request. Look up additional guidance only when a specific need warrants it, such as an unresolved coding standard, module rule, or validation requirement.",
})}

## Simplify and verify

Check relevant contracts, call sites, module and dependency boundaries, and nearby behavior checks before choosing a refactor. Where applicable, check for cross-repository library use.

External contracts include user-facing interfaces such as HTTP APIs and CLI behavior. A code interface is an external contract only if it is part of the public API of code used as a library by another repository. You may change repository-internal interfaces, including exported ones, when you update all affected callers together.

Remove redundant runtime checks when the same property is already guaranteed on every path to the check: an internal argument was validated at its trust boundary and the guarantee still holds, or a trusted callee guarantees that property of its result. Verify the guarantee from the relevant call sites and the callee's contract or implementation; a type annotation alone is not proof. Keep checks that enforce a real trust boundary or an independent invariant, or whose removal could change a reachable error or other observable behavior. If the guarantee is unclear, leave the check in place.

1. Before editing, name what a reader would no longer have to track: for example, an avoidable branch, a second source of truth, a repeated policy decision, or an extra jump through a trivial helper or pass-through wrapper. Name the observable behavior to preserve, including relevant errors, side effects, and ordering. Keep abstractions that clarify a domain concept, enforce an invariant, or preserve a meaningful boundary. Leave the code unchanged if the proposed edit only moves complexity elsewhere or if no eligible refactor makes the behavior easier to follow. Avoid line-count targets, cosmetic changes, speculative abstractions, and consolidation of intentionally different behavior.
2. ${diffMode ? "In diff modes, tie every unchanged region or file you edit to a named seed and explain why it is necessary for that one refactor. Follow callers and helpers only as far as needed; supporting files are not new seeds. " : ""}Change tests, fixtures, or repository-required documentation only as necessary to support the refactor, without weakening assertions or adding unrelated cleanup. Skip and explain any refactor whose smallest coherent change would break an external contract, violate local guidance, or lack meaningful verification.
3. Capture each target's original worktree content, including untracked files and unchanged supporting files. Edit in bounded batches and skip files that changed since inspection. Review only the cleanup delta against those originals. Never stage, commit, reset, modify stack metadata, or overwrite unrelated work.
4. Run affected behavior checks and repository-required checks with approved tools. In the report, identify the simplifications and why any cross-file edits were necessary.

${DESLOP_CLEANUP_SUMMARY}`;
}

export const DESLOP_COMPLEXITY_COMMAND_TEMPLATE = renderComplexityPrompt();

export const DESLOP_COMPLEXITY_COMMAND_CONFIG = {
  description: DESLOP_COMPLEXITY_COMMAND_DESCRIPTION,
  template: DESLOP_COMPLEXITY_COMMAND_TEMPLATE,
  agent: "build",
} as const;

export const deslopComplexityPass = {
  name: DESLOP_COMPLEXITY_COMMAND_NAME,
  ...DESLOP_COMPLEXITY_COMMAND_CONFIG,
  template: renderComplexityPrompt,
  modeLinePrefix: MODE_LINE,
} satisfies CleanupPassDefinition;
