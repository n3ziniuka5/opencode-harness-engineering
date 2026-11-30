import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  childSessionID,
  invoke,
  sessionID,
  sessionModel,
  setupPlugin,
} from "./plugin-fixture.js";

describe("deslop-complexity command", () => {
  it("dispatches explicit uncommitted mode to a build child", async (t) => {
    const fixture = await setupPlugin();
    t.after(fixture.dispose);
    const { command, calls } = fixture;
    await command("deslop-complexity").execute(invoke("uncommitted"));

    assert.equal(calls.length, 3);
    const [parent, created, dispatched] = calls;
    assert.deepEqual(parent, { type: "get", input: { sessionID } });
    assert.deepEqual(created, {
      type: "create",
      input: {
        parentID: sessionID,
        title: "/deslop-complexity",
        agent: "build",
        model: sessionModel,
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
