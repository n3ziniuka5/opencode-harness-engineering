import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import type { CleanupProgress } from "../src/deslop-progress-rpc.js";
import { gitFixture } from "./git-fixture.js";
import {
  invoke,
  otherSessionID,
  sessionID,
  setupPlugin,
} from "./plugin-fixture.js";

const commands = ["deslop-tests", "deslop-complexity", "deslop-docs"];
const statuses = (snapshot: CleanupProgress | null) =>
  snapshot?.passes.map(({ status }) => status);

test("manual deslop advances each pass once when the first result appears more than two seconds after wait", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const fixture = await setupPlugin();
  t.after(fixture.dispose);
  await fixture.command("deslop").execute(invoke("uncommitted"));
  const tests = (await fixture.whenAdmitted(0)).sessionID;
  t.mock.timers.tick(5_000);
  assert.equal((await fixture.snapshot())?.passes[0]?.status, "running");
  fixture.releaseWait(tests);
  await setImmediate();
  t.mock.timers.tick(3_200);
  await setImmediate();
  assert.deepEqual(statuses(await fixture.snapshot()), [
    "running",
    "pending",
    "pending",
  ]);
  fixture.recordOutcome(tests, "succeeded");
  t.mock.timers.tick(100);
  await setImmediate();
  assert.equal(fixture.prompts.length, 1);
  fixture.recordCompletionHistory(tests, {
    outcome: "succeeded",
    text: "Deslop result: completed",
  });
  // The host's terminal event triggers a read without another timer tick.
  fixture.executionEvent(tests, "session.execution.succeeded");
  const complexity = await fixture.whenAdmitted(1);
  assert.deepEqual(statuses(await fixture.snapshot()), [
    "succeeded",
    "running",
    "pending",
  ]);
  assert.equal(fixture.prompts.length, 2);
  fixture.complete(complexity.sessionID);
  fixture.complete((await fixture.whenAdmitted(2)).sessionID);
  await fixture.whenProgress(
    (run) => run?.passes.every(({ status }) => status === "succeeded") === true,
  );
  assert.equal(fixture.prompts.length, 3);
  assert.deepEqual(fixture.interruptions, []);
});

test("manual deslop waits for a new execution observed during result confirmation", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const fixture = await setupPlugin();
  t.after(fixture.dispose);
  await fixture.command("deslop").execute(invoke("uncommitted"));
  const tests = (await fixture.whenAdmitted(0)).sessionID;
  fixture.recordCompletionHistory(tests, { outcome: "succeeded", idleAt: 1 });
  fixture.releaseWait(tests);
  await setImmediate();
  t.mock.timers.tick(3_200);
  await setImmediate();

  fixture.holdWait(tests);
  fixture.executionEvent(tests, "session.execution.started");
  await setImmediate();
  t.mock.timers.tick(5_000);
  await setImmediate();
  assert.deepEqual(statuses(await fixture.snapshot()), [
    "running",
    "pending",
    "pending",
  ]);
  assert.equal(fixture.prompts.length, 1);
  fixture.complete(tests);
  await fixture.whenAdmitted(1);
  assert.equal((await fixture.snapshot())?.passes[0]?.status, "succeeded");
  assert.deepEqual(fixture.interruptions, []);
});

