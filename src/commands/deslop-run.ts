import type {
  CleanupMode,
  CleanupProgress,
  DeslopCommand,
  PassReason,
} from "../deslop-progress-rpc.js";
import { CleanupWriters } from "./cleanup-writers.js";
import { CleanupScopeError } from "./deslop-mode.js";
import {
  type CleanupPassDefinition,
  cleanupRepairPrompt,
  DESLOP_RESULT_INSTRUCTION,
  parseCleanupMode,
} from "./deslop.js";
import {
  awaitCleanupDelegates,
  type CleanupIdle,
  type CleanupResult,
  type CommandInvocation,
  type CommandSession,
  readCleanupResult,
  ResultWatch,
  type SessionID,
  submitCommandPrompt,
} from "./session.js";

type CleanupSession = Pick<
  CommandSession,
  "get" | "create" | "prompt" | "wait" | "context" | "interrupt" | "list"
>;
type Parent = Awaited<ReturnType<CleanupSession["get"]>>;
type PassChild = {
  id: SessionID;
  admission?: Awaited<ReturnType<CommandSession["prompt"]>>["id"];
  watch: ResultWatch;
  writers: CleanupWriters;
  quiescent?: true;
};
type ActiveRun = {
  controller: AbortController;
  signal: AbortSignal;
  child?: PassChild;
  retrySettlement?: () => void;
};

export type DeslopRunner = ReturnType<typeof createDeslopRunner>;

export type AutoRecovery = {
  signal: AbortSignal;
  isCurrent: () => Promise<boolean>;
  assertBuildAllowed: (signal: AbortSignal) => Promise<void>;
};

class StaleAutoTurn extends Error {}

