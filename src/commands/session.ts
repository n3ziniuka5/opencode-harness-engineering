import type { Plugin } from "@opencode/plugin";

type CommandTransform = Parameters<Plugin.Context["command"]["transform"]>[0];
type CommandEditor = Parameters<CommandTransform>[0];
export type CommandDefinition = Parameters<CommandEditor["add"]>[0];
export type CommandSession = Plugin.Context["session"];

type PromptInput = Parameters<CommandSession["prompt"]>[0];
type Attachments = Pick<PromptInput, "files" | "agents" | "skills">;
type CommandPrompt = Pick<
  Parameters<CommandDefinition["execute"]>[0],
  "prompt" | "delivery"
> &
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
