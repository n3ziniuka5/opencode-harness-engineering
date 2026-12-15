import assert from "node:assert/strict";
import { Agent, Model, type Plugin, Skill } from "@opencode/plugin";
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
  "get" | "create" | "prompt" | "wait" | "context" | "interrupt" | "list"
>;
type SessionInfo = Awaited<ReturnType<Session["get"]>>;
type GetSession = Parameters<Session["get"]>[0];
type CreateSession = NonNullable<Parameters<Session["create"]>[0]>;
type Prompt = Parameters<Session["prompt"]>[0];
type Permission = Parameters<Context["permission"]["assert"]>[0];
type Message = Awaited<ReturnType<Session["context"]>>[number];
type SessionHooks = import("@opencode/plugin/promise/session").SessionHooks;
type ToolHooks = import("@opencode/plugin/promise/tool").ToolHooks;
type Synthetic = Parameters<Context["session"]["synthetic"]>[0];
type SessionEvent =
  | {
      type: "session.execution.interrupted";
      data: { sessionID: typeof sessionID; reason: "user" };
    }
  | {
      type: "session.execution.started" | "session.execution.succeeded";
      data: { sessionID: typeof sessionID };
    };
type Handlers<Hooks> = {
  [Name in keyof Hooks]?: (event: Hooks[Name]) => void | Promise<void>;
};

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
  parentAgent?: string;
  parentModel?: SessionInfo["model"];
  models?: readonly {
    providerID: string;
    id: string;
    variants: readonly { id: string }[];
  }[];
  storage?: Map<string, unknown>;
  assertPermission?: (input: Permission) => Promise<void>;
  beforePromptAdmission?: (input: Prompt) => Promise<void>;
  deliverSynthetic?: (input: Synthetic) => Promise<void>;
  createError?: Error;
  childDirectory?: (index: number) => string | undefined;
};

