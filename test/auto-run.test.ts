import assert from "node:assert/strict";
import { it } from "node:test";
import { setImmediate } from "node:timers/promises";
import { Agent, Model } from "@opencode/plugin";
import {
  invoke,
  otherSessionID,
  sessionID,
  sessionModel,
  setupPlugin,
} from "./plugin-fixture.js";

type Fixture = Awaited<ReturnType<typeof setupPlugin>>;
type Before =
  import("@opencode/plugin/promise/tool").ToolHooks["execute.before"];

const astra = { ...sessionModel, id: "gpt-6.2-astra" };
const buildModel = "openai/gpt-6.2-sol#high";
const args = "implement docs/exec-plans/active/2026-12-01-feature.md";
const prefix = "You are a subagent spawned by another session.\n";
const completed = "Implemented and verified.\nAuto build result: completed";
const verificationBlocked =
  "Development is complete and local unit checks passed. The required release smoke test needs access to the build artifact.\n\nAuto build result: verification-blocked";
const cleanupFailure = {
  outcome: "succeeded",
  text: "The pricing check failed after cleanup.\nDeslop result: failed",
} as const;
const pending = (fixture: Fixture) =>
  fixture.onIdle({ sessionID, background: [] });

function call(
  fixture: Fixture,
  prompt = args,
  options: { agent?: string; target?: string; child?: string } = {},
) {
  const agent = Agent.ID.make(options.agent ?? "auto");
  const messageID = fixture.recordToolTurn(agent) as Before["messageID"];
  const input = {
    agent: options.target ?? "build",
    description: "Implement fixture plan",
    prompt,
    model: "openai/configured-build#high",
    ...(options.child && { sessionID: options.child }),
  };
  return {
    tool: "subagent",
    codemode: false,
    sessionID,
    agent,
    messageID,
    id: `call_${messageID}` as Before["id"],
    input,
  } satisfies Before;
}

async function admit(
  fixture: Fixture,
  request = call(fixture),
  { text = prefix + request.input.prompt, wrongResult = false } = {},
) {
  const { variant, ...model } = Model.Ref.parse(request.input.model);
  const child = await fixture.session.create({
    parentID: sessionID,
    agent: request.input.agent,
    title: request.input.description,
    model: { ...model, ...(variant !== undefined && { variant }) },
  });
  const admitted = await fixture.session.prompt({ sessionID: child.id, text });
  const reportedID = wrongResult ? "ses_wrong_child" : child.id;
  await fixture.toolHooks["execute.after"]?.({
    ...request,
    status: "completed",
    result: {
      output: { sessionID: reportedID, status: "running" },
      metadata: {
        sessionID: child.id,
        status: "running",
      },
    },
  });
  return { child, admitted };
}

async function initialBuild(
  fixture: Fixture,
  options?: Parameters<typeof admit>[2] & {
    prompt?: string;
    userText?: string;
  },
) {
  await fixture.session.prompt({
    sessionID,
    text: options?.userText ?? "I approve implementing the reviewed plan.",
  });
  const request = call(fixture, options?.prompt);
  await fixture.toolHooks["execute.before"]?.(request);
  return { request, ...(await admit(fixture, request, options)) };
}

function completeBuild(fixture: Fixture, id: string, text = completed) {
  fixture.complete(id, { outcome: "succeeded", text });
  fixture.nativeReport(id, text);
}

async function cleanupChild(
  fixture: Fixture,
  admission: number,
  title: string,
) {
  const prompt = await Promise.race([
    fixture.whenAdmitted(admission),
    fixture.whenSynthetic.then(({ text }) => assert.fail(text)),
  ]);
  const child = await fixture.session.get({ sessionID: prompt.sessionID });
  assert.equal(child.title, title);
  assert.equal(prompt.delivery, "steer");
  if (title.startsWith("/"))
    assert.match(prompt.text, /cleanup mode: uncommitted$/);
  assert.equal(fixture.synthetic.length, 0);
  return prompt.sessionID;
}

