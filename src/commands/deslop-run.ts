import type {
  CleanupMode,
  CleanupProgress,
  DeslopCommand,
  PassReason,
} from "../deslop-progress-rpc.js";
import { CleanupScopeError } from "./deslop-mode.js";
import {
  type CleanupPassDefinition,
  DESLOP_RESULT_INSTRUCTION,
  parseCleanupMode,
} from "./deslop.js";
import {
  awaitCleanupDelegates,
  awaitCleanupResult,
  type CleanupIdle,
  type CleanupResult,
  type CommandInvocation,
  type CommandSession,
  type SessionID,
  submitCommandPrompt,
} from "./session.js";

type CleanupSession = Pick<
  CommandSession,
  "get" | "create" | "prompt" | "wait" | "context" | "interrupt"
>;
type Parent = Awaited<ReturnType<CleanupSession["get"]>>;
type ActiveRun = {
  controller: AbortController;
  childID?: SessionID;
};

export type DeslopRunner = ReturnType<typeof createDeslopRunner>;

export function createDeslopRunner(
  session: CleanupSession,
  resolveAutomaticMode: (
    parent: Parent,
    signal: AbortSignal,
  ) => Promise<CleanupMode>,
  onProgress: (sessionID: string) => Promise<void>,
) {
  const active = new Map<string, ActiveRun>();
  const snapshots = new Map<string, CleanupProgress>();
  let disposed = false;

  async function interrupt(childID: SessionID) {
    try {
      await session.interrupt(
        { sessionID: childID, resume: false },
        { signal: AbortSignal.timeout(5_000) },
      );
    } catch {
      // Best effort: never retry a pass or interrupt the parent.
    }
  }

  async function interruptOwned(run: ActiveRun) {
    const { childID } = run;
    delete run.childID;
    if (childID) await interrupt(childID);
  }

  return {
    getProgress: (sessionID: string) => snapshots.get(sessionID) ?? null,
    async onIdle(event: CleanupIdle) {
      const run = [...active.values()].find(
        ({ childID }) => childID === event.sessionID,
      );
      if (!run) return;
      const { signal } = run.controller;
      try {
        await awaitCleanupDelegates(session, event, signal);
      } catch (error) {
        if (!signal.aborted) throw error;
      }
    },
    async dispose() {
      disposed = true;
      snapshots.clear();
      const runs = [...active.values()];
      active.clear();
      for (const run of runs) run.controller.abort();
      await Promise.all(runs.map(interruptOwned));
    },
    async execute(
      invocation: CommandInvocation,
      command: DeslopCommand,
      passes: readonly [CleanupPassDefinition, ...CleanupPassDefinition[]],
      options?: { model?: Parent["model"] },
    ) {
      const argument = parseCleanupMode(invocation.prompt.text);
      if (argument === undefined) {
        throw new Error(`Usage: /${command} [uncommitted|branch|full]`);
      }
      if (disposed) throw new Error("Deslop is unloading.");
      const { sessionID } = invocation;
      if (active.has(sessionID)) {
        throw new Error("A bundled deslop is already active in this session.");
      }
      const run: ActiveRun = { controller: new AbortController() };
      active.set(sessionID, run);
      const { signal } = run.controller;
      let snapshot: CleanupProgress = {
        sessionID,
        command,
        scope:
          argument === "auto"
            ? { status: "resolving" }
            : { status: "resolved", mode: argument },
        passes: passes.map(({ name }) => ({
          command: name,
          status: "pending",
        })),
      };

      function publish(next: CleanupProgress) {
        snapshot = next;
        if (signal.aborted) return;
        snapshots.set(sessionID, next);
        // The snapshot is authoritative even when nobody receives this event.
        void Promise.resolve()
          .then(() => {
            if (!disposed) return onProgress(sessionID);
          })
          .catch(() => undefined);
      }

      function updatePasses(index: number, result: CleanupResult) {
        publish({
          ...snapshot,
          passes: snapshot.passes.map((pass, position) => {
            if (position === index) return { ...pass, ...result };
            if (position < index) return pass;
            if (result.status !== "succeeded")
              return { ...pass, status: "skipped" };
            return position === index + 1
              ? { ...pass, status: "running" }
              : pass;
          }),
        });
      }

      async function admit(
        parent: Parent,
        pass: CleanupPassDefinition,
        mode: CleanupMode,
      ) {
        signal.throwIfAborted();
        const child = await session.create({
          parentID: parent.id,
          title: `/${pass.name}`,
          agent: pass.agent,
          model: parent.model,
        });
        signal.throwIfAborted();
        if (
          child.parentID !== parent.id ||
          child.location.directory !== parent.location.directory ||
          child.subpath !== parent.subpath
        ) {
          throw new Error(
            "The cleanup child did not inherit the original session location.",
          );
        }
        if (
          child.outcome ||
          child.time.busy !== undefined ||
          child.time.idle !== undefined
        ) {
          throw new Error("The cleanup child already has an execution.");
        }
        run.childID = child.id;
        try {
          await submitCommandPrompt(
            session,
            { ...invocation, sessionID: child.id },
            `${pass.template}\n\n${DESLOP_RESULT_INSTRUCTION}\n\n${pass.modeLinePrefix}${mode}`,
          );
        } finally {
          // Unload can interrupt before an in-flight prompt reaches admission.
          if (signal.aborted) await interrupt(child.id);
        }
        signal.throwIfAborted();
        return child.id;
      }

      async function continueRun(
        parent: Parent,
        mode: CleanupMode,
        firstChild: SessionID,
      ) {
        let index = 0;
        let childID = firstChild;
        let failure: PassReason = "execution_failed";
        try {
          for (;;) {
            failure = "execution_failed";
            const result = await awaitCleanupResult(session, childID, signal);
            signal.throwIfAborted();
            if (result) delete run.childID;
            else await interruptOwned(run);
            updatePasses(
              index,
              result ?? { status: "failed", reason: "result_unconfirmed" },
            );
            const next = passes[++index];
            if (result?.status !== "succeeded" || !next) return;
            failure = "admission_failed";
            childID = await admit(parent, next, mode);
          }
        } catch {
          await interruptOwned(run);
          updatePasses(
            index,
            signal.aborted
              ? { status: "cancelled", reason: "interrupted" }
              : { status: "failed", reason: failure },
          );
        } finally {
          active.delete(sessionID);
          run.controller.abort();
        }
      }

      publish(snapshot);
      try {
        const parent = await session.get({ sessionID }, { signal });
        const mode =
          argument === "auto"
            ? await resolveAutomaticMode(parent, signal)
            : argument;
        publish({
          ...snapshot,
          scope: { status: "resolved", mode },
          passes: snapshot.passes.map((pass, index) =>
            index === 0 ? { ...pass, status: "running" } : pass,
          ),
        });
        const model = options?.model ?? parent.model;
        const cleanupParent = model ? { ...parent, model } : parent;
        const childID = await admit(cleanupParent, passes[0], mode);
        const completion = continueRun(cleanupParent, mode, childID).then(
          () => snapshot,
        );
        return { completion };
      } catch (error) {
        await interruptOwned(run);
        if (snapshot.scope.status === "resolving") {
          publish({
            ...snapshot,
            scope: {
              status: "blocked",
              reason:
                error instanceof CleanupScopeError
                  ? error.reason
                  : "git_unavailable",
            },
            passes: snapshot.passes.map((pass) => ({
              ...pass,
              status: "skipped",
            })),
          });
        } else {
          updatePasses(0, { status: "failed", reason: "admission_failed" });
        }
        active.delete(sessionID);
        run.controller.abort();
        throw error;
      }
    },
  };
}
