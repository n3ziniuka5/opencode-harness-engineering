import type {
  CleanupMode,
  DeslopCommand,
  PassCommand,
} from "../deslop-progress-rpc.js";
import type { DeslopRunner } from "./deslop-run.js";
import type { CommandDefinition } from "./session.js";

export const DESLOP_COMMAND_NAME = "deslop";
export const DESLOP_COMMAND_DESCRIPTION =
  "clean up tests, implementation, then documentation [uncommitted|branch|full]";

export const DESLOP_CLEANUP_SUMMARY: string =
  "In your final reply, briefly summarize the cleanup you actually performed. Name the selected mode, if known, and the base ref and its source if used. List the paths you edited and what changed, the checks you ran and their results, and any notable skips, blockers, or work left unreviewed. If you made no edits, say so and explain whether no cleanup was needed or you could not proceed. Do not present proposed edits or unrun checks as completed.";

export const DESLOP_RESULT_INSTRUCTION = `Finish all delegated work and required verification before reporting. End your final reply with exactly one of these lines, as plain text with no quotes or formatting:
Deslop result: completed
Deslop result: blocked
Deslop result: failed
A verified empty selection is completed. If a required prerequisite or approval prevents completion, report blocked. A failed required check is failed. Explain any blocker or failure in the report above that line.`;

export type CleanupPassDefinition = {
  name: PassCommand;
  description: string;
  template: string;
  modeLinePrefix: string;
  agent: "build";
};

export function parseCleanupMode(
  args: string,
): CleanupMode | "auto" | undefined {
  const mode = args.trim();
  switch (mode) {
    case "":
      return "auto";
    case "uncommitted":
    case "branch":
    case "full":
      return mode;
    default:
      return undefined;
  }
}

export function createCleanupCommand(
  runner: DeslopRunner,
  { name, description }: { name: DeslopCommand; description: string },
  passes: readonly [CleanupPassDefinition, ...CleanupPassDefinition[]],
): CommandDefinition {
  return {
    name,
    description,
    async execute(invocation) {
      await runner.execute(invocation, name, passes);
    },
  };
}

export function cleanupGitScopeSection({
  fullEligibility,
  emptySelection,
}: {
  fullEligibility: string;
  emptySelection: string;
}): string {
  return `## Apply the selected Git scope

Run Git retrieval without optional locks, starting from the session directory, then use the current worktree root for inventories and paths. Support subdirectory invocations and linked worktrees. Never traverse into sibling worktrees, submodules, or symlink targets. Use NUL-delimited Git inventories, preserving or safely encoding each literal path, including rename pairs. Pass names as literal arguments, never interpolate them as shell syntax.

- **uncommitted:** Compare the effective worktree to HEAD, including staged and unstaged changes and non-ignored untracked paths. Keep the index, worktree, and untracked state distinct. If HEAD is unborn, use the empty tree as the baseline; indexed additions and non-ignored untracked paths count as uncommitted.
- **branch:** Require a named current branch and a verified base tip, but not a common ancestor. Compare the pinned base tip directly to the effective worktree, including branch commits and local changes. This is not a PR merge-base diff: it can show changes made on the parent after divergence. Never restore base text or otherwise undo the branch's work as part of cleanup.
- **full:** Consider all tracked and non-ignored untracked files in the current worktree. No base lookup. ${fullEligibility}

Use the supplied mode, even if the worktree has changed since the plugin selected it. Report a verified empty ${emptySelection} as a successful no-op. Do not widen a mode, an empty selection, or a failed inventory. A staged change canceled by the worktree may make status dirty but does not grant edit scope or trigger fallback.

## Resolve the base (branch only)

1. Retrieve the current branch name from symbolic HEAD and the shared Git directory with \`git rev-parse --path-format=absolute --git-common-dir\`. Inspect only \`av/av.db\` and \`gh-stack\` in that directory, through permissioned read-only JSON retrieval. Request the exact absolute path and lookup status, and only the applicable base name (or default marker) and origin, not the catalog. Before accepting a missing-file result, use an exact-path, non-following stat check to verify absence; a read tool's “not found” alone is insufficient. Do not bypass a denial, and stop if the check contradicts discovery and a focused follow-up cannot resolve it. Use catalog repository identity, if present, to match configured remotes locally when resolving refs. Do not scan the Git directory, run stack CLIs, contact a PR host, fetch, or modify a store.
2. **Aviator av:** Read \`branches[currentBranch].parent\`. Accept the modern object (name, optional trunk) and the legacy string. A named trunk is a specific base. An omitted, null, or empty parent name denotes the repository default. Ignore parent.head, which records the branching point rather than the current tip.
3. **GitHub gh-stack schema v1:** Match the branch exactly in the bottom-to-top \`stacks[].branches[]\` array, not in trunk. The base name is the closest preceding branch not marked \`pullRequest.merged\`, or that stack's \`trunk.branch\` if none remains. The stored base field is a SHA, not a parent name. Do not claim to account for queued state or live PR retargeting.
4. Require agreement when both stores identify a base, resolving any default marker to the repository default before comparison. Fall back to the repository default only if neither store has an applicable record or a record denotes default. Stop with a reason for unreadable or unsupported metadata, conflicting bases, ambiguity, or a known parent whose ref cannot be verified. For a named stack parent prefer its exact local head; otherwise use an unambiguous matching remote-tracking ref. For a named trunk prefer its matching remote-tracking ref and otherwise use its exact local head if the remote ref is absent. Use catalog repository identity when available to disambiguate remotes; don't pick between conflicting refs by name alone.
5. For the repository default, prefer the symbolic default-branch ref of origin, or of the sole remote if origin does not exist. If unavailable, use an unambiguous main or master in that remote namespace, then in local heads. Verify the fully qualified ref resolves to a commit and pin that commit for the pass. Report the ref and its source (av, gh-stack, both, or default fallback). Do not infer a parent from the current branch's upstream or creation history.`;
}
