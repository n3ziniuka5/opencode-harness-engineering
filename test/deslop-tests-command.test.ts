import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  childSessionID,
  invoke,
  sessionID,
  setupPlugin,
} from "./plugin-fixture.js";

describe("deslop-tests command", () => {
  it("dispatches a normalized branch mode and attachments to a build child", async (t) => {
    const fixture = await setupPlugin({
      parentModel: {
        providerID: "openai",
        id: "gpt-6.2-astra",
        variant: "medium",
      },
    });
    t.after(fixture.dispose);
    const { command, calls } = fixture;
    const input = invoke(" \tbranch \n", "steer");
    await command("deslop-tests").execute(input);

    const launch = calls.filter(({ type }) => type !== "get");
    assert.equal(launch.length, 2);
    const [created, dispatched] = launch;
    assert.deepEqual(created, {
      type: "create",
      input: {
        parentID: sessionID,
        title: "/deslop-tests",
        agent: "build",
        model: { providerID: "openai", id: "gpt-6.2-sol", variant: "high" },
      },
    });
    assert.ok(dispatched?.type === "prompt");
    const { text, ...routing } = dispatched.input;
    assert.equal(text.split("\n").at(-1), "Tests cleanup mode: branch");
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
