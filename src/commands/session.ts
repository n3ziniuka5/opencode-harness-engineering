import type { Plugin } from "@opencode/plugin";
import type { PassReason } from "../deslop-progress-rpc.js";

type CommandTransform = Parameters<Plugin.Context["command"]["transform"]>[0];
type CommandEditor = Parameters<CommandTransform>[0];
export type CommandDefinition = Parameters<CommandEditor["add"]>[0];
export type CommandSession = Plugin.Context["session"];
export type CommandInvocation = Parameters<CommandDefinition["execute"]>[0];
export type SessionID = Awaited<ReturnType<CommandSession["get"]>>["id"];
export type CleanupIdle =
  import("@opencode/plugin/promise/session").SessionIdle;

type PromptInput = Parameters<CommandSession["prompt"]>[0];
type Attachments = Pick<PromptInput, "files" | "agents" | "skills">;
type CommandPrompt = Pick<CommandInvocation, "prompt" | "delivery"> &
  Pick<PromptInput, "sessionID">;
type Admission = Awaited<ReturnType<CommandSession["prompt"]>>;
type SessionInfo = Awaited<ReturnType<CommandSession["get"]>>;
type History = Awaited<ReturnType<CommandSession["context"]>>;

export async function submitCommandPrompt(
  session: Pick<CommandSession, "prompt">,
  { sessionID, prompt, delivery }: CommandPrompt,
  text: string,
): Promise<Admission> {
  // The v2 SDK's invocation schema and client input differ in how they type
  // optional attachment fields under exactOptionalPropertyTypes.
  const { files, agents, skills } = prompt as Attachments;
  return session.prompt({ text, files, agents, skills, sessionID, delivery });
}

export type CleanupResult =
  | { status: "succeeded" }
  | { status: "failed"; reason: "execution_failed"; reportedFailure: string }
  | { status: "failed" | "cancelled"; reason: PassReason };

export async function awaitCleanupDelegates(
  session: Pick<CommandSession, "wait">,
  { sessionID, background }: CleanupIdle,
  signal: AbortSignal,
) {
  // The host may go idle before discovery finishes. Keep this drain open so
  // its subagents' native reports arrive before the idle hook returns.
  await Promise.all(
    background.flatMap((job) =>
      job.kind === "subagent" && job.sessionID === sessionID
        ? [session.wait({ sessionID: job.childSessionID }, { signal })]
        : [],
    ),
  );
}

// Host notifications can nudge a read without starting a second reader.
export class ResultWatch {
  revision = 0;
  private wake?: () => void;

  notify() {
    this.revision++;
    this.wake?.();
  }

  async reconcile<T>(
    read: (signal: AbortSignal) => Promise<T | undefined>,
    signal: AbortSignal,
    windowMs = 2_000,
  ): Promise<T | undefined> {
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), windowMs);
    const reading = AbortSignal.any([signal, deadline.signal]);
    try {
      while (!reading.aborted) {
        const revision = this.revision;
        const result = await read(reading);
        reading.throwIfAborted();
        if (result !== undefined) return result;
        if (revision !== this.revision) continue;
        await new Promise<void>((resolve) => {
          const retry = setTimeout(wake, 100);
          function wake() {
            clearTimeout(retry);
            reading.removeEventListener("abort", wake);
            resolve();
          }
          this.wake = wake;
          reading.addEventListener("abort", wake, { once: true });
        });
        delete this.wake;
      }
    } catch (error) {
      signal.throwIfAborted();
      if (!deadline.signal.aborted) throw error;
    } finally {
      clearTimeout(timer);
    }
    signal.throwIfAborted();
  }
}

export function settledOutcome({ outcome, time }: SessionInfo) {
  if (time.idle !== undefined && time.idle >= (time.busy ?? 0)) return outcome;
}

