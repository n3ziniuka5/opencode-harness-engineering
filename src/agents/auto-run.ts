import { Model, type Plugin } from "@opencode/plugin";
import type { AutoRecovery } from "../commands/deslop-run.js";
import {
  awaitCleanupDelegates,
  type CleanupIdle,
  resultMarker,
  type SessionID,
} from "../commands/session.js";
import type { CleanupProgress } from "../deslop-progress-rpc.js";
import { AUTO_AGENT_NAME } from "./auto.js";
import { PREFERRED_BUILD_MODEL } from "./build-model.js";

type ToolHook = import("@opencode/plugin/promise/tool").ToolHooks;
type SessionHook = import("@opencode/plugin/promise/session").SessionHooks;
type Session = Plugin.Context["session"];
type SessionInfo = Awaited<ReturnType<Session["get"]>>;
type History = Awaited<ReturnType<Session["context"]>>;
type BuildCall = ToolHook["execute.before"];

type Candidate = {
  call: Pick<BuildCall, "sessionID" | "messageID" | "id" | "agent">;
  prompt: string;
  description: string;
  controller: AbortController;
  origin?: { parent: SessionInfo; messageID: History[number]["id"] };
  build?: {
    id: SessionID;
    messageID: SessionHook["prompt"]["messageID"];
    linked?: true;
  };
  parentSteers: Set<History[number]["id"]>;
  cleanupClaimStarted?: boolean;
  superseded?: boolean;
  checking?: boolean;
};

type StartCleanup = (
  sessionID: BuildCall["sessionID"],
  recovery: AutoRecovery,
) => Promise<{ completion: Promise<CleanupProgress> }>;

const NATIVE_PREFIX = "You are a subagent spawned by another session.\n";
const IMPLEMENT = "implement ";
const BUILD_INSTRUCTION = `The plan path is relative to the worktree root. This is the implementation and verification phase. Leave the changes uncommitted for cleanup and normally unstaged. If the plan includes final staging, committing, pushing, publishing, or deployment, leave those delivery steps to a separate Build handoff after cleanup.

Report what you verified and name any outstanding check and its prerequisite. Choose the result based on implementation and required verification; deferred delivery is outside this phase.
- completed: all implementation work is complete and all required checks passed.
- verification-blocked: all implementation work is complete, but an unmet prerequisite prevents completing one or more required checks. No known failure requires additional implementation work.
- blocked: a blocker prevents completing or confirming the implementation work itself.
- failed: implementation failed or a required check returned a failure.

End your final reply with exactly one plain, unquoted, unfenced line for the actual outcome:
Auto build result: completed
Auto build result: verification-blocked
Auto build result: blocked
Auto build result: failed`;

function isPlanPath(path: string) {
  return (
    /\.md$/i.test(path) &&
    path === path.trim() &&
    !/^[a-z]:|[\\\p{Cc}\u2028\u2029]/iu.test(path) &&
    path.split("/").every((part) => part && part !== "." && part !== "..")
  );
}

function samePlace(a: SessionInfo, b: SessionInfo) {
  return (
    a.location.directory === b.location.directory && a.subpath === b.subpath
  );
}

function cleanupStatus(
  progress: CleanupProgress,
  verificationBlocked: boolean,
): string {
  const stop = progress.passes.find((pass) => pass.status !== "succeeded");
  if (!stop) {
    const outcome = verificationBlocked
      ? "complete with verification blocked"
      : "complete";
    return `${outcome}. All three uncommitted cleanup passes finished.`;
  }
  if (stop.status === "cancelled")
    return `interrupted during /${stop.command}. Review the edits left by the run.`;
  if (stop.reason === "cleanup_blocked")
    return `blocked in /${stop.command}. See its report for the prerequisite.`;
  return `failed or unconfirmed in /${stop.command}. See its report and the cleanup sidebar before reviewing.`;
}

