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

export async function submitCommandPrompt(
  session: Pick<CommandSession, "prompt">,
  { sessionID, prompt, delivery }: CommandPrompt,
  text: string,
): Promise<void> {
  // The v2 SDK's invocation schema and client input differ in how they type
  // optional attachment fields under exactOptionalPropertyTypes.
  const { files, agents, skills } = prompt as Attachments;
  await session.prompt({ text, files, agents, skills, sessionID, delivery });
}

export type CleanupResult =
  | { status: "succeeded" }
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

export async function awaitCleanupResult(
  session: Pick<CommandSession, "wait" | "get" | "context">,
  childID: SessionID,
  signal: AbortSignal,
): Promise<CleanupResult | undefined> {
  const input = { sessionID: childID };
  await session.wait(input, { signal });
  const { outcome, time } = await session.get(input, { signal });
  if (!outcome || time.idle === undefined || time.idle < (time.busy ?? 0)) {
    return undefined;
  }
  if (outcome === "interrupted") {
    return { status: "cancelled", reason: "interrupted" };
  }
  if (outcome === "failed") {
    return { status: "failed", reason: "execution_failed" };
  }

  const messages = await session.context(input, { signal });
  const assistant = messages.findLast(
    (message) => message.type === "assistant",
  );
  if (assistant?.error || assistant?.finish === "error") {
    return { status: "failed", reason: "execution_failed" };
  }
  const text = assistant?.content
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("\n");
  switch (resultMarker(text ?? "", "Deslop")) {
    case "completed":
      return { status: "succeeded" };
    case "blocked":
      return { status: "failed", reason: "cleanup_blocked" };
    case "failed":
      return { status: "failed", reason: "execution_failed" };
    default:
      return { status: "failed", reason: "result_unconfirmed" };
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