test("a stale marker cannot advance the run, and a late result cannot affect a replacement run", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const fixture = await setupPlugin();
  t.after(fixture.dispose);
  await fixture.command("deslop").execute(invoke("uncommitted"));
  const tests = (await fixture.whenAdmitted(0)).sessionID as typeof sessionID;
  fixture.recordCompletionHistory(tests, {
    outcome: "succeeded",
    idleAt: 1,
    text: "Deslop result: completed",
  });
  fixture.recordOutcome(tests, "succeeded");
  fixture.releaseWait(tests);
  await setImmediate();
  assert.equal((await fixture.snapshot())?.passes[0]?.status, "running");

  // The current idle is now visible, but only the previous execution replied.
  fixture.recordCompletionHistory(tests, { outcome: "succeeded" });
  fixture.executionEvent(tests, "session.execution.succeeded");
  await setImmediate();
  assert.equal((await fixture.snapshot())?.passes[0]?.status, "running");

  t.mock.timers.tick(5_000);
  const closed = await fixture.whenProgress(
    (run) => run?.passes[0]?.reason === "result_unconfirmed",
  );
  assert.deepEqual(statuses(closed), ["failed", "skipped", "skipped"]);
  assert.deepEqual(fixture.interruptions, []);

  await fixture.command("deslop-tests").execute(invoke("uncommitted"));
  fixture.complete(tests);
  await fixture.onIdle({ sessionID: tests, background: [] });
  assert.equal(fixture.prompts.length, 2);
  assert.deepEqual(statuses(await fixture.snapshot()), ["running"]);
  fixture.complete((await fixture.whenAdmitted(1)).sessionID);
  await fixture.whenProgress((run) => run?.passes[0]?.status === "succeeded");
});

test("deslop moves through the bundled passes exactly once using the initially selected mode", async (t) => {
  const { root, git, write } = gitFixture(t);
  git("switch", "-c", "feature");
  const fixture = await setupPlugin({
    directory: root,
    parentModel: {
      providerID: "openai",
      id: "gpt-6.2-astra",
      variant: "medium",
    },
  });
  t.after(fixture.dispose);
  const input = invoke("", "steer");

  await fixture.command("deslop").execute(input);
  assert.equal(fixture.prompts.length, 1);
  assert.deepEqual(await fixture.snapshot(), {
    sessionID,
    command: "deslop",
    scope: { status: "resolved", mode: "branch" },
    passes: commands.map((command, index) => ({
      command,
      status: index === 0 ? "running" : "pending",
    })),
  });
  write("tracked.txt", "Tests just left an edit\n");
  for (const [index, label] of ["Tests", "Complexity", "Docs"].entries()) {
    const prompt = await fixture.whenAdmitted(index);
    assert.equal(fixture.prompts.length, index + 1);
    assert.equal(
      prompt.text.split("\n").at(-1),
      `${label} cleanup mode: branch`,
    );
    assert.deepEqual(
      {
        files: prompt.files,
        agents: prompt.agents,
        skills: prompt.skills,
        delivery: prompt.delivery,
      },
      {
        files: input.prompt.files,
        agents: input.prompt.agents,
        skills: input.prompt.skills,
        delivery: input.delivery,
      },
    );
    assert.deepEqual(
      statuses(await fixture.snapshot()),
      commands.map((_, position) =>
        position < index
          ? "succeeded"
          : position === index
            ? "running"
            : "pending",
      ),
    );
    fixture.complete(prompt.sessionID);
  }
  await fixture.whenProgress(
    (run) => run?.passes.every(({ status }) => status === "succeeded") === true,
  );
  assert.equal(
    new Set(fixture.prompts.map(({ sessionID }) => sessionID)).size,
    3,
  );
  assert.deepEqual(
    fixture.calls.flatMap((call) =>
      call.type === "create"
        ? [{ title: call.input.title, model: call.input.model }]
        : [],
    ),
    commands.map((name) => ({
      title: `/${name}`,
      model: { providerID: "openai", id: "gpt-6.2-sol", variant: "high" },
    })),
  );
});

