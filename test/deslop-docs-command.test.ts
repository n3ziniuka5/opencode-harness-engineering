import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  childSessionID,
  invoke,
  sessionID,
  setupPlugin,
} from "./plugin-fixture.js";
import { gitFixture } from "./git-fixture.js";

describe("deslop-docs command", () => {
  it("selects full mode for whitespace-only input on the clean default branch", async (t) => {
    const fixture = await setupPlugin({
      directory: gitFixture(t).root,
      parentModel: {
        providerID: "openai",
        id: "gpt-6.2-astra",
        variant: "medium",
      },
    });
    t.after(fixture.dispose);
    const { command, calls } = fixture;
    const input = invoke(" \t\n ");
    await command("deslop-docs").execute(input);

    const launch = calls.filter(({ type }) => type !== "get");
    assert.equal(launch.length, 2);
    const [created, dispatched] = launch;
    assert.deepEqual(created, {
      type: "create",
      input: {
        parentID: sessionID,
        title: "/deslop-docs",
        agent: "build",
        model: { providerID: "openai", id: "gpt-6.2-sol", variant: "high" },
      },
    });
    assert.ok(dispatched?.type === "prompt");
    const { text, ...routing } = dispatched.input;
    assert.equal(text.split("\n").at(-1), "Docs cleanup mode: full");
    assert.deepEqual(routing, {
      files: input.prompt.files,
      agents: input.prompt.agents,
      skills: input.prompt.skills,
      sessionID: childSessionID,
      delivery: "queue",
    });
  });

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
    const { command, calls } = await setupPlugin({ createError: error });
    await assert.rejects(command("deslop-docs").execute(invoke("full")), error);
    assert.deepEqual(
      calls.map(({ type }) => type),
      ["get", "create"],
    );
  });
});
