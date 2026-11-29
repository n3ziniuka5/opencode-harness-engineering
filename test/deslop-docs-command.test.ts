import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  childSessionID,
  invoke,
  sessionID,
  sessionModel,
  setupPlugin,
} from "./plugin-fixture.js";

describe("deslop-docs command", () => {
  for (const [args, mode] of [
    ["", "auto"],
    [" \t\n ", "auto"],
    ["uncommitted", "uncommitted"],
    [" \tfull \n", "full"],
  ] as const) {
    it(`dispatches ${JSON.stringify(args)} as ${mode} in a build child`, async () => {
      const { command, calls } = await setupPlugin();
      const cleanup = command("deslop-docs");
      const input = invoke(args);
      await cleanup.execute(input);

      assert.equal(calls.length, 3);
      assert.deepEqual(calls[0], { type: "get", input: { sessionID } });
      assert.deepEqual(calls[1], {
        type: "create",
        input: {
          parentID: sessionID,
          title: "/deslop-docs",
          agent: "build",
          model: sessionModel,
        },
      });
      const dispatched = calls[2];
      assert.ok(dispatched?.type === "prompt");
      const { text, ...routing } = dispatched.input;
      assert.equal(text.split("\n").at(-1), `Docs cleanup mode: ${mode}`);
      assert.deepEqual(routing, {
        files: input.prompt.files,
        agents: input.prompt.agents,
        skills: input.prompt.skills,
        sessionID: childSessionID,
        delivery: "queue",
      });
    });
  }

  it("rejects invalid modes, refs, extra arguments, and shell-looking input without session calls", async () => {
    const { command, calls } = await setupPlugin();
    const cleanup = command("deslop-docs");
    for (const args of [
      "auto",
      "FULL",
      "main",
      "branch refs/heads/main",
      '"full"',
      "!`printf full`",
    ]) {
      await assert.rejects(cleanup.execute(invoke(args)), {
        message: "Usage: /deslop-docs [uncommitted|branch|full]",
      });
    }
    assert.deepEqual(calls, []);
  });

  it("does not submit a prompt if child creation fails", async () => {
    const error = new Error("child unavailable");
    const { command, calls } = await setupPlugin(error);
    await assert.rejects(command("deslop-docs").execute(invoke("full")), error);
    assert.deepEqual(
      calls.map(({ type }) => type),
      ["get", "create"],
    );
  });
});