it("cleans up a verified Build on Sol and allows a commit handoff as soon as cleanup reports completion", async (t) => {
  const fixture = await setupPlugin({
    parentAgent: "auto",
    parentModel: astra,
  });
  t.after(fixture.dispose);
  const { child, admitted, request } = await initialBuild(fixture);
  assert.equal(request.input.model, buildModel);
  assert.equal(admitted.payload.text, args);
  const system = await fixture.contextSystem(child.id as typeof sessionID);
  assert.equal(system.length, 1);
  assert.match(
    (await fixture.contextSystem(sessionID, "auto"))[0]?.text ?? "",
    /initial Build or confirmation/,
  );
  assert.equal((await fixture.contextSystem(sessionID)).length, 0);
  assert.deepEqual(await fixture.contextSystem(otherSessionID, "auto"), []);

  const earlyCommit = call(fixture, "Commit the changes as requested.", {
    child: child.id,
  });
  await assert.rejects(
    async () => fixture.toolHooks["execute.before"]?.(earlyCommit),
    /already has an initial Build/,
  );
  const delegate = await fixture.waitForDelegate(child.id as typeof sessionID);
  assert.ok(fixture.waits.includes(delegate.id));
  fixture.nativeReport(child.id, completed, "completed", "running");
  await pending(fixture);
  assert.equal(await fixture.snapshot(), null);
  fixture.complete(delegate.id);
  await delegate.idle;
  const callsBeforeCleanup = fixture.calls.length;
  completeBuild(fixture, child.id);
  await Promise.all([pending(fixture), pending(fixture)]);

  const tests = await cleanupChild(fixture, 2, "/deslop-tests");
  assert.match(
    (await fixture.contextSystem(sessionID, "auto"))[0]?.text ?? "",
    /Automatic cleanup is starting, running, or stopping/,
  );
  await assert.rejects(
    async () => fixture.toolHooks["execute.before"]?.(earlyCommit),
    /already has an initial Build/,
  );
  fixture.complete(tests);
  const complexity = await cleanupChild(fixture, 3, "/deslop-complexity");
  fixture.complete(complexity, cleanupFailure);
  const repair = await cleanupChild(fixture, 4, "Repair /deslop-complexity");
  assert.deepEqual((await fixture.snapshot())?.passes, [
    { command: "deslop-tests", status: "succeeded" },
    { command: "deslop-complexity", status: "running" },
    { command: "deslop-docs", status: "pending" },
  ]);
  fixture.complete(repair);
  const docs = await cleanupChild(fixture, 5, "/deslop-docs");
  fixture.complete(docs);
  assert.match(
    (await fixture.whenSynthetic).text,
    /^Auto cleanup status: complete\./,
  );
  assert.deepEqual(await fixture.contextSystem(sessionID, "auto"), []);
  assert.deepEqual(fixture.parent.model, astra);
  const buildPermission = {
    sessionID,
    agent: "auto",
    action: "subagent",
    resources: ["build"],
    save: [],
  };
  assert.deepEqual(fixture.permissions, [buildPermission, buildPermission]);

  const commit = call(fixture, "Commit the cleaned changes as requested.", {
    child: child.id,
  });
  await fixture.toolHooks["execute.before"]?.(commit);
  assert.equal(commit.input.model, buildModel);
  const followup = await fixture.session.prompt({
    sessionID: child.id,
    text: commit.input.prompt,
  });
  assert.equal(followup.payload.text, commit.input.prompt);
  assert.deepEqual(
    await fixture.contextSystem(child.id as typeof sessionID),
    [],
  );
  await pending(fixture);
  assert.equal(fixture.synthetic.length, 1);
  assert.deepEqual(
    fixture.calls
      .slice(callsBeforeCleanup)
      .flatMap((call) => (call.type === "create" ? [call.input] : [])),
    [
      "/deslop-tests",
      "/deslop-complexity",
      "Repair /deslop-complexity",
      "/deslop-docs",
    ].map((title) => ({
      title,
      parentID: sessionID,
      agent: "build",
      model: sessionModel,
    })),
  );
});

