import { Model, type Plugin } from "@opencode/plugin";
import type { AutoRecovery } from "../commands/deslop-run.js";
import {
  awaitCleanupDelegates,
  type CleanupIdle,
  recordedExecution,
  resultMarker,
  ResultWatch,
  type SessionID,
  settledOutcome,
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
  readonly planPath: string;
  description: string;
  controller: AbortController;
  stop: AbortController;
  watch: ResultWatch;
  origin?: { parent: SessionInfo; messageID: History[number]["id"] };
  build?: {
    id: SessionID;
    messageID: SessionHook["prompt"]["messageID"];
    linked?: true;
    waitingForIdle?: true;
    ended?: true;
  };
  parentSteers: Set<History[number]["id"]>;
  phase: "observing" | "checking" | "claimed";
};

type BuildDecision =
  | { kind: "eligible"; verificationBlocked: boolean }
  | { kind: "ineligible"; status: string }
  | { kind: "superseded" };

type StartCleanup = (
  sessionID: BuildCall["sessionID"],
  recovery: AutoRecovery,
) => Promise<{ completion: Promise<CleanupProgress> }>;

type WriterStatus = (
  sessionID: SessionID,
  recheck?: boolean,
) => string | undefined;

const NATIVE_PREFIX = "You are a subagent spawned by another session.\n";
const IMPLEMENT = "implement ";
const BUILD_INSTRUCTION = `The plan path is relative to the worktree root. Complete and verify only that plan. Follow its docs-first completion instructions and remove only its own active plan. Preserve sibling plans and unrelated staged and unstaged work. Leave the implementation uncommitted for cleanup and normally unstaged. If delivery is authorized, leave it to a separate contextual Build handoff after cleanup.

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
  if (stop.reason === "result_unconfirmed")
    return `result unconfirmed in /${stop.command}. Review the available report and edits before delivery.`;
  return `failed in /${stop.command}. See its report and the cleanup sidebar.`;
}

export function createAutoRun(
  ctx: Plugin.Context,
  startCleanup: StartCleanup,
  writerStatus: WriterStatus,
) {
  const candidates = new Map<SessionID, Candidate>();
  const builds = new Map<SessionID, Candidate>();
  let disposed = false;

  function owns(candidate: Candidate) {
    return !disposed && candidates.get(candidate.call.sessionID) === candidate;
  }

  function release(candidate: Candidate) {
    const { call, build } = candidate;
    if (candidates.get(call.sessionID) === candidate)
      candidates.delete(call.sessionID);
    if (build && builds.get(build.id) === candidate) builds.delete(build.id);
    candidate.controller.abort();
    candidate.stop.abort();
  }

  async function finish(candidate: Candidate, status?: string) {
    if (!owns(candidate)) return;
    const { call, build } = candidate;
    // The wake can immediately trigger a contextual Build or the next implementation.
    release(candidate);
    if (!build || !status) return;
    try {
      await ctx.session.synthetic({
        sessionID: call.sessionID,
        description: "Auto cleanup status",
        text: `Auto cleanup status: ${status} Implementation Build sessionID: ${build.id}.`,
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
      !owns(candidate) ||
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
          return (
            index < toolIndex ||
            (candidate.phase !== "claimed" &&
              !candidate.parentSteers.has(message.id))
          );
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

  async function currentTurn(
    candidate: Candidate,
    signal = candidate.controller.signal,
  ) {
    if (!owns(candidate)) return;
    const input = { sessionID: candidate.call.sessionID };
    const [parent, history] = await Promise.all([
      ctx.session.get(input, { signal }),
      ctx.session.context(input, { signal }),
    ]);
    signal.throwIfAborted();
    return turnHistory(candidate, parent, history);
  }

  async function runCleanup(
    candidate: Candidate,
    build: NonNullable<Candidate["build"]>,
    verificationBlocked: boolean,
  ) {
    const id = candidate.call.sessionID;
    const { signal } = candidate.stop;
    const recovery: AutoRecovery = {
      signal,
      async isCurrent() {
        try {
          return (
            (await currentTurn(candidate)) !== undefined && owns(candidate)
          );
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
      const {
        providerID,
        id: modelID,
        variant,
      } = Model.Ref.parse(PREFERRED_BUILD_MODEL);
      const { data: catalog } = await ctx.model.list(
        { types: ["chat"] },
        { signal },
      );
      if (signal.aborted || !owns(candidate)) return;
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
        await recovery.assertBuildAllowed(signal);
      } catch {
        status = "blocked. Build delegation was not approved for cleanup.";
        return;
      }
      if (!(await recovery.isCurrent()) || signal.aborted || !owns(candidate))
        return;
      const run = await startCleanup(id, recovery);
      status = cleanupStatus(await run.completion, verificationBlocked);
    } catch {
      status =
        "blocked. Bundled /deslop could not start. Check the cleanup sidebar and available reports.";
    } finally {
      if (status && !signal.aborted) {
        if (verificationBlocked)
          status += ` See the Build ${build.id} report for the blocked required checks and their prerequisites. Any requested delivery remains pending.`;
        await finish(candidate, status);
      } else {
        release(candidate);
      }
    }
  }

  const unconfirmed =
    "Build result unconfirmed. Cleanup did not start because Build could not be confirmed.";

  function check(candidate: Candidate) {
    if (!owns(candidate) || !candidate.build?.linked) return;
    candidate.watch.notify();
    if (candidate.phase !== "observing") return;
    candidate.phase = "checking";
    void confirm(candidate, candidate.build);
  }

  async function confirm(
    candidate: Candidate,
    build: NonNullable<Candidate["build"]>,
  ) {
    const { signal } = candidate.controller;
    const revision = candidate.watch.revision;
    const header = `<background-result kind="subagent" sessionID="${build.id}"`;
    const running = `${header} state="running" `;
    function latestNotice(history: History) {
      const notice = history.findLast(
        (message) =>
          message.type === "synthetic" &&
          message.metadata?.source === "subagent" &&
          message.metadata.childID === build.id,
      );
      if (notice?.type === "synthetic") return notice;
    }

    try {
      const history = await currentTurn(candidate);
      if (!history) return release(candidate);
      const notice = latestNotice(history);
      if (!build.ended) {
        if (notice?.text.startsWith(running)) return;
        if (!notice) {
          // Successful idle can still have delegates. A quiet child hook, or
          // the native terminal notice, is the signal in that case.
          const child = await ctx.session.get(
            { sessionID: build.id },
            { signal },
          );
          const outcome = settledOutcome(child);
          if (outcome !== "failed" && outcome !== "interrupted") return;
        }
      }
      const result = await candidate.watch.reconcile(async (reading) => {
        const history = await currentTurn(candidate, reading);
        if (!history) return { kind: "superseded" } satisfies BuildDecision;
        const notice = latestNotice(history);
        if (notice && !notice.text.startsWith(running))
          return buildResult(candidate, notice, header, reading);
      }, signal);
      if (!owns(candidate)) return;
      if (result?.kind === "superseded") return release(candidate);
      if (result?.kind !== "eligible") {
        await finish(candidate, result?.status ?? unconfirmed);
        return;
      }

      candidate.phase = "claimed";
      const key = `auto/cleanup-attempt/v2/${candidate.call.sessionID}/${build.id}/${build.messageID}`;
      const claim = await ctx.storage.get(key);
      if (!(await currentTurn(candidate)) || !owns(candidate))
        return release(candidate);
      if (claim !== undefined) return release(candidate);
      await ctx.storage.set(key, true);
      if (!(await currentTurn(candidate)) || !owns(candidate))
        return release(candidate);
      await runCleanup(candidate, build, result.verificationBlocked);
    } catch {
      await finish(
        candidate,
        "blocked. The initial Build or cleanup claim could not be read. Review the linked Build.",
      );
    } finally {
      if (owns(candidate) && candidate.phase === "checking") {
        candidate.phase = "observing";
        if (candidate.watch.revision !== revision) check(candidate);
      }
    }
  }

  function checkClaim(candidate: Candidate) {
    // Keep ownership while the runner stops; only its completion releases the barrier.
    void currentTurn(candidate).then(
      (history) => {
        if (!history) candidate.stop.abort();
      },
      () => undefined,
    );
  }

  function onParentChange(sessionID: SessionID) {
    const candidate = candidates.get(sessionID);
    if (!candidate) return;
    if (candidate.phase === "claimed") checkClaim(candidate);
    else check(candidate);
  }

  function deferBuild(sessionID: SessionID, candidate?: Candidate) {
    const live = writerStatus(sessionID, true);
    if (live || candidate)
      throw new Error(
        `${live ?? (candidate?.phase === "claimed" ? "Automatic cleanup is preparing to start or settle." : "The prior implementation Build and its cleanup decision have not settled.")} Build was not admitted. Wait for this work to settle before retrying; read-only Ask and Explore are available.`,
      );
  }

  return {
    async beforeTool(event: ToolHook["execute.before"]) {
      if (
        disposed ||
        event.tool !== "subagent" ||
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
      const previous = candidates.get(event.sessionID);
      if (event.agent !== AUTO_AGENT_NAME) {
        deferBuild(
          event.sessionID,
          previous?.phase === "claimed" ? previous : undefined,
        );
        return;
      }
      input.model = PREFERRED_BUILD_MODEL;
      const prompt = input.prompt;
      const planPath =
        (input.sessionID === undefined || input.sessionID === "") &&
        typeof prompt === "string" &&
        prompt.startsWith(IMPLEMENT)
          ? prompt.slice(IMPLEMENT.length)
          : undefined;
      if (planPath !== undefined && !isPlanPath(planPath))
        throw new Error(
          "Auto requires one literal worktree-relative Markdown path in the initial Build handoff.",
        );
      if (previous) check(previous);
      deferBuild(event.sessionID, previous);
      if (planPath === undefined) return;

      const candidate: Candidate = {
        call: {
          sessionID: event.sessionID,
          id: event.id,
          messageID: event.messageID,
          agent: event.agent,
        },
        planPath,
        description:
          typeof input.description === "string" ? input.description : "",
        controller: new AbortController(),
        stop: new AbortController(),
        watch: new ResultWatch(),
        parentSteers: new Set(),
        phase: "observing",
      };
      candidates.set(event.sessionID, candidate);
      const route = { sessionID: event.sessionID };
      try {
        const { signal } = candidate.controller;
        const [parent, history] = await Promise.all([
          ctx.session.get(route, { signal }),
          ctx.session.context(route, { signal }),
        ]);
        if (!owns(candidate)) return;
        const user = history.findLast((message) => message.type === "user");
        if (user && parent.location.directory === ctx.location.directory)
          candidate.origin = { parent, messageID: user.id };
        if (!turnHistory(candidate, parent, history))
          throw new Error(
            "Auto could not confirm the initiating user turn for Build.",
          );
      } catch (error) {
        if (!owns(candidate)) return;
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
        check(candidate);
      } else {
        release(candidate);
      }
    },

    async onPrompt(event: SessionHook["prompt"]) {
      const existing =
        candidates.get(event.sessionID) ?? builds.get(event.sessionID);
      if (existing) {
        if (existing.phase === "claimed") {
          if (event.sessionID !== existing.call.sessionID) {
            deferBuild(existing.call.sessionID, existing);
          } else {
            const parent = await ctx.session.get(
              { sessionID: event.sessionID },
              { signal: existing.controller.signal },
            );
            if (
              owns(existing) &&
              (parent.agent === "build" || parent.agent === "draft")
            )
              deferBuild(event.sessionID, existing);
          }
          return;
        }
        if (
          event.sessionID === existing.call.sessionID &&
          event.delivery === "steer" &&
          existing.build
        ) {
          existing.parentSteers.add(event.messageID);
        } else {
          release(existing);
        }
        return;
      }

      const text = event.prompt.text;
      const literal = text.startsWith(NATIVE_PREFIX)
        ? text.slice(NATIVE_PREFIX.length)
        : text;
      if (!literal.startsWith(IMPLEMENT)) return;
      const planPath = literal.slice(IMPLEMENT.length);
      const possible = [...candidates.values()].filter(
        (candidate) => !candidate.build && candidate.planPath === planPath,
      );
      if (!possible.length) return;
      const child = await ctx.session.get({ sessionID: event.sessionID });
      const candidate = child.parentID && candidates.get(child.parentID);
      if (
        !candidate ||
        !possible.includes(candidate) ||
        !candidate.origin ||
        candidate.build ||
        child.agent !== "build" ||
        child.title !== candidate.description ||
        child.outcome ||
        child.time.busy !== undefined ||
        child.time.idle !== undefined ||
        !samePlace(child, candidate.origin.parent)
      )
        return;
      event.prompt.text = literal;
      candidate.build = { id: child.id, messageID: event.messageID };
      builds.set(child.id, candidate);
    },

    onContext(event: SessionHook["context"]) {
      if (event.agent === AUTO_AGENT_NAME) {
        const candidate = candidates.get(event.sessionID);
        const live = writerStatus(event.sessionID);
        if (!candidate?.build && !live) return;
        const phase =
          candidate?.phase === "claimed"
            ? "Automatic cleanup is preparing to start or settle."
            : "The implementation is being observed for a matching terminal result. This does not establish that Build is still running.";
        event.system.push({
          type: "text",
          text: `${candidate?.build ? `Implementation Build sessionID: ${candidate.build.id}. ` : ""}${live ?? phase}`,
        });
      } else if (event.agent === "build") {
        const candidate = builds.get(event.sessionID);
        if (candidate)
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
        const build = ownBuild.build;
        if (!owns(ownBuild) || !build || ownBuild.phase === "claimed") return;
        // This hook precedes recorded idle, and delegated work can wake the child again.
        // Only a quiet child can use wait as a terminal hint if the native report is late.
        if (event.background.length === 0 && !build.waitingForIdle) {
          build.waitingForIdle = true;
          void ctx.session.wait({ sessionID: build.id }, { signal }).then(
            () => {
              build.ended = true;
              check(ownBuild);
            },
            () => {
              delete build.waitingForIdle;
            },
          );
        }
        check(ownBuild);
        return;
      }

      onParentChange(event.sessionID);
    },

    onParentChange,

    dispose() {
      disposed = true;
      for (const candidate of candidates.values()) release(candidate);
    },
  };

  async function buildResult(
    { build, origin, planPath }: Candidate,
    notice: Extract<History[number], { type: "synthetic" }>,
    header: string,
    signal: AbortSignal,
  ): Promise<BuildDecision | undefined> {
    if (!build || !origin) return;
    const route = { sessionID: build.id };
    const options = { signal };
    const child = await ctx.session.get(route, options);
    if (
      child.parentID !== origin.parent.id ||
      child.agent !== "build" ||
      child.revert ||
      !samePlace(child, origin.parent)
    )
      return { kind: "ineligible", status: unconfirmed };

    const history = await ctx.session.context(route, options);
    const admission = history.findLastIndex(
      (message) => message.type === "user",
    );
    const user = history[admission];
    if (user?.type !== "user") return;
    if (user.id !== build.messageID || user.text !== IMPLEMENT + planPath)
      return { kind: "ineligible", status: unconfirmed };
    const execution = recordedExecution(history, child, admission);
    if (!execution) return;

    const { outcome } = execution;
    const noticeState = notice.metadata?.state;
    if (!notice.text.startsWith(`${header} state="${noticeState}" `)) return;
    if (outcome === "interrupted" && noticeState === "cancelled")
      return {
        kind: "ineligible",
        status:
          "interrupted. The implementation Build was interrupted before cleanup.",
      };
    if (outcome === "failed" && noticeState === "error")
      return {
        kind: "ineligible",
        status: "failed. The implementation Build failed before cleanup.",
      };
    if (outcome !== "succeeded" || noticeState !== "completed") return;

    if (
      history
        .slice(admission + 1, execution.end)
        .some(
          (message) =>
            message.type === "idle" && message.outcome !== "succeeded",
        )
    )
      return { kind: "ineligible", status: unconfirmed };
    const { assistant: response } = execution;
    if (!response?.finish || response.finish === "tool-calls") return;
    if (
      response.agent !== "build" ||
      response.error ||
      response.finish === "error"
    )
      return { kind: "ineligible", status: unconfirmed };
    const text = response.content
      .flatMap((part) => (part.type === "text" && part.text ? [part.text] : []))
      .join("\n\n");
    if (
      notice.text !==
      `${header} state="completed" description="${notice.description}">\n${text}\n</background-result>`
    )
      return;
    const marker = resultMarker(text, "Auto build");
    if (marker === "completed" || marker === "verification-blocked")
      return {
        kind: "eligible",
        verificationBlocked: marker === "verification-blocked",
      };
    if (marker === "blocked")
      return {
        kind: "ineligible",
        status: `blocked. Cleanup did not start for Build ${build.id} because Build did not confirm development was complete. See its Build report for the prerequisite.`,
      };
    if (marker === "failed")
      return {
        kind: "ineligible",
        status:
          "failed. The implementation Build reported failure before cleanup.",
      };
    return { kind: "ineligible", status: unconfirmed };
  }
}
