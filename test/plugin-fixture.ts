import assert from "node:assert/strict";
import { Agent, type Plugin, Skill } from "@opencode/plugin";
import type { CleanupIdle } from "../src/commands/session.js";
import {
  type CleanupProgress,
  DeslopProgressRpc,
  type ProgressResponse,
} from "../src/deslop-progress-rpc.js";
import plugin from "../src/index.js";

type Context = Plugin.Context;
type AgentTransform = Parameters<Context["agent"]["transform"]>[0];
type CommandTransform = Parameters<Context["command"]["transform"]>[0];
type AgentEditor = Parameters<AgentTransform>[0];
type EditableAgent = NonNullable<ReturnType<AgentEditor["get"]>>;
type Command = Parameters<Parameters<CommandTransform>[0]["add"]>[0];
type Invocation = Parameters<Command["execute"]>[0];
type Session = Pick<
  Context["session"],
  "get" | "create" | "prompt" | "wait" | "context" | "interrupt"
>;
type SessionInfo = Awaited<ReturnType<Session["get"]>>;
type GetSession = Parameters<Session["get"]>[0];
type CreateSession = NonNullable<Parameters<Session["create"]>[0]>;
type Prompt = Parameters<Session["prompt"]>[0];
type Permission = Parameters<Context["permission"]["assert"]>[0];
type Message = Awaited<ReturnType<Session["context"]>>[number];

export const sessionID = "ses_fixture" as Invocation["sessionID"];
export const childSessionID = "ses_fixture_child" as Invocation["sessionID"];
export const otherSessionID = "ses_fixture_other" as Invocation["sessionID"];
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

type Options = {
  directory?: string;
  assertPermission?: (input: Permission) => Promise<void>;
  createError?: Error;
  childDirectory?: (index: number) => string | undefined;
};

type Completion = {
  outcome?: SessionInfo["outcome"];
  text?: string;
  earlierText?: string;
  assistantFailed?: boolean;
  waitError?: Error;
};

