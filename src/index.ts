import { type Agent, Model, Plugin } from "@opencode/plugin";
import { ASK_AGENT_CONFIG, ASK_AGENT_NAME } from "./agents/ask.js";
import { createAutoRun } from "./agents/auto-run.js";
import { AUTO_AGENT_CONFIG, AUTO_AGENT_NAME } from "./agents/auto.js";
import {
  BRAINSTORM_AGENT_CONFIG,
  BRAINSTORM_AGENT_NAME,
} from "./agents/brainstorm.js";
import { PREFERRED_BUILD_MODEL } from "./agents/build-model.js";
import { discoverySection } from "./agents/discovery.js";
import { DRAFT_AGENT_CONFIG, DRAFT_AGENT_NAME } from "./agents/draft.js";
import { EXPLORE_AGENT_CONFIG, EXPLORE_AGENT_NAME } from "./agents/explore.js";
import { deslopComplexityPass } from "./commands/deslop-complexity.js";
import { deslopDocsPass } from "./commands/deslop-docs.js";
import { createAutomaticCleanupMode } from "./commands/deslop-mode.js";
import { createDeslopRunner } from "./commands/deslop-run.js";
import { deslopTestsPass } from "./commands/deslop-tests.js";
import {
  createCleanupCommand,
  DESLOP_COMMAND_DESCRIPTION,
  DESLOP_COMMAND_NAME,
} from "./commands/deslop.js";
import { initHarnessEngineeringCommand } from "./commands/init-harness-engineering.js";
import {
  DeslopProgressRpc,
  PLUGIN_ID,
  type ProgressResponse,
} from "./deslop-progress-rpc.js";

const BUILD_COLOR: Agent.Color = "#3B82F6";
const BUILD_INSTRUCTIONS = `${discoverySection({
  outputNoun: "implementation",
  outputAction: "implementing a change",
  procedureScope:
    "Bundled deslop passes and cleanup repairs supply their own discovery steps. The procedure below applies to other Build work.",
})}

# Testing
- Reuse existing behavioral coverage when it’s sufficient. Add or extend tests only to cover a meaningful gap, not just to show that an edit was made.`;
const firstAgents = {
  [AUTO_AGENT_NAME]: AUTO_AGENT_CONFIG,
  [DRAFT_AGENT_NAME]: DRAFT_AGENT_CONFIG,
};
const otherBundledAgents = {
  [ASK_AGENT_NAME]: ASK_AGENT_CONFIG,
  [BRAINSTORM_AGENT_NAME]: BRAINSTORM_AGENT_CONFIG,
  [EXPLORE_AGENT_NAME]: EXPLORE_AGENT_CONFIG,
};

function appendBuildInstructions(existing?: string): string {
  return existing ? `${existing}\n\n${BUILD_INSTRUCTIONS}` : BUILD_INSTRUCTIONS;
}

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const passes = [
      deslopTestsPass,
      deslopComplexityPass,
      deslopDocsPass,
    ] as const;
    const { variant, ...buildModel } = Model.Ref.parse(PREFERRED_BUILD_MODEL);
    const cleanupModel = {
      ...buildModel,
      ...(variant !== undefined && { variant }),
    };
    const runner = createDeslopRunner(
      ctx.session,
      cleanupModel,
      createAutomaticCleanupMode(ctx),
      (sessionID) => progress.events.emit("changed", { sessionID }),
    );
    const progress = await ctx.rpc.register(DeslopProgressRpc, {
      async getProgress(input): Promise<ProgressResponse> {
        const { sessionID } = input as { sessionID: string };
        return { snapshot: runner.getProgress(sessionID) };
      },
    });
    const auto = createAutoRun(
      ctx,
      (sessionID, recovery) =>
        runner.execute(
          { sessionID, prompt: { text: "uncommitted" }, delivery: "steer" },
          DESLOP_COMMAND_NAME,
          passes,
          recovery,
        ),
      runner.writerStatus,
    );
    const events = new AbortController();
    const registrations: Array<{ dispose(): Promise<void> }> = [progress];
    async function dispose() {
      events.abort();
      auto.dispose();
      await runner.dispose();
      await Promise.all(
        registrations.map((registration) => registration.dispose()),
      );
    }

    try {
      registrations.push(
        await ctx.agent.transform((editor) => {
          // OpenCode promotes the effective default, then keeps registry order.
          const previous = editor.list();
          for (const { id } of previous) editor.remove(id);
          const retained = previous.filter(
            ({ id }) =>
              id !== "plan" &&
              !Object.hasOwn(firstAgents, id) &&
              !Object.hasOwn(otherBundledAgents, id),
          );
          for (const [id, config] of [
            ...Object.entries(firstAgents),
            ...retained.map((agent) => [agent.id, agent] as const),
            ...Object.entries(otherBundledAgents),
          ]) {
            editor.update(id, (agent) => {
              Object.assign(agent, structuredClone(config));
            });
          }
          editor.default(AUTO_AGENT_NAME);
          editor.update("build", (agent) => {
            agent.color = BUILD_COLOR;
            agent.mode = "all";
            agent.model = Model.Ref.parse(PREFERRED_BUILD_MODEL);
            const instructions = agent.instructions;
            agent.instructions =
              typeof instructions === "object"
                ? {
                    ...instructions,
                    selected: appendBuildInstructions(instructions.selected),
                  }
                : appendBuildInstructions(instructions);
          });
        }),
      );
      void (async () => {
        for await (const event of ctx.event.subscribe({
          types: [
            "session.execution.started",
            "session.execution.succeeded",
            "session.execution.failed",
            "session.execution.interrupted",
            "session.agent.selected",
            "session.revert.staged",
          ],
          signal: events.signal,
        })) {
          if (
            event.type === "session.agent.selected" ||
            event.type === "session.revert.staged"
          ) {
            auto.onParentChange(event.data.sessionID);
            continue;
          }
          runner.onExecution(
            event.data.sessionID,
            event.type === "session.execution.started",
          );
          if (
            event.type === "session.execution.interrupted" &&
            event.data.reason === "user"
          )
            auto.onParentChange(event.data.sessionID);
        }
      })().catch(() => undefined);
      registrations.push(
        await ctx.tool.hook("execute.before", auto.beforeTool),
      );
      registrations.push(await ctx.tool.hook("execute.after", auto.afterTool));
      registrations.push(await ctx.session.hook("prompt", auto.onPrompt));
      registrations.push(await ctx.session.hook("context", auto.onContext));
      registrations.push(
        await ctx.session.hook("experimental.idle", async (event) => {
          await runner.onIdle(event);
          await auto.onIdle(event);
        }),
      );
      registrations.push(
        await ctx.command.transform((editor) => {
          editor.add(initHarnessEngineeringCommand(ctx.session));
          for (const pass of passes)
            editor.add(createCleanupCommand(runner, pass, [pass]));
          editor.add(
            createCleanupCommand(
              runner,
              {
                name: DESLOP_COMMAND_NAME,
                description: DESLOP_COMMAND_DESCRIPTION,
              },
              passes,
            ),
          );
        }),
      );
    } catch (error) {
      await dispose();
      throw error;
    }
    return dispose;
  },
});

export {
  ASK_AGENT_CONFIG,
  ASK_AGENT_DESCRIPTION,
  ASK_AGENT_NAME,
  ASK_AGENT_PROMPT,
} from "./agents/ask.js";
export {
  AUTO_AGENT_CONFIG,
  AUTO_AGENT_DESCRIPTION,
  AUTO_AGENT_NAME,
  AUTO_AGENT_PROMPT,
} from "./agents/auto.js";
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
