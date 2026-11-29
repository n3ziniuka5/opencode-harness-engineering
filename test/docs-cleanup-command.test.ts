import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DOCS_CLEANUP_COMMAND_TEMPLATE } from "../src/index.js";
import { invoke, sessionID, setupPlugin } from "./plugin-fixture.js";

describe("docs-cleanup command", () => {
  for (const [args, mode] of [
    ["", "auto"],
    [" \t\n ", "auto"],
    ["uncommitted", "uncommitted"],
    ["branch", "branch"],
    [" \tfull \n", "full"],
  ] as const) {
    it(`switches to build and dispatches ${JSON.stringify(args)} as ${mode}`, async () => {
      const { command, calls } = await setupPlugin();
      const cleanup = command("docs-cleanup");
      const input = invoke(args);
      await cleanup.execute(input);

      assert.equal(calls.length, 2);
      assert.deepEqual(calls[0], {
        type: "switch",
        input: { sessionID, agent: "build" },
      });
      const dispatched = calls[1];
      assert.ok(dispatched?.type === "prompt");
      const { text, ...routing } = dispatched.input;
      assert.match(text, /^You are running \/docs-cleanup as build/);
      assert.deepEqual(text.match(/^Docs cleanup mode: .*$/gm), [
        `Docs cleanup mode: ${mode}`,
      ]);
      assert.equal(
        text,
        `${DOCS_CLEANUP_COMMAND_TEMPLATE}\n\nDocs cleanup mode: ${mode}`,
      );
      assert.deepEqual(routing, {
        files: input.prompt.files,
        agents: input.prompt.agents,
        skills: input.prompt.skills,
        sessionID,
        delivery: "queue",
      });
    });
  }

  it("rejects invalid modes, refs, extra arguments, and shell-looking input without session calls", async () => {
    const { command, calls } = await setupPlugin();
    const cleanup = command("docs-cleanup");
    for (const args of [
      "auto",
      "FULL",
      "main",
      "branch refs/heads/main",
      "uncommitted full",
      '"full"',
      "!`printf full`",
    ]) {
      await assert.rejects(cleanup.execute(invoke(args)), {
        message: "Usage: /docs-cleanup [uncommitted|branch|full]",
      });
    }
    assert.deepEqual(calls, []);
  });

  it("does not submit a prompt if switching to build fails", async () => {
    const error = new Error("build unavailable");
    const { command, calls } = await setupPlugin(error);
    await assert.rejects(
      command("docs-cleanup").execute(invoke("full")),
      error,
    );
    assert.deepEqual(calls, [
      { type: "switch", input: { sessionID, agent: "build" } },
    ]);
  });
});