export async function setupPlugin(options: Options = {}) {
  const agentTransforms: AgentTransform[] = [];
  const commandTransforms: CommandTransform[] = [];
  const parent = {
    ...parentSession,
    location: {
      directory: (options.directory ??
        "/fixture") as SessionInfo["location"]["directory"],
    },
  };
  const calls: Array<
    | { type: "get"; input: GetSession }
    | { type: "create"; input: CreateSession }
    | { type: "prompt"; input: Prompt }
  > = [];
  const permissions: Permission[] = [];
  const interruptions: string[] = [];
  const children = new Map<
    string,
    {
      info: SessionInfo;
      waiting: ReturnType<typeof Promise.withResolvers<Completion>>;
      completion?: Completion;
    }
  >();
  const prompts: Prompt[] = [];
  const waits: string[] = [];
  const subscribers = new Set<(sessionID: string) => void>();
  const admissions = new Map<number, (prompt: Prompt) => void>();
  let getProgress:
    | ((input: { sessionID: string }) => Promise<ProgressResponse>)
    | undefined;
  let onIdle: ((event: CleanupIdle) => Promise<void>) | undefined;
  const dispose = async () => {};
  const session: Session = {
    async get(input) {
      calls.push({ type: "get", input });
      if (input.sessionID === sessionID || input.sessionID === otherSessionID) {
        return { ...parent, id: input.sessionID };
      }
      const { info, completion } = child(input.sessionID);
      return completion?.outcome
        ? {
            ...info,
            outcome: completion.outcome,
            time: { ...info.time, busy: 1, idle: 2 },
          }
        : info;
    },
    async create(input) {
      assert.ok(input);
      calls.push({ type: "create", input });
      if (options.createError) throw options.createError;
      assert.ok(input.parentID);
      const index = children.size;
      const id = index === 0 ? childSessionID : `${childSessionID}_${index}`;
      const directory = options.childDirectory?.(index);
      const info = {
        ...parent,
        id,
        parentID: input.parentID,
        location: directory
          ? { directory: directory as SessionInfo["location"]["directory"] }
          : parent.location,
      };
      children.set(id, { info, waiting: Promise.withResolvers() });
      return info;
    },
    async prompt(input) {
      calls.push({ type: "prompt", input });
      const index = prompts.push(input) - 1;
      admissions.get(index)?.(input);
      admissions.delete(index);
      return {
        id: "msg_fixture",
        sessionID: input.sessionID,
        time: { created: 0 },
        type: "user",
        payload: { text: input.text },
        delivery: input.delivery ?? "steer",
      };
    },
    async wait({ sessionID }, { signal } = {}) {
      waits.push(sessionID);
      const current = child(sessionID);
      const abort = () =>
        current.waiting.resolve({ waitError: new Error("Wait aborted") });
      signal?.addEventListener("abort", abort, { once: true });
      try {
        const completion = await current.waiting.promise;
        if (completion.waitError) throw completion.waitError;
        current.completion = completion;
      } finally {
        signal?.removeEventListener("abort", abort);
      }
    },
    async context({ sessionID }) {
      const completion = child(sessionID).completion;
      assert.ok(completion);
      return [completion.earlierText, completion.text].flatMap(
        (text, index): Message[] =>
          text === undefined
            ? []
            : [
                {
                  time: { created: index },
                  id: `msg_fixture_${index}` as Message["id"],
                  type: "assistant",
                  agent: Agent.ID.make("build"),
                  model: sessionModel,
                  content: [{ type: "text", text }],
                  finish: completion.assistantFailed ? "error" : "stop",
                },
              ],
      );
    },
    async interrupt({ sessionID }) {
      interruptions.push(sessionID);
      return { interrupted: true };
    },
  };

  function child(id: string) {
    const current = children.get(id);
    assert.ok(current, `Unknown child ${id}`);
    return current;
  }

  const context = {
    location: {
      directory: parent.location.directory,
      project: {
        id: parent.projectID,
        directory: parent.location.directory,
        canonical: parent.location.directory,
      },
    },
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
    permission: {
      async assert(input: Permission) {
        permissions.push(input);
        await options.assertPermission?.(input);
      },
    },
    rpc: {
      async register(
        definition: typeof DeslopProgressRpc,
        handlers: {
          getProgress(input: { sessionID: string }): Promise<ProgressResponse>;
        },
      ) {
        assert.equal(
          definition.id,
          "n3ziniuka5.opencode-harness-engineering.deslop",
        );
        getProgress = handlers.getProgress;
        return {
          dispose: async () => {
            getProgress = undefined;
          },
          events: {
            async emit(name: string, payload: { sessionID: string }) {
              assert.equal(name, "changed");
              for (const subscriber of subscribers)
                subscriber(payload.sessionID);
            },
          },
        };
      },
    },
    session: {
      ...session,
      async hook(name: string, handler: typeof onIdle) {
        assert.equal(name, "experimental.idle");
        onIdle = handler;
        return {
          dispose: async () => {
            onIdle = undefined;
          },
        };
      },
    },
  };
  const teardown = await plugin.setup(context as unknown as Context);

  async function snapshot(id = sessionID) {
    assert.ok(getProgress, "Expected progress RPC to be registered");
    return (await getProgress({ sessionID: id })).snapshot;
  }

  return {
    calls,
    permissions,
    interruptions,
    prompts,
    snapshot,
    waits,
    async waitForDelegate(owner: Invocation["sessionID"]) {
      assert.ok(onIdle);
      const delegate = await session.create({
        parentID: owner,
        agent: "explore",
      });
      return {
        id: delegate.id,
        idle: onIdle({
          sessionID: owner,
          background: [
            {
              kind: "subagent",
              sessionID: owner,
              childSessionID: delegate.id as Invocation["sessionID"],
              agent: "explore",
              description: "Retrieve test facts",
            },
          ],
        }),
      };
    },
    dispose: async () => {
      await teardown?.();
    },
    whenAdmitted(index: number) {
      const admitted = prompts[index];
      if (admitted) return Promise.resolve(admitted);
      const pending = Promise.withResolvers<Prompt>();
      admissions.set(index, pending.resolve);
      return pending.promise;
    },
    complete(
      id: string,
      completion: Completion = {
        outcome: "succeeded",
        text: "No eligible work.\nDeslop result: completed",
      },
    ) {
      child(id).waiting.resolve(completion);
    },
    whenProgress(
      predicate: (snapshot: CleanupProgress | null) => boolean,
      id = sessionID,
    ) {
      const pending = Promise.withResolvers<CleanupProgress | null>();
      const inspect = (changed: string) => {
        if (changed !== id) return;
        void snapshot(id).then((value) => {
          if (!predicate(value)) return;
          subscribers.delete(inspect);
          pending.resolve(value);
        }, pending.reject);
      };
      subscribers.add(inspect);
      inspect(id);
      return pending.promise;
    },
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