test("automatic selection reserves the parent before Git, and denial starts no pass", async (t) => {
  const approval = Promise.withResolvers<void>();
  const asked = Promise.withResolvers<void>();
  const fixture = await setupPlugin({
    assertPermission: () => {
      asked.resolve();
      return approval.promise;
    },
  });
  t.after(fixture.dispose);
  const execute = fixture.command("deslop").execute;
  await assert.rejects(execute(invoke("auto")), {
    message: "Usage: /deslop [uncommitted|branch|full]",
  });
  assert.deepEqual(fixture.calls, []);
  assert.deepEqual(fixture.permissions, []);
  assert.equal(await fixture.snapshot(), null);

  const invocation = execute(invoke(""));
  const rejected = assert.rejects(invocation, /requires permission/);
  await asked.promise;
  const resolving = await fixture.snapshot();
  assert.deepEqual(resolving?.scope, { status: "resolving" });
  assert.deepEqual(statuses(resolving), ["pending", "pending", "pending"]);
  await assert.rejects(
    fixture.command("deslop-docs").execute(invoke("full")),
    /already active/,
  );
  assert.deepEqual(await fixture.snapshot(), resolving);

  await fixture
    .command("deslop-docs")
    .execute({ ...invoke("full"), sessionID: otherSessionID });
  assert.deepEqual(statuses(await fixture.snapshot(otherSessionID)), [
    "running",
  ]);
  assert.equal(fixture.permissions.length, 1);
  approval.reject(new Error("Permission denied"));
  await rejected;
  assert.deepEqual((await fixture.snapshot())?.scope, {
    status: "blocked",
    reason: "permission_required",
  });
  assert.deepEqual(statuses(await fixture.snapshot()), [
    "skipped",
    "skipped",
    "skipped",
  ]);
  assert.equal(fixture.prompts.length, 1); // Only the explicit run in the other session.
  const other = await fixture.whenAdmitted(0);
  fixture.complete(other.sessionID);
  await fixture.whenProgress(
    (run) => run?.passes[0]?.status === "succeeded",
    otherSessionID,
  );
});

test("a standalone command retains one progress row and can replace a finished run", async (t) => {
  const fixture = await setupPlugin();
  t.after(fixture.dispose);
  const standalone = fixture.command("deslop-tests");
  await standalone.execute(invoke("full"));
  assert.deepEqual(statuses(await fixture.snapshot()), ["running"]);
  await assert.rejects(
    fixture.command("deslop").execute(invoke("uncommitted")),
    /already active/,
  );
  fixture.complete((await fixture.whenAdmitted(0)).sessionID);
  await fixture.whenProgress((run) => run?.passes[0]?.status === "succeeded");
  assert.equal(fixture.prompts.length, 1);
  await standalone.execute(invoke("branch"));
  assert.deepEqual(statuses(await fixture.snapshot()), ["running"]);
  assert.deepEqual((await fixture.snapshot())?.scope, {
    status: "resolved",
    mode: "branch",
  });
  assert.deepEqual(fixture.permissions, []);
});

