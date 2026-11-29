import assert from "node:assert/strict";
import { Agent, type Plugin, Skill } from "@opencode/plugin";
import plugin from "../src/index.js";

type Context = Plugin.Context;
type AgentTransform = Parameters<Context["agent"]["transform"]>[0];
type CommandTransform = Parameters<Context["command"]["transform"]>[0];
type AgentEditor = Parameters<AgentTransform>[0];
type EditableAgent = NonNullable<ReturnType<AgentEditor["get"]>>;
type Command = Parameters<Parameters<CommandTransform>[0]["add"]>[0];
type Invocation = Parameters<Command["execute"]>[0];
type Session = Pick<Context["session"], "switchAgent" | "prompt">;
type Prompt = Parameters<Session["prompt"]>[0];
type Switch = Parameters<Session["switchAgent"]>[0];

export function defaultAgent(id: string) {
  return structuredClone(
    Agent.Info.default(Agent.ID.make(id)),
  ) as EditableAgent;
}

export async function setupPlugin(switchError?: Error) {
  const agentTransforms: AgentTransform[] = [];
  const commandTransforms: CommandTransform[] = [];
  const calls: Array<
    { type: "switch"; input: Switch } | { type: "prompt"; input: Prompt }
  > = [];
  const dispose = async () => {};
  const session: Session = {
    async switchAgent(input) {
      calls.push({ type: "switch", input });
      if (switchError) throw switchError;
    },
    async prompt(input) {
      calls.push({ type: "prompt", input });
      return {
        id: "msg_fixture",
        sessionID: input.sessionID,
        time: { created: 0 },
        type: "user",
        payload: { text: input.text },
        delivery: input.delivery ?? "steer",
      };
    },
  };
  const context = {
    agent: {
      async transform(run: AgentTransform) {
        agentTransforms.push(run);
        return { dispose };
      },
    },
    command: {
      async transform(run: CommandTransform) {
        commandTransforms.push(run);
        return { dispose };
      },
    },
    session,
  } satisfies {
    agent: Pick<Context["agent"], "transform">;
    command: Pick<Context["command"], "transform">;
    session: Session;
  };
  await plugin.setup(context as Context);

  return {
    calls,
    agents(...seed: EditableAgent[]) {
      const agents = new Map<string, EditableAgent>(
        seed.map((agent) => [agent.id, agent]),
      );
      let nominated: string | undefined;
      const editor: AgentEditor = {
        list: () => [...agents.values()],
        get: (id) => agents.get(id),
        default: (id) => {
          nominated = id;
        },
        remove: (id) => {
          agents.delete(id);
        },
        update(id, update) {
          const agent = agents.get(id) ?? defaultAgent(id);
          update(agent);
          agents.set(id, agent);
        },
      };
      for (const run of agentTransforms) run(editor);
      return { agents, nominated };
    },
    command(name: string) {
      const commands = new Map<string, Command>();
      for (const run of commandTransforms) {
        run({ add: (command) => commands.set(command.name, command) });
      }
      const command = commands.get(name);
      assert.ok(command, `Expected /${name} to be registered`);
      return command;
    },
  };
}

export const sessionID = "ses_fixture" as Invocation["sessionID"];

export function invoke(
  text: string,
  delivery: Invocation["delivery"] = "queue",
) {
  return {
    sessionID,
    prompt: {
      text,
      files: [{ uri: "file:///fixture/README.md", description: "example" }],
      agents: [{ name: "explore" }],
      skills: [{ id: Skill.ID.make("fixture") }],
    },
    delivery,
  } satisfies Invocation;
}
