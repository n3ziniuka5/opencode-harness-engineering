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
type Session = Pick<Context["session"], "get" | "create" | "prompt">;
type SessionInfo = Awaited<ReturnType<Session["get"]>>;
type GetSession = Parameters<Session["get"]>[0];
type CreateSession = NonNullable<Parameters<Session["create"]>[0]>;
type Prompt = Parameters<Session["prompt"]>[0];

export const sessionID = "ses_fixture" as Invocation["sessionID"];
export const childSessionID = "ses_fixture_child" as Invocation["sessionID"];
export const sessionModel = {
  providerID: "openai",
  id: "gpt-6.2-sol",
  variant: "high",
};

const parentSession: SessionInfo = {
  id: sessionID,
  agent: Agent.ID.make("ask"),
  model: sessionModel,
  projectID: "fixture" as SessionInfo["projectID"],
  location: { directory: "/fixture" as SessionInfo["location"]["directory"] },
  time: { created: 0, updated: 0 },
  cost: 0 as SessionInfo["cost"],
  tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
};

export function defaultAgent(id: string) {
  return structuredClone(
    Agent.Info.default(Agent.ID.make(id)),
  ) as EditableAgent;
}

export async function setupPlugin(createError?: Error) {
  const agentTransforms: AgentTransform[] = [];
  const commandTransforms: CommandTransform[] = [];
  const calls: Array<
    | { type: "get"; input: GetSession }
    | { type: "create"; input: CreateSession }
    | { type: "prompt"; input: Prompt }
  > = [];
  const dispose = async () => {};
  const session: Session = {
    async get(input) {
      calls.push({ type: "get", input });
      assert.equal(input.sessionID, sessionID);
      return parentSession;
    },
    async create(input) {
      assert.ok(input);
      calls.push({ type: "create", input });
      if (createError) throw createError;
      return { ...parentSession, id: childSessionID, parentID: sessionID };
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
