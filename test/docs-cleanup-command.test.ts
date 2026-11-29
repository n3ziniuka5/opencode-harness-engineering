import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Hooks } from "@opencode-ai/plugin";

import plugin from "../src/index.js";

type BeforeCommand = NonNullable<Hooks["command.execute.before"]>;
type CommandOutput = Parameters<BeforeCommand>[1];
type CommandConfig = NonNullable<
  Parameters<NonNullable<Hooks["config"]>>[0]["command"]
>;

async function setup(command?: CommandConfig) {
  const hooks = await plugin.server({} as never, {});
  assert.ok(hooks.config);
  assert.ok(hooks["command.execute.before"]);

  const config: { command?: CommandConfig } = command ? { command } : {};
  await hooks.config(config);
  const cleanup = config.command?.["docs-cleanup"];
  assert.ok(cleanup);

  const before = hooks["command.execute.before"];
  return {
    cleanup,
    execute: (args: string, output: CommandOutput, command = "docs-cleanup") =>
      before({ command, sessionID: "session", arguments: args }, output),
  };
}

function textPart(text: string, id = "template") {
  return {
    type: "text",
    id,
    sessionID: "session",
    messageID: "message",
    text,
  } as const satisfies CommandOutput["parts"][number];
}

describe("docs-cleanup command", () => {
  it("registers the command on build without forcing a model or subtask", async () => {
    const { cleanup } = await setup();

    assert.equal(cleanup.agent, "build");
    assert.equal(cleanup.model, undefined);
    assert.equal(cleanup.subtask, undefined);
  });

  it("preserves the user's command and its argument handling", async () => {
    const bundled = await setup();
    const custom = {
      template: `${bundled.cleanup.template}\n\nFollow my local workflow instead.`,
      agent: "draft",
    };
    const { cleanup, execute } = await setup({ "docs-cleanup": custom });
    const text = `${custom.template}\n\nlocal arguments`;
    const part = textPart(text);

    assert.equal(cleanup, custom);
    await execute("local arguments", { parts: [part] });
    assert.equal(part.text, text);
  });

  for (const [args, mode] of [
    ["", "auto"],
    [" \t\n ", "auto"],
    ["uncommitted", "uncommitted"],
    ["branch", "branch"],
    [" \tfull \n", "full"],
  ] as const) {
    it(`normalizes ${JSON.stringify(args)} to ${mode} in place`, async () => {
      const { cleanup, execute } = await setup();
      const part = textPart(
        args.trim()
          ? `${cleanup.template}\n\n${args}`.trimEnd()
          : cleanup.template,
      );
      const additionalPart = textPart(cleanup.template, "additional");
      const output = { parts: [part, additionalPart] };

      await execute(args, output);

      assert.equal(output.parts[0], part);
      assert.equal(
        part.text,
        `${cleanup.template}\n\nDocs cleanup mode: ${mode}`,
      );
      assert.equal(additionalPart.text, cleanup.template);
    });
  }

  it("rejects invalid modes, refs, and extra arguments before dispatch", async () => {
    const { cleanup, execute } = await setup();
    for (const args of [
      "auto",
      "FULL",
      "main",
      "branch refs/heads/main",
      "uncommitted full",
      '"full"',
    ]) {
      const text = `${cleanup.template}\n\n${args}`;
      const part = textPart(text);

      await assert.rejects(execute(args, { parts: [part] }), {
        message: "Usage: /docs-cleanup [uncommitted|branch|full]",
      });
      assert.equal(part.text, text);
    }
  });

  it("ignores unrelated commands and a nonmatching first text part", async () => {
    const { cleanup, execute } = await setup();
    const bundled = textPart(cleanup.template);
    const custom = textPart("Use the custom workflow.", "custom");

    await execute(
      "unsupported",
      { parts: [bundled] },
      "init-harness-engineering",
    );
    await execute("unsupported", { parts: [custom, bundled] });

    assert.equal(bundled.text, cleanup.template);
    assert.equal(custom.text, "Use the custom workflow.");
  });
});
