import { type Agent, Plugin } from "@opencode/plugin";
import { ASK_AGENT_CONFIG, ASK_AGENT_NAME } from "./agents/ask.js";
import {
  BRAINSTORM_AGENT_CONFIG,
  BRAINSTORM_AGENT_NAME,
} from "./agents/brainstorm.js";
import { discoverySection } from "./agents/discovery.js";
import { DRAFT_AGENT_CONFIG, DRAFT_AGENT_NAME } from "./agents/draft.js";
import { EXPLORE_AGENT_CONFIG, EXPLORE_AGENT_NAME } from "./agents/explore.js";
import { deslopComplexityCommand } from "./commands/deslop-complexity.js";
import { deslopDocsCommand } from "./commands/deslop-docs.js";
import { deslopTestsCommand } from "./commands/deslop-tests.js";
import { initHarnessEngineeringCommand } from "./commands/init-harness-engineering.js";

const PLUGIN_ID = "n3ziniuka5.opencode-harness-engineering";
const BUILD_COLOR: Agent.Color = "#3B82F6";
const BUILD_INSTRUCTIONS = `${discoverySection({
  outputNoun: "implementation",
  outputAction: "implementing a change",
})}

# Testing
- Reuse existing behavioral coverage when it’s sufficient. Add or extend tests only to cover a meaningful gap, not just to show that an edit was made.`;
const bundledAgents = {
  [ASK_AGENT_NAME]: ASK_AGENT_CONFIG,
  [BRAINSTORM_AGENT_NAME]: BRAINSTORM_AGENT_CONFIG,
  [DRAFT_AGENT_NAME]: DRAFT_AGENT_CONFIG,
  [EXPLORE_AGENT_NAME]: EXPLORE_AGENT_CONFIG,
};

function appendBuildInstructions(existing?: string): string {
  return existing ? `${existing}\n\n${BUILD_INSTRUCTIONS}` : BUILD_INSTRUCTIONS;
}

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    await ctx.agent.transform((editor) => {
      editor.remove("plan");
      editor.default(DRAFT_AGENT_NAME);
      for (const [id, config] of Object.entries(bundledAgents)) {
        // Let update start from clean defaults instead of inheriting native Explore.
        editor.remove(id);
        editor.update(id, (agent) => {
          Object.assign(agent, structuredClone(config));
        });
      }
      editor.update("build", (agent) => {
        agent.color = BUILD_COLOR;
        const instructions = agent.instructions;
        agent.instructions =
          typeof instructions === "object"
            ? {
                ...instructions,
                selected: appendBuildInstructions(instructions.selected),
              }
            : appendBuildInstructions(instructions);
      });
    });
    await ctx.command.transform((editor) => {
      editor.add(initHarnessEngineeringCommand(ctx.session));
      editor.add(deslopDocsCommand(ctx.session));
      editor.add(deslopTestsCommand(ctx.session));
      editor.add(deslopComplexityCommand(ctx.session));
    });
  },
});

export {
  ASK_AGENT_CONFIG,
  ASK_AGENT_DESCRIPTION,
  ASK_AGENT_NAME,
  ASK_AGENT_PROMPT,
} from "./agents/ask.js";
export {
  BRAINSTORM_AGENT_CONFIG,
  BRAINSTORM_AGENT_DESCRIPTION,
  BRAINSTORM_AGENT_NAME,
  BRAINSTORM_AGENT_PROMPT,
} from "./agents/brainstorm.js";
export {
  EXPLORE_AGENT_CONFIG,
  EXPLORE_AGENT_DESCRIPTION,
  EXPLORE_AGENT_NAME,
  EXPLORE_AGENT_PROMPT,
} from "./agents/explore.js";
export {
  DRAFT_AGENT_CONFIG,
  DRAFT_AGENT_DESCRIPTION,
  DRAFT_AGENT_NAME,
  DRAFT_AGENT_PROMPT,
  PLAN_AGENT_CONFIG,
  PLAN_AGENT_DESCRIPTION,
  PLAN_AGENT_NAME,
} from "./agents/draft.js";
export {
  DESLOP_COMPLEXITY_COMMAND_CONFIG,
  DESLOP_COMPLEXITY_COMMAND_DESCRIPTION,
  DESLOP_COMPLEXITY_COMMAND_NAME,
  DESLOP_COMPLEXITY_COMMAND_TEMPLATE,
} from "./commands/deslop-complexity.js";
export {
  DESLOP_DOCS_COMMAND_CONFIG,
  DESLOP_DOCS_COMMAND_DESCRIPTION,
  DESLOP_DOCS_COMMAND_NAME,
  DESLOP_DOCS_COMMAND_TEMPLATE,
  DESLOP_DOCS_COMMAND_CONFIG as DOCS_CLEANUP_COMMAND_CONFIG,
  DESLOP_DOCS_COMMAND_DESCRIPTION as DOCS_CLEANUP_COMMAND_DESCRIPTION,
  DESLOP_DOCS_COMMAND_NAME as DOCS_CLEANUP_COMMAND_NAME,
  DESLOP_DOCS_COMMAND_TEMPLATE as DOCS_CLEANUP_COMMAND_TEMPLATE,
} from "./commands/deslop-docs.js";
export {
  DESLOP_TESTS_COMMAND_CONFIG,
  DESLOP_TESTS_COMMAND_DESCRIPTION,
  DESLOP_TESTS_COMMAND_NAME,
  DESLOP_TESTS_COMMAND_TEMPLATE,
  DESLOP_TESTS_COMMAND_CONFIG as TESTS_CLEANUP_COMMAND_CONFIG,
  DESLOP_TESTS_COMMAND_DESCRIPTION as TESTS_CLEANUP_COMMAND_DESCRIPTION,
  DESLOP_TESTS_COMMAND_NAME as TESTS_CLEANUP_COMMAND_NAME,
  DESLOP_TESTS_COMMAND_TEMPLATE as TESTS_CLEANUP_COMMAND_TEMPLATE,
} from "./commands/deslop-tests.js";
export {
  INIT_HARNESS_ENGINEERING_COMMAND_CONFIG,
  INIT_HARNESS_ENGINEERING_COMMAND_DESCRIPTION,
  INIT_HARNESS_ENGINEERING_COMMAND_NAME,
  INIT_HARNESS_ENGINEERING_COMMAND_TEMPLATE,
} from "./commands/init-harness-engineering.js";
export { PLUGIN_ID };
