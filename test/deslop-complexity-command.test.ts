import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  childSessionID,
  invoke,
  sessionID,
  setupPlugin,
} from "./plugin-fixture.js";

describe("deslop-complexity command", () => {
  it("dispatches explicit uncommitted mode to a build child", async (t) => {
    const fixture = await setupPlugin({
      parentModel: { providerID: "anthropic", id: "claude-sonnet-4-6" },
    });
    t.after(fixture.dispose);
    const { command, calls } = fixture;
    await command("deslop-complexity").execute(invoke("uncommitted"));

    const launch = calls.filter(({ type }) => type !== "get");
    assert.equal(launch.length, 2);
    const [created, dispatched] = launch;
    assert.deepEqual(created, {
      type: "create",
      input: {
        parentID: sessionID,
        title: "/deslop-complexity",
        agent: "build",
        model: { providerID: "openai", id: "gpt-6.2-sol", variant: "high" },
      },
    });
    assert.ok(dispatched?.type === "prompt");
    assert.equal(dispatched.input.sessionID, childSessionID);
    assert.equal(
      dispatched.input.text.split("\n").at(-1),
      "Complexity cleanup mode: uncommitted",
    );
  });

  it("rejects explicit auto with its own usage error before session calls", async () => {
    const { command, calls } = await setupPlugin();
    await assert.rejects(command("deslop-complexity").execute(invoke("auto")), {
      message: "Usage: /deslop-complexity [uncommitted|branch|full]",
    });
    assert.deepEqual(calls, []);
  });
});