for (const scenario of [
  {
    label: "host failure",
    completion: { outcome: "failed" },
    reason: "execution_failed",
  },
  {
    label: "interruption",
    completion: { outcome: "interrupted" },
    reason: "interrupted",
  },
  {
    label: "reported blocker",
    completion: { outcome: "succeeded", text: "Deslop result: blocked" },
    reason: "cleanup_blocked",
  },
  {
    label: "failed required check",
    completion: { outcome: "succeeded", text: "Deslop result: failed" },
    reason: "execution_failed",
  },
  {
    label: "assistant error masked by a later empty idle",
    completion: {
      outcome: "succeeded",
      text: "Deslop result: completed",
      assistantFailed: true,
    },
    reason: "execution_failed",
  },
  {
    label: "earlier assistant marker",
    completion: {
      outcome: "succeeded",
      earlierText: "Deslop result: completed",
      text: "Unconfirmed.",
    },
    reason: "result_unconfirmed",
  },
  {
    label: "marker from a different prompt in the same child",
    differentPrompt: true,
    completion: { outcome: "succeeded", text: "Deslop result: completed" },
    reason: "result_unconfirmed",
  },
  {
    label: "fenced marker",
    completion: {
      outcome: "succeeded",
      text: "Example:\n```\nDeslop result: completed",
    },
    reason: "result_unconfirmed",
  },
  {
    label: "conflicting markers",
    completion: {
      outcome: "succeeded",
      text: "Deslop result: blocked\nDeslop result: completed",
    },
    reason: "result_unconfirmed",
  },
  {
    label: "wait error",
    completion: { waitError: new Error("SDK failed") },
    reason: "execution_failed",
    interrupt: true,
  },
] as const) {
  test(`deslop stops later passes: ${scenario.label}`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const fixture = await setupPlugin();
    t.after(fixture.dispose);
    await fixture.command("deslop").execute(invoke("full"));
    fixture.complete((await fixture.whenAdmitted(0)).sessionID);
    const child = await fixture.whenAdmitted(1);
    if ("differentPrompt" in scenario)
      await fixture.session.prompt({
        sessionID: child.sessionID,
        text: "A separate request.",
      });
    fixture.complete(child.sessionID, scenario.completion);
    await setImmediate();
    if ("interrupt" in scenario) {
      assert.equal((await fixture.snapshot())?.passes[1]?.status, "running");
      await assert.rejects(
        fixture.command("deslop").execute(invoke("uncommitted")),
        /already active/,
      );
      fixture.holdWait(child.sessionID);
      fixture.complete(child.sessionID, { outcome: "failed" });
      await fixture.onIdle({
        sessionID: child.sessionID as typeof sessionID,
        background: [],
      });
    }
    t.mock.timers.tick(5_000);
    const stopped = await fixture.whenProgress(
      (run) => run?.passes[2]?.status === "skipped",
    );
    assert.deepEqual(statuses(stopped), [
      "succeeded",
      scenario.reason === "interrupted" ? "cancelled" : "failed",
      "skipped",
    ]);
    assert.equal(stopped?.passes[1]?.reason, scenario.reason);
    assert.equal(fixture.prompts.length, "differentPrompt" in scenario ? 3 : 2);
    assert.deepEqual(
      fixture.interruptions,
      "interrupt" in scenario ? [child.sessionID] : [],
    );
  });
}

test("a child created in another location never receives the cleanup prompt", async (t) => {
  const fixture = await setupPlugin({
    childDirectory: (index) => (index === 1 ? "/moved" : undefined),
  });
  t.after(fixture.dispose);
  await fixture.command("deslop").execute(invoke("full"));
  fixture.complete((await fixture.whenAdmitted(0)).sessionID);
  const stopped = await fixture.whenProgress(
    (run) => run?.passes[2]?.status === "skipped",
  );
  assert.deepEqual(statuses(stopped), ["succeeded", "failed", "skipped"]);
  assert.equal(stopped?.passes[1]?.reason, "admission_failed");
  assert.equal(fixture.prompts.length, 1);
});

test("the cleanup idle hook waits for the pass's delegated discovery", async (t) => {
  const fixture = await setupPlugin();
  t.after(fixture.dispose);
  await fixture.command("deslop-tests").execute(invoke("full"));
  const pass = await fixture.whenAdmitted(0);
  const delegate = await fixture.waitForDelegate(
    pass.sessionID as typeof sessionID,
  );
  assert.deepEqual(fixture.waits, [pass.sessionID, delegate.id]);
  assert.deepEqual(statuses(await fixture.snapshot()), ["running"]);
  fixture.complete(delegate.id);
  await delegate.idle;
  fixture.complete(pass.sessionID);
  await fixture.whenProgress((run) => run?.passes[0]?.status === "succeeded");
});

test("unload interrupts only the owned child and disposes progress", async () => {
  const fixture = await setupPlugin();
  await fixture.command("deslop").execute(invoke("full"));
  await fixture.dispose();
  assert.deepEqual(fixture.interruptions, [fixture.prompts[0]?.sessionID]);
  assert.equal(fixture.prompts.length, 1);
  await assert.rejects(fixture.snapshot(), /Expected progress RPC/);
});