export function recordedExecution(
  history: History,
  child: SessionInfo,
  after: number,
):
  | {
      end: number;
      outcome: SessionInfo["outcome"];
      assistant: Extract<History[number], { type: "assistant" }> | undefined;
    }
  | undefined {
  const end = history.findLastIndex((message) => message.type === "idle");
  const idle = history[end];
  const outcome = settledOutcome(child);
  // The host records the terminal timestamp in both projections of the same execution.
  if (
    end <= after ||
    idle?.type !== "idle" ||
    idle.time.created !== child.time.idle ||
    idle.outcome !== outcome ||
    history.slice(end + 1).some((message) => message.type === "assistant")
  )
    return;
  const start = history.findLastIndex(
    (message, index) => index < end && message.type === "idle",
  );
  const assistant = history
    .slice(Math.max(start, after) + 1, end)
    .findLast((message) => message.type === "assistant");
  return { end, outcome, assistant };
}

export async function readCleanupResult(
  session: Pick<CommandSession, "get" | "context">,
  childID: SessionID,
  expectedAdmission: Admission["id"],
  allowRepair: boolean,
  signal: AbortSignal,
): Promise<CleanupResult | undefined> {
  const input = { sessionID: childID };
  const messages = await session.context(input, { signal });
  // Compare history with a fresh session read so a wake during the history
  // lookup cannot pair an older idle projection with the old final reply.
  const child = await session.get(input, { signal });
  const unconfirmed = {
    status: "failed",
    reason: "result_unconfirmed",
  } as const;
  if (child.revert || child.agent !== "build") return unconfirmed;
  const user = messages.findLastIndex((message) => message.type === "user");
  const admission = messages[user];
  if (admission?.type !== "user") return;
  if (admission.id !== expectedAdmission) {
    // A prompt acknowledgement can precede its promotion into history.
    if (messages.some((message) => message.id === expectedAdmission))
      return unconfirmed;
    return;
  }

  const execution = recordedExecution(messages, child, user);
  if (!execution) return;
  const { outcome } = execution;
  const priorStop = messages
    .slice(user + 1, execution.end)
    .find(
      (message) => message.type === "idle" && message.outcome !== "succeeded",
    );
  if (
    outcome === "interrupted" ||
    (priorStop?.type === "idle" && priorStop.outcome === "interrupted")
  ) {
    return { status: "cancelled", reason: "interrupted" };
  }
  if (outcome === "failed" || priorStop?.type === "idle") {
    return { status: "failed", reason: "execution_failed" };
  }
  if (outcome !== "succeeded") return;

  const { assistant } = execution;
  if (!assistant) return;
  if (assistant.error || assistant.finish === "error") {
    return { status: "failed", reason: "execution_failed" };
  }
  if (assistant.agent !== "build") return unconfirmed;
  if (!assistant.finish || assistant.finish === "tool-calls") return;
  const text = assistant.content
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("\n");
  switch (resultMarker(text, "Deslop")) {
    case "completed":
      return { status: "succeeded" };
    case "blocked":
      return { status: "failed", reason: "cleanup_blocked" };
    case "failed":
      return {
        status: "failed",
        reason: "execution_failed",
        ...(allowRepair && { reportedFailure: text }),
      };
    default:
      return;
  }
}

export function resultMarker(
  text: string,
  protocol: "Deslop" | "Auto build",
): string | undefined {
  const prefix = `${protocol} result: `;
  const lines = text.split(/\r?\n/);
  const lastNonblank = lines.findLastIndex((line) => line.trim());
  let fence: string | undefined;
  let quoted = false;
  for (const [index, line] of lines.entries()) {
    const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (delimiter?.[1]) {
      if (!fence) fence = delimiter[1];
      else if (delimiter[1].startsWith(fence) && !delimiter[2]?.trim())
        fence = undefined;
      continue;
    }
    if (!line.trim()) quoted = false;
    else if (/^ {0,3}>/.test(line)) quoted = true;
    if (!fence && !quoted && line.startsWith(prefix)) {
      const result = line.slice(prefix.length);
      if (
        result === "completed" ||
        result === "blocked" ||
        result === "failed" ||
        (protocol === "Auto build" && result === "verification-blocked")
      )
        return index === lastNonblank ? result : undefined;
    }
  }
}
