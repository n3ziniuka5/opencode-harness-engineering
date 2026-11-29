import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { invoke, sessionID, setupPlugin } from "./plugin-fixture.js";

describe("init-harness-engineering command", () => {
  for (const focus of ["", "Focus on runbooks: $& $1 !`printf expanded`"]) {
    it(`submits literal focus ${JSON.stringify(focus)} with inherited routing`, async () => {
      const { command, calls } = await setupPlugin();
      const input = invoke(focus, "steer");
      await command("init-harness-engineering").execute(input);

      assert.equal(calls.length, 1);
      const dispatched = calls[0];
      assert.ok(dispatched?.type === "prompt");
      const { text, ...routing } = dispatched.input;
      assert.ok(text.includes(`requested emphasis:\n\n${focus}\n\n# Goal`));
      assert.doesNotMatch(text, /\$ARGUMENTS/);
      assert.match(text, /## Harness-Engineering Posture/);
      assert.deepEqual(routing, {
        files: input.prompt.files,
        agents: input.prompt.agents,
        skills: input.prompt.skills,
        sessionID,
        delivery: "steer",
      });
    });
  }
});
