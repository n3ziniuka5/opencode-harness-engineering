import type { CleanupIdle, CommandSession, SessionID } from "./session.js";

type WriterSession = Pick<CommandSession, "list" | "wait" | "context">;
type Background = Exclude<
  CleanupIdle["background"][number],
  { kind: "subagent" }
>;

function jobID(job: Background) {
  if (job.kind === "shell") return job.shellID;
  if (job.kind === "codemode") return job.jobID;
  return job.path;
}

// Session waits drain the current execution. A descendant's terminal report
// can wake its owner again, so wait from the leaves back to the cleanup child.
export class CleanupWriters {
  private readonly parents = new Map<SessionID, SessionID>();
  private readonly background = new Map<SessionID, Set<string>>();
  revision = 0;

  constructor(private readonly root: SessionID) {}

  observe({ sessionID, background }: CleanupIdle) {
    if (sessionID !== this.root && !this.parents.has(sessionID)) return false;
    this.revision++;
    for (const job of background) {
      if (job.kind === "subagent")
        this.parents.set(job.childSessionID, job.sessionID);
      else {
        const ids = this.background.get(job.sessionID) ?? new Set<string>();
        ids.add(jobID(job));
        this.background.set(job.sessionID, ids);
      }
    }
    return true;
  }

  private async children(
    session: WriterSession,
    parentID: SessionID,
    signal: AbortSignal,
  ) {
    let cursor: string | undefined;
    do {
      const page = await session.list({ parentID, cursor }, { signal });
      signal.throwIfAborted();
      for (const child of page.data)
        this.parents.set(child.id as SessionID, parentID);
      cursor = page.cursor.next ?? undefined;
    } while (cursor);
    return [...this.parents].flatMap(([id, owner]) =>
      owner === parentID ? [id] : [],
    );
  }

  async wait(session: WriterSession, signal: AbortSignal): Promise<boolean> {
    const options = { signal };
    const drain = async (id: SessionID): Promise<boolean> => {
      const input = { sessionID: id };
      await session.wait(input, options);
      const children = await this.children(session, id, signal);
      const discoveredBelow = await Promise.all(children.map(drain));
      if (!children.length) return false;
      await session.wait(input, options);
      // A report may wake the owner and start another delegate.
      const latest = await this.children(session, id, signal);
      return latest.length !== children.length || discoveredBelow.some(Boolean);
    };

    let verifiedBackground = false;
    while (true) {
      signal.throwIfAborted();
      const revision = this.revision;
      const newDelegates = await drain(this.root);
      if (!(await this.backgroundSettled(session, signal))) return false;
      if (newDelegates || revision !== this.revision) {
        verifiedBackground = false;
        continue;
      }
      if (!this.background.size || verifiedBackground) return true;
      // Consuming a background report can start another execution. Drain once
      // more after observing that the last detached job has a terminal report.
      verifiedBackground = true;
    }
  }

  private async backgroundSettled(session: WriterSession, signal: AbortSignal) {
    // The SDK exposes no general job wait. For detached jobs, require the
    // owner's recorded terminal notice, independently of pass result markers.
    for (const sessionID of [this.root, ...this.parents.keys()]) {
      const history = await session.context({ sessionID }, { signal });
      const pending = this.background.get(sessionID) ?? new Set<string>();
      const finished = new Set<unknown>();
      for (const message of history) {
        if (message.type === "assistant") {
          for (const part of message.content) {
            if (part.type !== "tool" || part.state.status !== "completed")
              continue;
            const metadata = part.state.metadata;
            if (
              metadata?.status === "running" &&
              typeof metadata.shellID === "string"
            )
              pending.add(metadata.shellID);
            if (part.name === "execute" && typeof metadata?.jobID === "string")
              pending.add(metadata.jobID);
          }
        }
        if (message.type === "synthetic") {
          const meta = message.metadata;
          if (
            meta?.state !== "completed" &&
            meta?.state !== "cancelled" &&
            meta?.state !== "error"
          )
            continue;
          if (meta.source === "shell") finished.add(meta.shellID);
          if (meta.source === "codemode") finished.add(meta.jobID);
          if (meta.source === "image" || meta.source === "video")
            finished.add(meta.path);
        }
      }
      if (pending.size) this.background.set(sessionID, pending);
      if ([...pending].some((id) => !finished.has(id))) return false;
    }
    return true;
  }
}
