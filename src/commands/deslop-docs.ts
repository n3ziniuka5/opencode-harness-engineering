import type { CleanupMode } from "../deslop-progress-rpc.js";
import {
  type CleanupPassDefinition,
  cleanupCandidateDiscoverySection,
  DESLOP_CLEANUP_SUMMARY,
} from "./deslop.js";

export const DESLOP_DOCS_COMMAND_NAME = "deslop-docs";

export const DESLOP_DOCS_COMMAND_DESCRIPTION =
  "prune and consolidate authored documentation [uncommitted|branch|full]";

const MODE_LINE = "Docs cleanup mode: ";

function renderDocsPrompt(mode?: CleanupMode): string {
  const diffMode = mode !== "full";

  return `You are running /deslop-docs as build in a background child session. Prune and consolidate authored documentation so each topic has one canonical home and the remaining docs keep useful guidance, rationale, and operational details. Leave edits unstaged.

${cleanupCandidateDiscoverySection({
  mode,
  modeLinePrefix: MODE_LINE,
  candidateFocus: `Locate eligible authored prose, including extensionless docs, using names, location, repository conventions, and evidence of text format rather than a fixed extension list. Exclude legal files. Skip and report ambiguous formats.${
    diffMode
      ? " In diff modes, map pre-edit hunks to surviving affected sections. Skip deleted files and pure renames without changed prose. Newly added docs are eligible throughout."
      : ""
  }`,
})}

## Edit and verify

Edit authored documentation only. Keep legal files, source, comments, docstrings, and configuration out of scope.${
    diffMode
      ? `

In diff modes, start with surviving affected prose. Edit unchanged regions of the same document only as needed for that cleanup, such as moving prose into an existing section or updating a related table of contents or cross-reference. Leave unrelated prose and wholly unchanged documents alone. Delete a pre-existing doc only if the removal follows from cleanup of the affected prose without removing unrelated material.`
      : ""
  }

1. Before editing, read applicable indexes, style rules, generated-file policies, and lifecycle guidance, even when outside the edit scope. Read short docs in full; for longer docs read the structure, affected sections, and surrounding context.
2. Identify the canonical doc for each overlapping topic. Use the page designated by repository guidance or, if none is designated, the existing page whose purpose best fits the topic. Consolidate unique useful material there when the destination is editable, and remove redundant copies. If the canonical doc is outside scope, use it for comparison and retain any useful material that cannot be moved.
3. For documentation cleanup, assume each change rolls out immediately after merge without checking deployment status. Within the selected scope, remove that change's one-off rollout, migration, cutover, and temporary compatibility notes rather than keeping or relocating them. If a passage also contains lasting guidance, retain that guidance and describe the resulting state. Remove filler, stale temporary details, and facts an intended reader can easily find and understand in the code. Verify against the source before pruning or describing the resulting state. Keep guidance readers need without opening the code, including usage, decisions and why, tradeoffs, lasting constraints, and necessary operational steps such as recurring deployment or recovery procedures that still apply. Keep the wording of retained direct instructions and concise statements of fact or rationale. Every edit needs a material reason; apply the same threshold on reruns.
4. Merge or remove sections and rename headings when this improves flow, findability, or reduces repetition. Delete an eligible doc if it is fully redundant or has no remaining purpose after cleanup, and any unique useful material has been preserved. Preserve required files and sections. Tables, examples, and code blocks may be pruned if they meet the same criteria; keep required frontmatter in retained files.
5. Add a link to the canonical doc or code only where readers need it to navigate, act, or verify a consequential claim, or where local guidance requires it. Check incoming references before removing a file or heading. Retarget references readers still need and remove obsolete ones. Keep required navigation working. Skip removals that would break references you cannot update within scope.
6. Capture each target's initial worktree content before applying confident changes using normal edit tools. If a file changed since inspection, skip it rather than editing against stale context. Never stage, reset, commit, modify stack metadata, overwrite unrelated work, or edit uncertain files. Use bounded batches.
7. Review only the cleanup delta against each file's initial worktree content, including removed and untracked docs. Verify affected links and anchors and run relevant approved documentation checks if available. In the report, name the canonical doc for each consolidation and explain whole-file removals.

${DESLOP_CLEANUP_SUMMARY}`;
}

export const DESLOP_DOCS_COMMAND_TEMPLATE = renderDocsPrompt();

export const DESLOP_DOCS_COMMAND_CONFIG = {
  description: DESLOP_DOCS_COMMAND_DESCRIPTION,
  template: DESLOP_DOCS_COMMAND_TEMPLATE,
  agent: "build",
} as const;

export const deslopDocsPass = {
  name: DESLOP_DOCS_COMMAND_NAME,
  ...DESLOP_DOCS_COMMAND_CONFIG,
  template: renderDocsPrompt,
  modeLinePrefix: MODE_LINE,
} satisfies CleanupPassDefinition;