it(
  "cleans up once after the parent is steered during the initial Build",
  { timeout: 2_000 },
  async (t) => {
    const delayedText = "Also check the single-item case.";
    const steerSeen = Promise.withResolvers<void>();
    const deliverSteer = Promise.withResolvers<void>();
    const fixture = await setupPlugin({
      parentAgent: "auto",
      async beforePromptAdmission({ text }) {
        if (text !== delayedText) return;
        steerSeen.resolve();
        await deliverSteer.promise;
      },
    });
    t.after(fixture.dispose);
    t.after(() => deliverSteer.resolve());
    const { child } = await initialBuild(fixture);
    await fixture.session.prompt({
      sessionID,
      text: "For the same implementation, include the empty-input case.",
      delivery: "steer",
    });
    await fixture.onIdle({
      sessionID,
      background: [
        {
          kind: "subagent",
          sessionID,
          childSessionID: child.id as typeof sessionID,
          agent: "build",
          description: "Implement fixture plan",
        },
      ],
    });
    assert.equal(await fixture.snapshot(), null);

    const delayedSteer = fixture.session.prompt({
      sessionID,
      text: delayedText,
      delivery: "steer",
    });
    await steerSeen.promise;
    completeBuild(fixture, child.id);
    await Promise.all([pending(fixture), pending(fixture)]);
    const tests = await cleanupChild(fixture, 3, "/deslop-tests");
    deliverSteer.resolve();
    await delayedSteer;
    fixture.complete(tests);
    const complexity = await cleanupChild(fixture, 5, "/deslop-complexity");
    fixture.complete(complexity);
    const docs = await cleanupChild(fixture, 6, "/deslop-docs");
    fixture.complete(docs);
    assert.match(
      (await fixture.whenSynthetic).text,
      /^Auto cleanup status: complete\./,
    );
    await pending(fixture);
    assert.equal(fixture.synthetic.length, 1);
    assert.equal(
      fixture.calls.filter(({ type }) => type === "create").length,
      4,
    );
  },
);

it("correlates admitted children and leaves unrelated tool calls and scaffold handoffs alone", async (t) => {
  const fixture = await setupPlugin({ parentAgent: "auto" });
  t.after(fixture.dispose);
  for (const request of [
    call(fixture, args, { agent: "draft" }),
    call(fixture, args, { target: "ask" }),
  ]) {
    await fixture.toolHooks["execute.before"]?.(request);
    assert.equal(request.input.model, "openai/configured-build#high");
    const { admitted } = await admit(fixture, request);
    assert.equal(admitted.payload.text, prefix + args);
  }
  const scaffold = call(
    fixture,
    "Scaffold the repository; literal focus: $(focus).",
  );
  await fixture.toolHooks["execute.before"]?.(scaffold);
  assert.equal(scaffold.input.model, buildModel);
  const { admitted } = await admit(fixture, scaffold);
  assert.equal(admitted.payload.text, prefix + scaffold.input.prompt);

  for (const path of ["/plan.md", "../plan.md", "C:\\plan.md", "plan\n.md"]) {
    await assert.rejects(
      async () =>
        fixture.toolHooks["execute.before"]?.(
          call(fixture, `implement ${path}`),
        ),
      /one literal worktree-relative Markdown path/,
    );
  }
  const { child } = await initialBuild(fixture, {
    text: args,
    wrongResult: true,
  });
  completeBuild(fixture, child.id);
  await pending(fixture);
  assert.equal(await fixture.snapshot(), null);
  assert.equal(fixture.storage.size, 0);
});

it("requires a native report from the admitted Build after its own final result", async (t) => {
  const fixture = await setupPlugin({ parentAgent: "auto" });
  t.after(fixture.dispose);
  const { child } = await initialBuild(fixture);
  const sibling = await fixture.session.create({
    parentID: sessionID,
    agent: "build",
  });
  fixture.complete(child.id, { outcome: "succeeded", text: completed });
  fixture.nativeReport(sibling.id, completed);
  await pending(fixture);
  assert.equal(await fixture.snapshot(), null);
  const fake = fixture.parentHistory.at(-1);
  assert.ok(fake?.type === "synthetic");
  await fixture.session.prompt({
    sessionID,
    text: fake.text.replace(sibling.id, child.id),
  });
  await pending(fixture);
  assert.equal(await fixture.snapshot(), null);
  assert.equal(fixture.storage.size, 0);
});