export function createAutoRun(ctx: Plugin.Context, startCleanup: StartCleanup) {
  const candidates = new Map<SessionID, Candidate>();
  const builds = new Map<SessionID, Candidate>();
  let disposed = false;

  function release(candidate: Candidate) {
    candidates.delete(candidate.call.sessionID);
    if (candidate.build) builds.delete(candidate.build.id);
    candidate.controller.abort();
  }

  async function report(id: SessionID, status: string) {
    if (disposed) return;
    try {
      await ctx.session.synthetic({
        sessionID: id,
        description: "Auto cleanup status",
        text: `Auto cleanup status: ${status}`,
      });
    } catch {
      // The parent may have closed. The runner's progress remains authoritative.
    }
  }

  function turnHistory(
    candidate: Candidate,
    parent: SessionInfo,
    history: History,
  ) {
    const { call, origin } = candidate;
    if (
      !origin ||
      disposed ||
      candidate.controller.signal.aborted ||
      candidate.superseded ||
      parent.agent !== AUTO_AGENT_NAME ||
      parent.revert ||
      !samePlace(parent, origin.parent)
    )
      return;
    const userIndex = history.findIndex(
      (message) => message.type === "user" && message.id === origin.messageID,
    );
    const toolIndex = history.findIndex(
      (message) => message.id === call.messageID,
    );
    if (userIndex < 0 || toolIndex <= userIndex) return;

    const invalidated = history.some((message, index) => {
      if (index <= userIndex) return false;
      switch (message.type) {
        case "user":
          return index < toolIndex || !candidate.parentSteers.has(message.id);
        case "idle":
          return message.outcome !== "succeeded";
        case "agent-switched":
          return message.agent !== AUTO_AGENT_NAME;
        default:
          return false;
      }
    });
    if (!invalidated) return history.slice(toolIndex + 1);
  }

  async function currentTurn(candidate: Candidate) {
    const { signal } = candidate.controller;
    if (candidate.superseded || signal.aborted) return;
    const input = { sessionID: candidate.call.sessionID };
    const [parent, history] = await Promise.all([
      ctx.session.get(input, { signal }),
      ctx.session.context(input, { signal }),
    ]);
    return turnHistory(candidate, parent, history);
  }

  async function runCleanup(
    candidate: Candidate,
    verificationBlockedFor: SessionID | undefined,
  ) {
    const id = candidate.call.sessionID;
    const recovery: AutoRecovery = {
      async isCurrent() {
        if (disposed || candidate.superseded) return false;
        try {
          const history = await currentTurn(candidate);
          return history !== undefined && !disposed && !candidate.superseded;
        } catch {
          return false;
        }
      },
      assertBuildAllowed(signal) {
        signal.throwIfAborted();
        return ctx.permission.assert({
          sessionID: id,
          agent: candidate.call.agent,
          action: "subagent",
          resources: ["build"],
          save: [],
        });
      },
    };
    let status: string | undefined;
    try {
      if (disposed || candidate.superseded) return;
      const {
        providerID,
        id: modelID,
        variant,
      } = Model.Ref.parse(PREFERRED_BUILD_MODEL);
      const { data: catalog } = await ctx.model.list({ types: ["chat"] });
      if (disposed || candidate.superseded) return;
      if (
        !catalog.some(
          (entry) =>
            entry.providerID === providerID &&
            entry.id === modelID &&
            entry.variants.some((item) => item.id === variant),
        )
      ) {
        status = `blocked. ${PREFERRED_BUILD_MODEL} is unavailable. Check the model configuration before running /deslop uncommitted manually.`;
        return;
      }
      try {
        await recovery.assertBuildAllowed(candidate.controller.signal);
      } catch {
        status = "blocked. Build delegation was not approved for cleanup.";
        return;
      }
      if (!(await recovery.isCurrent())) return;
      const run = await startCleanup(id, recovery);
      status = cleanupStatus(
        await run.completion,
        verificationBlockedFor !== undefined,
      );
    } catch {
      status =
        "blocked. Bundled /deslop could not start. Check the cleanup sidebar; run /deslop uncommitted manually if needed.";
    } finally {
      const currentStatus =
        status && (await recovery.isCurrent()) ? status : undefined;
      // The terminal notice can wake Auto and immediately prompt Build again.
      release(candidate);
      if (currentStatus && !candidate.superseded) {
        await report(
          id,
          verificationBlockedFor
            ? `${currentStatus} See the Build ${verificationBlockedFor} report for the blocked required checks and their prerequisites. Any requested delivery remains pending.`
            : currentStatus,
        );
      }
    }
  }

  return {
    async beforeTool(event: ToolHook["execute.before"]) {
      if (
        disposed ||
        event.tool !== "subagent" ||
        event.agent !== AUTO_AGENT_NAME ||
        !event.input ||
        typeof event.input !== "object" ||
        !("agent" in event.input) ||
        event.input.agent !== "build"
      )
        return;
      const input = event.input as {
        prompt?: unknown;
        description?: unknown;
        sessionID?: unknown;
        model?: string;
      };
      input.model = PREFERRED_BUILD_MODEL;
      if (candidates.has(event.sessionID))
        throw new Error(
          "Auto already has an initial Build or cleanup in progress. Wait for its result before delegating more edits.",
        );
      const prompt = input.prompt;
      if (
        (input.sessionID !== undefined && input.sessionID !== "") ||
        typeof prompt !== "string" ||
        !prompt.startsWith(IMPLEMENT)
      )
        return;
      if (!isPlanPath(prompt.slice(IMPLEMENT.length)))
        throw new Error(
          "Auto requires one literal worktree-relative Markdown path in the initial Build handoff.",
        );

      const candidate: Candidate = {
        call: {
          sessionID: event.sessionID,
          id: event.id,
          messageID: event.messageID,
          agent: event.agent,
        },
        prompt,
        description:
          typeof input.description === "string" ? input.description : "",
        controller: new AbortController(),
        parentSteers: new Set(),
      };
      candidates.set(event.sessionID, candidate);
      const route = { sessionID: event.sessionID };
      try {
        const [parent, history] = await Promise.all([
          ctx.session.get(route),
          ctx.session.context(route),
        ]);
        const user = history.findLast((message) => message.type === "user");
        if (user && parent.location.directory === ctx.location.directory)
          candidate.origin = { parent, messageID: user.id };
        if (!turnHistory(candidate, parent, history))
          throw new Error(
            "Auto could not confirm the initiating user turn for Build.",
          );
      } catch (error) {
        release(candidate);
        throw error;
      }
    },

    afterTool(event: ToolHook["execute.after"]) {
      const candidate = candidates.get(event.sessionID);
      if (
        !candidate ||
        event.tool !== "subagent" ||
        event.agent !== AUTO_AGENT_NAME ||
        event.id !== candidate.call.id ||
        event.messageID !== candidate.call.messageID
      )
        return;
      const { build } = candidate;
      const result = event.status === "completed" ? event.result : undefined;
      const output = result?.output;
      if (
        build?.id &&
        typeof output === "object" &&
        output !== null &&
        "sessionID" in output &&
        output.sessionID === build.id &&
        "status" in output &&
        output.status === "running" &&
        result?.metadata?.sessionID === build.id &&
        result.metadata.status === "running"
      ) {
        build.linked = true;
      } else {
        release(candidate);
      }
    },

    async onPrompt(event: SessionHook["prompt"]) {
      const existing =
        candidates.get(event.sessionID) ?? builds.get(event.sessionID);
      if (existing) {
        if (
          event.sessionID === existing.call.sessionID &&
          event.delivery === "steer" &&
          existing.build &&
          !existing.cleanupClaimStarted &&
          !existing.superseded
        ) {
          existing.parentSteers.add(event.messageID);
        } else {
          existing.superseded = true;
        }
        return;
      }

      const text = event.prompt.text;
      const literal = text.startsWith(NATIVE_PREFIX)
        ? text.slice(NATIVE_PREFIX.length)
        : text;
      if (
        !literal.startsWith(IMPLEMENT) ||
        ![...candidates.values()].some(
          (candidate) => !candidate.build && candidate.prompt === literal,
        )
      )
        return;
      const child = await ctx.session.get({ sessionID: event.sessionID });
      const candidate = child.parentID && candidates.get(child.parentID);
      if (
        !candidate ||
        !candidate.origin ||
        candidate.build ||
        child.agent !== "build" ||
        child.title !== candidate.description ||
        child.outcome ||
        child.time.busy !== undefined ||
        child.time.idle !== undefined ||
        !samePlace(child, candidate.origin.parent) ||
        candidate.prompt !== literal
      )
        return;
      event.prompt.text = literal;
      candidate.build = { id: child.id, messageID: event.messageID };
      builds.set(child.id, candidate);
    },

    onContext(event: SessionHook["context"]) {
      if (event.agent === AUTO_AGENT_NAME) {
        const candidate = candidates.get(event.sessionID);
        if (!candidate) return;
        const phase = candidate.cleanupClaimStarted
          ? "Automatic cleanup is starting, running, or stopping."
          : "The initial Build or confirmation of its result is in progress.";
        event.system.push({
          type: "text",
          text: `Auto edit gate is active. ${phase} Wait for it to clear before delegating more edits or delivery.`,
        });
      } else if (event.agent === "build") {
        const candidate = builds.get(event.sessionID);
        if (candidate && !candidate.superseded)
          event.system.push({ type: "text", text: BUILD_INSTRUCTION });
      }
    },

    async onIdle(event: CleanupIdle) {
      const ownBuild = builds.get(event.sessionID);
      if (ownBuild) {
        const { signal } = ownBuild.controller;
        try {
          await awaitCleanupDelegates(ctx.session, event, signal);
        } catch (error) {
          if (!signal.aborted) throw error;
        }
        return;
      }

      const candidate = candidates.get(event.sessionID);
      if (!candidate || candidate.checking) return;
      if (!candidate.build?.linked) {
        release(candidate);
        return;
      }
      const { id: childID } = candidate.build;
      if (
        event.background.some(
          (job) =>
            job.sessionID === childID ||
            (job.kind === "subagent" && job.childSessionID === childID),
        )
      )
        return;
      candidate.checking = true;
      const id = event.sessionID;
      try {
        const history = await currentTurn(candidate);
        if (!history) {
          release(candidate);
          return;
        }
        const notice = history.findLast(
          (message) =>
            message.type === "synthetic" &&
            message.metadata?.source === "subagent" &&
            message.metadata.childID === childID,
        );
        const header = `<background-result kind="subagent" sessionID="${childID}"`;
        // A report may still be in the outbox. The native notice wakes the parent.
        if (
          !notice ||
          notice.type !== "synthetic" ||
          notice.text.startsWith(`${header} state="running" `)
        ) {
          candidate.checking = false;
          return;
        }
        const marker = await buildResult(candidate, notice, header);
        if (candidate.superseded || disposed) {
          release(candidate);
          return;
        }
        const verificationBlocked = marker === "verification-blocked";
        if (marker !== "completed" && !verificationBlocked) {
          release(candidate);
          const status =
            marker === "blocked"
              ? `blocked. Cleanup did not start for Build ${childID} because Build did not confirm development was complete. See that Build report for the prerequisite and review any partial edits.`
              : `blocked. The initial Build ${marker ?? "could not be confirmed"}. See its linked report and review any partial edits.`;
          await report(id, status);
          return;
        }

        const key = `auto/cleanup-attempt/v1/${id}`;
        const claim = await ctx.storage.get(key);
        const current = await currentTurn(candidate);
        if (!current || disposed || candidate.superseded) {
          release(candidate);
          return;
        }
        if (claim !== undefined) {
          release(candidate);
          await report(
            id,
            "blocked. This session already claimed its automatic attempt. Use /deslop uncommitted for another run.",
          );
          return;
        }
        candidate.cleanupClaimStarted = true;
        await ctx.storage.set(key, true);
        void runCleanup(candidate, verificationBlocked ? childID : undefined);
      } catch {
        release(candidate);
        await report(
          id,
          "blocked. The initial Build or cleanup claim could not be verified. Review the linked Build before running /deslop uncommitted manually.",
        );
      }
    },

    dispose() {
      disposed = true;
      for (const candidate of candidates.values()) release(candidate);
    },
  };

  async function buildResult(
    { build, origin, controller, prompt }: Candidate,
    notice: Extract<History[number], { type: "synthetic" }>,
    header: string,
  ) {
    if (!build || !origin) return;
    const route = { sessionID: build.id };
    const options = { signal: controller.signal };
    const child = await ctx.session.get(route, options);
    if (
      child.parentID !== origin.parent.id ||
      child.agent !== "build" ||
      child.revert ||
      !samePlace(child, origin.parent) ||
      child.time.idle === undefined ||
      child.time.idle < (child.time.busy ?? 0)
    )
      return;
    if (
      child.outcome === "interrupted" &&
      notice.metadata?.state === "cancelled"
    )
      return "was interrupted";
    if (child.outcome === "failed" && notice.metadata?.state === "error")
      return "failed";
    if (child.outcome !== "succeeded" || notice.metadata?.state !== "completed")
      return;

    const history = await ctx.session.context(route, options);
    const admission = history.findLastIndex(
      (message) => message.type === "user",
    );
    const user = history[admission];
    if (
      user?.type !== "user" ||
      user.id !== build.messageID ||
      user.text !== prompt
    )
      return;
    const execution = history.slice(admission + 1);
    if (
      execution.some(
        (message) => message.type === "idle" && message.outcome !== "succeeded",
      )
    )
      return;
    const response = execution.findLast(
      (message) => message.type === "assistant",
    );
    if (
      !response ||
      response.agent !== "build" ||
      !response.finish ||
      response.error ||
      response.finish === "error"
    )
      return;
    const text = response.content
      .flatMap((part) => (part.type === "text" && part.text ? [part.text] : []))
      .join("\n\n");
    if (
      notice.text !==
      `${header} state="completed" description="${notice.description}">\n${text}\n</background-result>`
    )
      return;
    return resultMarker(text, "Auto build");
  }
}
