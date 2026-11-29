import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  childSessionID,
  invoke,
  sessionID,
  sessionModel,
  setupPlugin,
} from "./plugin-fixture.js";

describe("deslop-tests command", () => {
  it("dispatches a normalized branch mode and attachments to a build child", async () => {
    const { command, calls } = await setupPlugin();
    const input = invoke(" \tbranch \n", "steer");
    await command("deslop-tests").execute(input);

    assert.equal(calls.length, 3);
    const [parent, created, dispatched] = calls;
    assert.deepEqual(parent, { type: "get", input: { sessionID } });
    assert.deepEqual(created, {
      type: "create",
      input: {
        parentID: sessionID,
        title: "/deslop-tests",
        agent: "build",
        model: sessionModel,
      },
    });
    assert.ok(dispatched?.type === "prompt");
    const { text, ...routing } = dispatched.input;
    const modeLine = "Tests cleanup mode: branch";
    assert.equal(text.split("\n").at(-1), modeLine);
    assert.deepEqual(text.match(/^Tests cleanup mode: .*$/gm), [modeLine]);
    assert.deepEqual(routing, {
      files: input.prompt.files,
      agents: input.prompt.agents,
      skills: input.prompt.skills,
      sessionID: childSessionID,
      delivery: "steer",
    });
  });

  it("rejects an unsupported argument with its own usage error before session calls", async () => {
    const { command, calls } = await setupPlugin();
    await assert.rejects(command("deslop-tests").execute(invoke("auto")), {
      message: "Usage: /deslop-tests [uncommitted|branch|full]",
    });
    assert.deepEqual(calls, []);
  });
});