it("cleans up once after completed development with blocked verification and leaves delivery pending", async (t) => {
  const fixture = await setupPlugin({ parentAgent: "auto" });
  t.after(fixture.dispose);
  const { child } = await initialBuild(fixture, {
    userText: "Implement the reviewed plan and commit the verified changes.",
  });
  completeBuild(fixture, child.id, verificationBlocked);

  await Promise.all([pending(fixture), pending(fixture)]);
  const tests = await cleanupChild(fixture, 2, "/deslop-tests");
  fixture.complete(tests, cleanupFailure);
  const repair = await cleanupChild(fixture, 3, "Repair /deslop-tests");
  fixture.complete(repair);
  const complexity = await cleanupChild(fixture, 4, "/deslop-complexity");
  fixture.complete(complexity);
  const docs = await cleanupChild(fixture, 5, "/deslop-docs");
  fixture.complete(docs);
  const notice = await fixture.whenSynthetic;
  assert.match(
    notice.text,
    /^Auto cleanup status: complete with verification blocked\./,
  );
  assert.match(notice.text, /All three uncommitted cleanup passes finished/);
  assert.ok(notice.text.includes(`Build ${child.id} report`));
  assert.match(notice.text, /requested delivery remains pending/);
  assert.doesNotMatch(notice.text, /access to the build artifact/);

  await pending(fixture);
  assert.equal(fixture.synthetic.length, 1);
  assert.equal(
    fixture.calls.filter((entry) => entry.type === "create").length,
    5,
  );
});

for (const [name, completion, reason] of [
  ["reports failure", cleanupFailure, "execution_failed"],
  [
    "has only an earlier completion marker",
    {
      outcome: "succeeded",
      earlierText: "Deslop result: completed",
      text: "More verification is needed.",
    },
    "result_unconfirmed",
  ],
  [
    "completes after being steered",
    { outcome: "succeeded", text: "Deslop result: completed" },
    "result_unconfirmed",
  ],
] as const) {
  it(`stops cleanup when the repair ${name}`, async (t) => {
    const fixture = await setupPlugin({ parentAgent: "auto" });
    t.after(fixture.dispose);
    const { child } = await initialBuild(fixture);
    completeBuild(fixture, child.id);
    await pending(fixture);
    const tests = await cleanupChild(fixture, 2, "/deslop-tests");
    fixture.complete(tests, cleanupFailure);
    const repair = await cleanupChild(fixture, 3, "Repair /deslop-tests");
    if (name === "completes after being steered")
      await fixture.session.prompt({
        sessionID: repair,
        text: "Check some other changes.",
      });
    fixture.complete(repair, completion);

    assert.match(
      (await fixture.whenSynthetic).text,
      /^Auto cleanup status: failed or unconfirmed in \/deslop-tests/,
    );
    assert.deepEqual((await fixture.snapshot())?.passes, [
      { command: "deslop-tests", status: "failed", reason },
      { command: "deslop-complexity", status: "skipped" },
      { command: "deslop-docs", status: "skipped" },
    ]);
    assert.equal(
      fixture.calls.filter(({ type }) => type === "create").length,
      3,
    );
  });
}

it("does not start a repair after Build delegation is denied", async (t) => {
  let permissionChecks = 0;
  const fixture = await setupPlugin({
    parentAgent: "auto",
    async assertPermission() {
      if (++permissionChecks === 2) throw new Error("Denied");
    },
  });
  t.after(fixture.dispose);
  const { child } = await initialBuild(fixture);
  completeBuild(fixture, child.id);
  await pending(fixture);
  const tests = await cleanupChild(fixture, 2, "/deslop-tests");
  fixture.complete(tests, cleanupFailure);

  assert.match(
    (await fixture.whenSynthetic).text,
    /^Auto cleanup status: blocked in \/deslop-tests/,
  );
  assert.deepEqual((await fixture.snapshot())?.passes, [
    { command: "deslop-tests", status: "failed", reason: "cleanup_blocked" },
    { command: "deslop-complexity", status: "skipped" },
    { command: "deslop-docs", status: "skipped" },
  ]);
  assert.equal(fixture.calls.filter(({ type }) => type === "create").length, 2);
});