type Completion = {
  outcome?: SessionInfo["outcome"];
  idleAt?: number;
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
    agent: Agent.ID.make(options.parentAgent ?? "ask"),
    model: options.parentModel ?? sessionModel,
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
  const storage = options.storage ?? new Map<string, unknown>();
  const parentHistory: Message[] = [];
  const synthetic: Synthetic[] = [];
  const statuses = new Map<number, (status: Synthetic) => void>();
  const children = new Map<
    string,
    {
      info: SessionInfo;
      waiting: ReturnType<typeof Promise.withResolvers<Completion>>;
      completion?: Completion;
      history: Message[];
    }
  >();
  const prompts: Prompt[] = [];
  const waits: string[] = [];
  const subscribers = new Set<(sessionID: string) => void>();
  const admissions = new Map<number, (prompt: Prompt) => void>();
  let getProgress:
    | ((input: { sessionID: string }) => Promise<ProgressResponse>)
    | undefined;
  const sessionHooks: Handlers<SessionHooks> = {};
  const toolHooks: Handlers<ToolHooks> = {};
  let publishEvent: ((event: SessionEvent) => void) | undefined;
  let nextMessage = 0;
  function messageID() {
    return `msg_fixture_${++nextMessage}` as Message["id"];
  }
  function assistant(text: string, agent = "build", failed = false): Message {
    return {
      time: { created: nextMessage },
      id: messageID(),
      type: "assistant",
      agent: Agent.ID.make(agent),
      model: sessionModel,
      content: [{ type: "text", text }],
      finish: failed ? "error" : "stop",
    };
  }

  function recordOutcome(id: string, outcome: SessionInfo["outcome"]) {
    const current = child(id);
    current.completion = { outcome };
  }

  function recordCompletionHistory(id: string, completion: Completion) {
    const current = child(id);
    for (const text of [completion.earlierText, completion.text])
      if (text !== undefined)
        current.history.push(
          assistant(text, current.info.agent, completion.assistantFailed),
        );
    if (completion.outcome)
      current.history.push({
        id: messageID(),
        type: "idle",
        time: { created: completion.idleAt ?? 2 },
        outcome: completion.outcome,
      });
  }

  async function onIdle(event: CleanupIdle) {
    assert.ok(sessionHooks["experimental.idle"]);
    await sessionHooks["experimental.idle"](event);
  }

  function whenSynthetic(index = 0) {
    const notice = synthetic[index];
    if (notice) return Promise.resolve(notice);
    const pending = Promise.withResolvers<Synthetic>();
    statuses.set(index, pending.resolve);
    return pending.promise;
  }
  const session: Session = {
    async list(input) {
      return {
        data: [...children.values()]
          .map(({ info }) => info)
          .filter((child) => child.parentID === input?.parentID),
        cursor: {},
      };
    },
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
      const id = (
        index === 0 ? childSessionID : `${childSessionID}_${index}`
      ) as SessionInfo["id"];
      const directory = options.childDirectory?.(index);
      const info = {
        ...parent,
        id,
        parentID: input.parentID,
        agent: Agent.ID.make(input.agent ?? "build"),
        ...(input.title != null && { title: input.title }),
        ...(input.model != null && { model: input.model }),
        location: directory
          ? { directory: directory as SessionInfo["location"]["directory"] }
          : parent.location,
      };
      children.set(id, { info, waiting: Promise.withResolvers(), history: [] });
      return info;
    },
    async prompt(input, { signal } = {}) {
      signal?.throwIfAborted();
      const id = messageID();
      const event = {
        sessionID: input.sessionID,
        messageID: id,
        prompt: { text: input.text },
        delivery: input.delivery ?? "steer",
      } as SessionHooks["prompt"];
      await sessionHooks.prompt?.(event);
      input = { ...input, text: event.prompt.text };
      if (options.beforePromptAdmission)
        await options.beforePromptAdmission(input);
      signal?.throwIfAborted();
      calls.push({ type: "prompt", input });
      const index = prompts.push(input) - 1;
      admissions.get(index)?.(input);
      admissions.delete(index);
      const history =
        input.sessionID === sessionID
          ? parentHistory
          : child(input.sessionID).history;
      history.push({
        id,
        type: "user",
        text: input.text,
        time: { created: nextMessage },
      });
      return {
        id,
        sessionID: input.sessionID,
        time: { created: 0 },
        type: "user",
        payload: { text: input.text },
        delivery: input.delivery ?? "steer",
      };
    },
    async wait({ sessionID }, { signal } = {}) {
      signal?.throwIfAborted();
      waits.push(sessionID);
      const current = child(sessionID);
      const cancelled = Promise.withResolvers<never>();
      const abort = () => cancelled.reject(signal?.reason);
      signal?.addEventListener("abort", abort, { once: true });
      try {
        const completion = await Promise.race([
          current.waiting.promise,
          cancelled.promise,
        ]);
        if (completion.waitError) throw completion.waitError;
      } finally {
        signal?.removeEventListener("abort", abort);
      }
    },
    async context({ sessionID }) {
      return [
        ...(sessionID === parent.id ? parentHistory : child(sessionID).history),
      ];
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
        return {
          dispose: async () => {
            agentTransforms.splice(agentTransforms.indexOf(run), 1);
          },
        };
      },
    },
    command: {
      async transform(run: CommandTransform) {
        commandTransforms.push(run);
        return {
          dispose: async () => {
            commandTransforms.splice(commandTransforms.indexOf(run), 1);
          },
        };
      },
    },
    storage: {
      async get(key: string) {
        return storage.get(key);
      },
      async set(key: string, value: unknown) {
        storage.set(key, value);
      },
    },
    event: {
      async *subscribe({ signal }: { signal: AbortSignal }) {
        let next = Promise.withResolvers<SessionEvent | undefined>();
        const stop = () => next.resolve(undefined);
        signal.addEventListener("abort", stop, { once: true });
        try {
          while (!signal.aborted) {
            publishEvent = next.resolve;
            const event = await next.promise;
            if (!event) return;
            next = Promise.withResolvers();
            yield event;
          }
        } finally {
          signal.removeEventListener("abort", stop);
        }
      },
    },
    model: {
      async list() {
        return {
          location: parent.location,
          data: options.models ?? [
            { ...sessionModel, variants: [{ id: "high" }] },
          ],
        };
      },
    },
    tool: {
      async hook<Name extends keyof ToolHooks>(
        name: Name,
        handler: NonNullable<Handlers<ToolHooks>[Name]>,
      ) {
        toolHooks[name] = handler;
        return {
          dispose: async () => {
            delete toolHooks[name];
          },
        };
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
      async synthetic(input: Synthetic) {
        await options.deliverSynthetic?.(input);
        const index = synthetic.push(input) - 1;
        statuses.get(index)?.(input);
        statuses.delete(index);
      },
      async hook<Name extends keyof SessionHooks>(
        name: Name,
        handler: NonNullable<Handlers<SessionHooks>[Name]>,
      ) {
        sessionHooks[name] = handler;
        return {
          dispose: async () => {
            delete sessionHooks[name];
          },
        };
      },
    },
  };
  let teardown = await plugin.setup(context as unknown as Context);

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
    parent,
    parentHistory,
    session,
    storage,
    synthetic,
    whenSynthetic,
    toolHooks,
    onIdle,
    executionEvent(
      id: string,
      type: "session.execution.started" | "session.execution.succeeded",
    ) {
      publishEvent?.({ type, data: { sessionID: id as typeof sessionID } });
    },
    interruptParent() {
      parentHistory.push({
        id: messageID(),
        type: "idle",
        outcome: "interrupted",
        time: { created: nextMessage },
      });
      publishEvent?.({
        type: "session.execution.interrupted",
        data: { sessionID, reason: "user" },
      });
    },
    async reload() {
      await teardown?.();
      teardown = await plugin.setup(context as unknown as Context);
    },
    recordToolTurn(agent?: string) {
      const message = assistant("", agent);
      parentHistory.push(message);
      return message.id;
    },
    async contextSystem(
      id: SessionHooks["context"]["sessionID"],
      agent = "build",
    ) {
      const event: SessionHooks["context"] = {
        sessionID: id,
        agent: Agent.ID.make(agent),
        system: [],
        model: Model.Ref.parse("openai/gpt-6.2-sol#high"),
        messages: [],
        options: {},
        tools: {},
      };
      await sessionHooks.context?.(event);
      return event.system;
    },
    nativeReport(
      id: string,
      text: string,
      state = "completed",
      renderedState = state,
    ) {
      const description = child(id).info.title;
      parentHistory.push({
        id: messageID(),
        type: "synthetic",
        text: `<background-result kind="subagent" sessionID="${id}" state="${renderedState}" description="${description}">\n${text}\n</background-result>`,
        metadata: { source: "subagent", childID: id, agent: "Build", state },
        ...(description !== undefined && { description }),
        time: { created: nextMessage },
      });
    },
    async waitForDelegate(owner: Invocation["sessionID"]) {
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
    recordOutcome,
    recordCompletionHistory,
    finishShell(id: string, shellID: string) {
      child(id).history.push({
        id: messageID(),
        type: "synthetic",
        time: { created: nextMessage },
        text: "The detached fixture command exited.",
        metadata: { source: "shell", state: "completed", shellID },
      });
    },
    holdWait(id: string) {
      child(id).waiting = Promise.withResolvers();
    },
    releaseWait(id: string, completion: Completion = {}) {
      child(id).waiting.resolve(completion);
    },
    complete(
      id: string,
      completion: Completion = {
        outcome: "succeeded",
        text: "No eligible work.\nDeslop result: completed",
      },
    ) {
      recordOutcome(id, completion.outcome);
      recordCompletionHistory(id, completion);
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