export function createDeslopRunner(
  session: CleanupSession,
  model: NonNullable<Parent["model"]>,
  resolveAutomaticMode: (
    parent: Parent,
    signal: AbortSignal,
  ) => Promise<CleanupMode>,
  onProgress: (sessionID: string) => Promise<void>,
) {
  const active = new Map<string, ActiveRun>();
  const snapshots = new Map<string, CleanupProgress>();
  const lifetime = new AbortController();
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

  async function interruptOwned(child: PassChild) {
    if (child.quiescent) return;
    if (child.admission) {
      try {
        const history = await session.context(
          { sessionID: child.id },
          { signal: AbortSignal.timeout(5_000) },
        );
        const latest = history.findLast((message) => message.type === "user");
        if (latest && latest.id !== child.admission) return;
      } catch {
        // A read error does not transfer ownership or confirm settlement.
      }
    }
    await interrupt(child.id);
  }

  return {
    getProgress: (sessionID: string) => snapshots.get(sessionID) ?? null,
    writerStatus(sessionID: SessionID, recheck = false) {
      const run = active.get(sessionID);
      if (!run) return;
      if (run.retrySettlement) {
        if (recheck) run.retrySettlement();
        return "Cleanup writer settlement could not be confirmed.";
      }
      return "Cleanup is still running or settling.";
    },
    onExecution(sessionID: SessionID, started: boolean) {
      const child = [...active.values()].find(
        ({ child }) => child?.id === sessionID,
      )?.child;
      if (!child) return;
      // A late wake invalidates the previous writer wait. A terminal event is
      // a cue to read persisted evidence, not proof of the marker or settlement.
      if (started) delete child.quiescent;
      child.watch.notify();
    },
    async onIdle(event: CleanupIdle) {
      for (const run of active.values()) {
        const { child, signal } = run;
        if (!child?.writers.observe(event)) continue;
        child.watch.notify();
        run.retrySettlement?.();
        try {
          await awaitCleanupDelegates(session, event, signal);
        } catch (error) {
          if (!signal.aborted) throw error;
        }
        return;
      }
    },
    async dispose() {
      disposed = true;
      snapshots.clear();
      const runs = [...active.values()];
      active.clear();
      lifetime.abort();
      for (const run of runs) run.controller.abort();
      await Promise.all(
        runs.flatMap(({ child }) => (child ? [interruptOwned(child)] : [])),
      );
    },
    async execute(
      invocation: CommandInvocation,
      command: DeslopCommand,
      passes: readonly [CleanupPassDefinition, ...CleanupPassDefinition[]],
      recovery?: AutoRecovery,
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
      const controller = new AbortController();
      const signal = recovery
        ? AbortSignal.any([controller.signal, recovery.signal])
        : controller.signal;
      const run: ActiveRun = { controller, signal };
      active.set(sessionID, run);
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
        if (active.get(sessionID) !== run) return;
        snapshot = next;
        snapshots.set(sessionID, next);
        // The snapshot is authoritative even when nobody receives this event.
        void Promise.resolve()
          .then(() => {
            if (!disposed && snapshots.get(sessionID) === next)
              return onProgress(sessionID);
          })
          .catch(() => undefined);
      }

      function updatePasses(index: number, result: CleanupResult) {
        publish({
          ...snapshot,
          passes: snapshot.passes.map((pass, position) => {
            if (position === index) {
              const { status } = result;
              return status === "succeeded"
                ? { ...pass, status }
                : { ...pass, status, reason: result.reason };
            }
            if (position < index) return pass;
            if (result.status !== "succeeded")
              return { ...pass, status: "skipped" };
            return position === index + 1
              ? { ...pass, status: "running" }
              : pass;
          }),
        });
      }

      async function assertCurrent(policy: AutoRecovery) {
        const current = await policy.isCurrent();
        signal.throwIfAborted();
        if (!current) throw new StaleAutoTurn();
      }

      function close() {
        if (active.get(sessionID) === run) active.delete(sessionID);
        run.controller.abort();
      }

      async function admit(
        parent: Parent,
        pass: CleanupPassDefinition,
        mode: CleanupMode,
        repair?: { failedChildID: SessionID; report: string },
      ): Promise<PassChild> {
        signal.throwIfAborted();
        const child = await session.create({
          parentID: parent.id,
          title: `${repair ? "Repair " : ""}/${pass.name}`,
          agent: pass.agent,
          model,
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
        if (recovery) await assertCurrent(recovery);
        const owned: PassChild = {
          id: child.id,
          watch: new ResultWatch(),
          writers: new CleanupWriters(child.id),
        };
        run.child = owned;
        const brief = repair
          ? cleanupRepairPrompt(pass, repair.failedChildID, repair.report)
          : `${pass.template(mode)}\n\n${DESLOP_RESULT_INSTRUCTION}`;
        // Wait for this RPC even on cancellation. Otherwise a delayed prompt
        // could reach admission after the stop-and-wait sequence.
        const admission = await submitCommandPrompt(
          session,
          { ...invocation, sessionID: child.id },
          `${brief}\n\n${pass.modeLinePrefix}${mode}`,
        );
        owned.admission = admission.id;
        if (disposed) await interruptOwned(owned);
        signal.throwIfAborted();
        return owned;
      }

      async function waitForWriters(child: PassChild, stopping: AbortSignal) {
        const watching = AbortSignal.any([lifetime.signal, stopping]);
        while (!watching.aborted) {
          const revision = child.writers.revision;
          try {
            if (await child.writers.wait(session, watching)) return;
          } catch (error) {
            watching.throwIfAborted();
            if (stopping !== lifetime.signal) throw error;
          }
          if (revision !== child.writers.revision) continue;
          // A failed observation is not permission to overlap writers. Recheck
          // on owned idle or before the next attempted handoff.
          const retry = Promise.withResolvers<void>();
          const wake = () => retry.resolve();
          run.retrySettlement = wake;
          watching.addEventListener("abort", wake, { once: true });
          try {
            if (!watching.aborted) await retry.promise;
          } finally {
            watching.removeEventListener("abort", wake);
            delete run.retrySettlement;
          }
        }
        watching.throwIfAborted();
      }

      async function stopAndSettle(
        failure: PassReason,
      ): Promise<CleanupResult> {
        const child = run.child;
        if (!child || disposed)
          return {
            status: "failed",
            reason: signal.aborted ? "cleanup_blocked" : failure,
          };
        // Interrupt only the pass we admitted. Its delegates may finish and
        // wake it again; the barrier remains until those executions drain.
        if (!child.quiescent) await interruptOwned(child);
        try {
          const result = await reconcileSettledPass(child, lifetime.signal);
          if (result?.status === "cancelled") return result;
        } catch (error) {
          if (!disposed) throw error;
          return { status: "failed", reason: "result_unconfirmed" };
        }
        return {
          status: "failed",
          reason: signal.aborted ? "result_unconfirmed" : failure,
        };
      }

      async function reconcileSettledPass(
        child: PassChild,
        stopping: AbortSignal,
      ) {
        while (true) {
          if (!child.quiescent) {
            await waitForWriters(child, stopping);
            child.quiescent = true;
          }
          const { admission } = child;
          const result = admission
            ? await child.watch
                .reconcile(
                  async (reading) =>
                    child.quiescent
                      ? readCleanupResult(
                          session,
                          child.id,
                          admission,
                          !!recovery,
                          reading,
                        )
                      : (false as const),
                  stopping,
                  recovery ? 2_000 : 5_000,
                )
                .catch((error: unknown) => {
                  if (stopping !== lifetime.signal) throw error;
                  // Writer settlement was already checked; the result read failed.
                  return undefined;
                })
            : undefined;
          if (!child.quiescent || result === false) continue;
          stopping.throwIfAborted();
          if (active.get(sessionID) !== run || run.child !== child)
            throw new StaleAutoTurn();
          delete run.child;
          return result;
        }
      }

      async function settle(child: PassChild): Promise<CleanupResult> {
        const result = await reconcileSettledPass(child, signal);
        return result ?? { status: "failed", reason: "result_unconfirmed" };
      }

      async function continueRun(
        parent: Parent,
        mode: CleanupMode,
        firstChild: PassChild,
      ) {
        let currentIndex = 0;
        let failure: PassReason = "execution_failed";
        try {
          for (const [index, pass] of passes.entries()) {
            currentIndex = index;
            failure = "admission_failed";
            const admission =
              index === 0 ? firstChild : await admit(parent, pass, mode);
            failure = "execution_failed";
            let result = await settle(admission);
            if (recovery && "reportedFailure" in result) {
              await assertCurrent(recovery);
              failure = "cleanup_blocked";
              try {
                await recovery.assertBuildAllowed(signal);
              } finally {
                await assertCurrent(recovery);
              }
              failure = "admission_failed";
              const repair = await admit(parent, pass, mode, {
                failedChildID: admission.id,
                report: result.reportedFailure,
              });
              failure = "execution_failed";
              result = await settle(repair);
            }
            if (recovery) await assertCurrent(recovery);
            updatePasses(index, result);
            if (result.status !== "succeeded") return;
          }
        } catch (error) {
          if (!disposed)
            updatePasses(
              currentIndex,
              await stopAndSettle(
                error instanceof StaleAutoTurn ? "cleanup_blocked" : failure,
              ),
            );
        } finally {
          close();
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
        const firstChild = await admit(parent, passes[0], mode);
        const completion = continueRun(parent, mode, firstChild).then(
          () => snapshot,
        );
        return { completion };
      } catch (error) {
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
        } else if (!disposed) {
          updatePasses(
            0,
            await stopAndSettle(
              error instanceof StaleAutoTurn
                ? "cleanup_blocked"
                : "admission_failed",
            ),
          );
        }
        close();
        throw error;
      }
    },
  };
}