it("does not advance or report success after the Auto turn is superseded during repair", async (t) => {
  const fixture = await setupPlugin({ parentAgent: "auto" });
  t.after(fixture.dispose);
  const { child } = await initialBuild(fixture);
  completeBuild(fixture, child.id);
  await pending(fixture);
  const tests = await cleanupChild(fixture, 2, "/deslop-tests");
  fixture.complete(tests, cleanupFailure);
  const repair = await cleanupChild(fixture, 3, "Repair /deslop-tests");

  await fixture.session.prompt({
    sessionID,
    text: "Adjust the implementation after this repair settles.",
    delivery: "steer",
  });
  assert.match(
    (await fixture.contextSystem(sessionID, "auto"))[0]?.text ?? "",
    /Automatic cleanup is starting, running, or stopping/,
  );
  const prematureReview = call(fixture, "Apply the requested review edit.", {
    child: child.id,
  });
  await assert.rejects(
    async () => fixture.toolHooks["execute.before"]?.(prematureReview),
    /already has an initial Build/,
  );
  const stopped = fixture.whenProgress(
    (snapshot) => snapshot?.passes[0]?.status === "cancelled",
  );
  fixture.complete(repair);
  assert.deepEqual((await stopped)?.passes, [
    { command: "deslop-tests", status: "cancelled", reason: "interrupted" },
    { command: "deslop-complexity", status: "skipped" },
    { command: "deslop-docs", status: "skipped" },
  ]);
  await setImmediate();
  assert.deepEqual(await fixture.contextSystem(sessionID, "auto"), []);
  await fixture.session.prompt({
    sessionID,
    text: "Apply the review edit now.",
  });
  const review = call(fixture, "Apply the requested review edit.", {
    child: child.id,
  });
  await fixture.toolHooks["execute.before"]?.(review);
  const followup = await fixture.session.prompt({
    sessionID: child.id,
    text: review.input.prompt,
  });
  assert.equal(followup.payload.text, review.input.prompt);
  await pending(fixture);
  assert.equal(fixture.synthetic.length, 0);
  assert.equal(fixture.calls.filter(({ type }) => type === "create").length, 3);
});

it("reports a blocked Build without starting cleanup even when its prose says development is complete", async (t) => {
  const fixture = await setupPlugin({ parentAgent: "auto" });
  t.after(fixture.dispose);
  const { child } = await initialBuild(fixture);
  const reportDetails = [
    "Development is complete and local unit checks passed.",
    "The required release smoke test needs access to the build artifact.",
  ];
  const text = [...reportDetails, "", "Auto build result: blocked"].join("\n");
  fixture.complete(child.id, {
    outcome: "succeeded",
    text,
    earlierText: completed,
  });
  fixture.nativeReport(child.id, text, "completed");

  await pending(fixture);
  const [notice] = fixture.synthetic;
  assert.ok(notice);
  assert.equal(notice.sessionID, sessionID);
  assert.equal(notice.description, "Auto cleanup status");
  assert.match(notice.text, /^Auto cleanup status: blocked\./);
  assert.ok(
    notice.text.includes(`Cleanup did not start for Build ${child.id}`),
  );
  assert.match(
    notice.text,
    /because Build did not confirm development was complete/,
  );
  assert.match(notice.text, /See .*Build report for the prerequisite/);
  for (const detail of reportDetails) assert.ok(!notice.text.includes(detail));

  await pending(fixture);
  assert.equal(fixture.synthetic.length, 1);
  assert.equal(await fixture.snapshot(), null);
  assert.equal(fixture.storage.size, 0);
  assert.equal(
    fixture.calls.filter((entry) => entry.type === "create").length,
    1,
  );
  assert.equal(fixture.permissions.length, 0);
});

for (const scenario of [
  {
    name: "interrupted",
    outcome: "interrupted",
    text: completed,
    report: "cancelled",
    status: /interrupted/,
  },
  {
    name: "earlier marker",
    outcome: "succeeded",
    text: "More changes happened after the earlier report.",
    report: "completed",
    status: /could not be confirmed/,
  },
  {
    name: "terminal marker inside a fence",
    outcome: "succeeded",
    text: "```text\nAuto build result: completed",
    report: "completed",
    status: /could not be confirmed/,
  },
  {
    name: "quoted continuation",
    outcome: "succeeded",
    text: "> An example marker:\nAuto build result: verification-blocked",
    report: "completed",
    status: /could not be confirmed/,
  },
  {
    name: "conflicting verification markers",
    outcome: "succeeded",
    text: `${verificationBlocked}\n${completed}`,
    report: "completed",
    status: /could not be confirmed/,
  },
  {
    name: "stale report",
    outcome: "succeeded",
    text: "Current result.\nAuto build result: completed",
    report: "completed",
    status: /could not be confirmed/,
  },
] as const) {
  it(`does not clean up a Build with ${scenario.name}`, async (t) => {
    const fixture = await setupPlugin({ parentAgent: "auto" });
    t.after(fixture.dispose);
    const { child } = await initialBuild(fixture);
    fixture.complete(child.id, {
      outcome: scenario.outcome,
      text: scenario.text,
      earlierText: completed,
    });
    fixture.nativeReport(
      child.id,
      scenario.name === "stale report" ? completed : scenario.text,
      scenario.report,
    );
    await pending(fixture);
    assert.equal(fixture.storage.size, 0);
    assert.equal(await fixture.snapshot(), null);
    assert.equal(fixture.synthetic.length, 1);
    assert.match(fixture.synthetic[0]?.text ?? "", scenario.status);
  });
}

for (const stop of [
  "superseded by queued input",
  "interrupted",
  "switched",
  "reloaded",
] as const) {
  it(`does not start cleanup after the Auto turn is ${stop}`, async (t) => {
    const fixture = await setupPlugin({ parentAgent: "auto" });
    t.after(fixture.dispose);
    const { child, admitted } = await initialBuild(fixture);
    if (stop === "superseded by queued input")
      await fixture.session.prompt({
        sessionID,
        text: "Queue an unrelated task.",
        delivery: "queue",
      });
    if (stop === "interrupted")
      fixture.parentHistory.push({
        id: admitted.id as (typeof fixture.parentHistory)[number]["id"],
        type: "idle",
        time: { created: 1 },
        outcome: "interrupted",
      });
    if (stop === "switched") fixture.parent.agent = Agent.ID.make("ask");
    if (stop === "reloaded") await fixture.reload();
    completeBuild(fixture, child.id);
    await pending(fixture);
    assert.equal(await fixture.snapshot(), null);
    assert.equal(fixture.storage.size, 0);
  });
}

it("claims a failed cleanup before admission and never replays it on reload", async (t) => {
  const fixture = await setupPlugin({
    parentAgent: "auto",
    parentModel: astra,
  });
  t.after(fixture.dispose);
  const namedPlan = "implement plans/Release notes.md";
  const { child } = await initialBuild(fixture, {
    prompt: namedPlan,
    text: namedPlan,
  });
  completeBuild(fixture, child.id);
  await pending(fixture);
  const tests = await fixture.whenAdmitted(2);
  fixture.complete(tests.sessionID, { outcome: "failed" });
  assert.match(
    (await fixture.whenSynthetic).text,
    /failed or unconfirmed in \/deslop-tests/,
  );
  assert.equal(
    fixture.calls.filter((entry) => entry.type === "create").length,
    2,
  );

  await fixture.reload();
  await pending(fixture);
  const subsequent = await initialBuild(fixture);
  completeBuild(fixture, subsequent.child.id);
  await pending(fixture);
  assert.match(fixture.synthetic[1]?.text ?? "", /already claimed/);
  assert.equal(await fixture.snapshot(), null);
  assert.equal(
    fixture.calls.filter((entry) => entry.type === "create").length,
    3,
  );

  await fixture.command("deslop").execute(invoke("uncommitted"));
  assert.equal((await fixture.snapshot())?.passes[0]?.status, "running");
});

for (const variant of [undefined, "low"] as const) {
  it(`reports unavailable ${variant ? "high variant" : "Sol model"} without falling back`, async (t) => {
    const fixture = await setupPlugin({
      parentAgent: "auto",
      parentModel: astra,
      models: variant ? [{ ...sessionModel, variants: [{ id: variant }] }] : [],
    });
    t.after(fixture.dispose);
    const { child } = await initialBuild(fixture);
    completeBuild(fixture, child.id);
    await pending(fixture);
    assert.match(
      (await fixture.whenSynthetic).text,
      /gpt-6.2-sol#high is unavailable/,
    );
    assert.equal(await fixture.snapshot(), null);
    assert.equal(
      fixture.calls.filter((entry) => entry.type === "create").length,
      1,
    );
  });
}

it("honors a denied cleanup-time Build permission and consumes the attempt", async (t) => {
  const fixture = await setupPlugin({
    parentAgent: "auto",
    async assertPermission() {
      throw new Error("Denied");
    },
  });
  t.after(fixture.dispose);
  const { child } = await initialBuild(fixture);
  completeBuild(fixture, child.id);
  await pending(fixture);
  assert.match(
    (await fixture.whenSynthetic).text,
    /delegation was not approved/,
  );
  assert.equal(await fixture.snapshot(), null);
  assert.deepEqual([...fixture.storage.values()], [true]);
});
