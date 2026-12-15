import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { it } from "node:test";
import { setImmediate } from "node:timers/promises";
import { Agent, Model } from "@opencode/plugin";
import { gitFixture } from "./git-fixture.js";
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
async function pending(fixture: Fixture) {
  await fixture.onIdle({ sessionID, background: [] });
  await setImmediate();
}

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
  {
    text = prefix + request.input.prompt,
    wrongResult = false,
    beforeLink,
  }: {
    text?: string;
    wrongResult?: boolean;
    beforeLink?: (id: typeof sessionID) => Promise<void>;
  } = {},
) {
  const { variant, ...model } = Model.Ref.parse(request.input.model);
  const child = request.input.sessionID
    ? await fixture.session.get({
        sessionID: request.input.sessionID as typeof sessionID,
      })
    : await fixture.session.create({
        parentID: sessionID,
        agent: request.input.agent,
        title: request.input.description,
        model: { ...model, ...(variant !== undefined && { variant }) },
      });
  const admitted = await fixture.session.prompt({ sessionID: child.id, text });
  await beforeLink?.(child.id as typeof sessionID);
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
  const prompt = await fixture.whenAdmitted(admission);
  const child = await fixture.session.get({ sessionID: prompt.sessionID });
  assert.equal(child.title, title);
  assert.equal(prompt.delivery, "steer");
  if (title.startsWith("/"))
    assert.match(prompt.text, /cleanup mode: uncommitted$/);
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
    new RegExp(child.id),
  );
  assert.equal((await fixture.contextSystem(sessionID)).length, 0);
  assert.deepEqual(await fixture.contextSystem(otherSessionID, "auto"), []);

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
    new RegExp(child.id),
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
    (await fixture.whenSynthetic()).text,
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
  const { admitted: handoff } = await admit(fixture, commit, {
    text: commit.input.prompt,
  });
  assert.equal(handoff.sessionID, child.id);
  assert.equal(handoff.payload.text, commit.input.prompt);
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

it("uses the manual uncommitted scope after implementation removes its plan", async (t) => {
  const { root, git, write } = gitFixture(t);
  const plan = args.slice("implement ".length);
  mkdirSync(join(root, dirname(plan)), { recursive: true });
  write(plan, "# Fixture implementation\n");
  git("add", plan);
  git("commit", "-m", "Record the fixture plan");

  const automatic = await setupPlugin({ directory: root, parentAgent: "auto" });
  const manual = await setupPlugin({ directory: root });
  t.after(automatic.dispose);
  t.after(manual.dispose);
  const { child } = await initialBuild(automatic);
  rmSync(join(root, plan));
  const candidate = "pricing.test.js";
  write(
    candidate,
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\ntest("fixture", () => assert.equal(1, 1));\n',
  );
  const status = git("status", "--porcelain");
  const head = git("rev-parse", "HEAD");
  completeBuild(automatic, child.id);
  await pending(automatic);
  await manual.command("deslop").execute(invoke("uncommitted"));

  const passes = [
    { label: "Tests", autoAdmission: 2 },
    { label: "Complexity", autoAdmission: 4 },
    { label: "Docs", autoAdmission: 5 },
  ];
  for (const [index, { label, autoAdmission }] of passes.entries()) {
    const manualPass = await manual.whenAdmitted(index);
    const autoPass = await automatic.whenAdmitted(autoAdmission);
    assert.ok(
      autoPass.text === manualPass.text,
      `${label} scope differs by trigger`,
    );
    assert.equal(
      autoPass.text.split("\n").at(-1),
      `${label} cleanup mode: uncommitted`,
    );
    assert.deepEqual(
      await automatic.contextSystem(autoPass.sessionID as typeof sessionID),
      [],
    );
    manual.complete(manualPass.sessionID);
    if (index !== 0) {
      automatic.complete(autoPass.sessionID);
      continue;
    }

    automatic.complete(autoPass.sessionID, {
      ...cleanupFailure,
      text: `node --test ${candidate} failed after removing the fixture test.\nDeslop result: failed`,
    });
    const repair = await automatic.whenAdmitted(3);
    assert.ok(repair.text.includes(autoPass.sessionID));
    assert.ok(repair.text.includes(candidate));
    assert.ok(!repair.text.includes(plan));
    assert.doesNotMatch(repair.text, new RegExp(`\\b${child.id}\\b`));
    assert.deepEqual(
      await automatic.contextSystem(repair.sessionID as typeof sessionID),
      [],
    );
    automatic.complete(repair.sessionID);
  }
  assert.match(
    (await automatic.whenSynthetic()).text,
    /^Auto cleanup status: complete\./,
  );
  await manual.whenProgress(
    (run) => run?.passes.every(({ status }) => status === "succeeded") === true,
  );
  assert.equal(git("status", "--porcelain"), status);
  assert.equal(git("rev-parse", "HEAD"), head);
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
      (await fixture.whenSynthetic()).text,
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
  const notice = await fixture.whenSynthetic();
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
    "completes after being steered",
    { outcome: "succeeded", text: "Deslop result: completed" },
    "result_unconfirmed",
  ],
] as const) {
  it(`stops cleanup when the repair ${name}`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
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
    await setImmediate();
    t.mock.timers.tick(2_000);

    assert.match(
      (await fixture.whenSynthetic()).text,
      reason === "result_unconfirmed"
        ? /^Auto cleanup status: result unconfirmed in \/deslop-tests/
        : /^Auto cleanup status: failed in \/deslop-tests/,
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
    (await fixture.whenSynthetic()).text,
    /^Auto cleanup status: blocked in \/deslop-tests/,
  );
  assert.deepEqual((await fixture.snapshot())?.passes, [
    { command: "deslop-tests", status: "failed", reason: "cleanup_blocked" },
    { command: "deslop-complexity", status: "skipped" },
    { command: "deslop-docs", status: "skipped" },
  ]);
  assert.equal(fixture.calls.filter(({ type }) => type === "create").length, 2);
});

it("keeps the Build barrier after interrupt acknowledgement until the repair and its delegate settle", async (t) => {
  const fixture = await setupPlugin({ parentAgent: "auto" });
  t.after(fixture.dispose);
  const { child } = await initialBuild(fixture);
  completeBuild(fixture, child.id);
  await pending(fixture);
  const tests = await cleanupChild(fixture, 2, "/deslop-tests");
  fixture.complete(tests, cleanupFailure);
  const repair = await cleanupChild(fixture, 3, "Repair /deslop-tests");
  // An interruption skips the owner's pre-idle hook. The child inventory still
  // has to find a delegate whose completion can wake the repair again.
  const delegate = await fixture.session.create({
    parentID: repair,
    agent: "explore",
  });

  const review = call(fixture, "Apply the requested review edit.", {
    child: child.id,
  });
  fixture.interruptParent();
  await setImmediate();
  assert.deepEqual(fixture.interruptions, [repair]);
  assert.equal((await fixture.snapshot())?.passes[0]?.status, "running");
  await assert.rejects(
    async () => fixture.toolHooks["execute.before"]?.(review),
    /cleanup.*settle/i,
  );

  fixture.complete(repair, { outcome: "interrupted" });
  await setImmediate();
  assert.ok(fixture.waits.includes(delegate.id));
  assert.equal((await fixture.snapshot())?.passes[0]?.status, "running");
  await assert.rejects(
    async () => fixture.toolHooks["execute.before"]?.(review),
    /cleanup.*settle/i,
  );

  fixture.holdWait(repair);
  fixture.complete(delegate.id);
  await setImmediate();
  assert.equal((await fixture.snapshot())?.passes[0]?.status, "running");
  await assert.rejects(
    async () => fixture.toolHooks["execute.before"]?.(review),
    /cleanup.*settle/i,
  );
  const stopped = fixture.whenProgress(
    (snapshot) => snapshot?.passes[0]?.status === "cancelled",
  );
  fixture.complete(repair, {
    outcome: "succeeded",
    text: "Deslop result: completed",
  });
  assert.deepEqual((await stopped)?.passes, [
    { command: "deslop-tests", status: "cancelled", reason: "interrupted" },
    { command: "deslop-complexity", status: "skipped" },
    { command: "deslop-docs", status: "skipped" },
  ]);
  assert.deepEqual(fixture.interruptions, [repair]);
  await pending(fixture);
  assert.deepEqual(await fixture.contextSystem(sessionID, "auto"), []);
  assert.deepEqual(
    await fixture.contextSystem(child.id as typeof sessionID),
    [],
  );
  assert.equal(fixture.synthetic.length, 0);
  assert.equal(fixture.calls.filter(({ type }) => type === "create").length, 4);
  await fixture.toolHooks["execute.before"]?.(review);
  const { admitted } = await admit(fixture, review, {
    text: review.input.prompt,
  });
  assert.equal(admitted.sessionID, child.id);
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
    t.mock.timers.enable({ apis: ["setTimeout"] });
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
    t.mock.timers.tick(2_000);
    const notice = await fixture.whenSynthetic();
    assert.equal(fixture.storage.size, 0);
    assert.equal(await fixture.snapshot(), null);
    assert.equal(fixture.synthetic.length, 1);
    assert.match(notice.text, scenario.status);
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

it("claims each fresh Build in an ordered sequence and never replays an old admission", async (t) => {
  const fixture = await setupPlugin({
    parentAgent: "auto",
    parentModel: astra,
    storage: new Map([[`auto/cleanup-attempt/v1/${sessionID}`, true]]),
  });
  t.after(fixture.dispose);
  const namedPlan = "implement plans/Release notes.md";
  const { child } = await initialBuild(fixture, {
    prompt: namedPlan,
    text: namedPlan,
    userText: "Implement plans/Release notes.md, then the feature plan.",
  });
  completeBuild(fixture, child.id);
  await pending(fixture);
  const tests = await fixture.whenAdmitted(2);
  fixture.complete(tests.sessionID, { outcome: "failed" });
  assert.match(
    (await fixture.whenSynthetic()).text,
    /failed in \/deslop-tests/,
  );
  assert.equal(
    fixture.calls.filter((entry) => entry.type === "create").length,
    2,
  );

  const next = call(fixture);
  await fixture.toolHooks["execute.before"]?.(next);
  const { child: subsequent, admitted } = await admit(fixture, next, {
    async beforeLink(id) {
      fixture.nativeReport(child.id, completed);
      fixture.nativeReport(id, completed);
      // Parent idle and a terminal-looking notice can both arrive before afterTool.
      await pending(fixture);
      const review = call(fixture, "Review the implementation.", { child: id });
      await assert.rejects(
        async () => fixture.toolHooks["execute.before"]?.(review),
        /prior implementation Build.*not settled/,
      );
      assert.equal(fixture.prompts.length, 4);
    },
  });
  await pending(fixture);
  assert.equal(fixture.prompts.length, 4);
  assert.equal(fixture.synthetic.length, 1);
  // The committed child result is independently delayed.
  fixture.complete(subsequent.id, { outcome: "succeeded", text: completed });
  await Promise.all([
    fixture.onIdle({
      sessionID: subsequent.id as typeof sessionID,
      background: [],
    }),
    pending(fixture),
    pending(fixture),
  ]);
  for (const [index, title] of [
    "/deslop-tests",
    "/deslop-complexity",
    "/deslop-docs",
  ].entries()) {
    fixture.complete(await cleanupChild(fixture, 4 + index, title));
  }
  const notice = await fixture.whenSynthetic(1);
  assert.match(notice.text, /^Auto cleanup status: complete\./);
  assert.ok(notice.text.includes(subsequent.id));
  assert.ok(
    fixture.storage.has(
      `auto/cleanup-attempt/v2/${sessionID}/${subsequent.id}/${admitted.id}`,
    ),
  );
  assert.equal(fixture.storage.size, 3);

  fixture.nativeReport(subsequent.id, completed);
  await pending(fixture);
  assert.equal(fixture.synthetic.length, 2);
  assert.equal(fixture.prompts.length, 7);
  await fixture.reload();
  await pending(fixture);
  assert.equal(await fixture.snapshot(), null);
  assert.equal(fixture.synthetic.length, 2);
  assert.equal(fixture.prompts.length, 7);

  await fixture.command("deslop").execute(invoke("uncommitted"));
  assert.equal((await fixture.snapshot())?.passes[0]?.status, "running");
});

it("defers Build handoffs from cleanup reservation through settlement even when its notice is lost", async (t) => {
  const firstPass = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const attempted = Promise.withResolvers<string>();
  let noticeAttempts = 0;
  const fixture = await setupPlugin({
    parentAgent: "auto",
    async beforePromptAdmission({ text }) {
      if (!text.endsWith("Tests cleanup mode: uncommitted")) return;
      firstPass.resolve();
      await release.promise;
    },
    async deliverSynthetic({ text }) {
      noticeAttempts++;
      attempted.resolve(text);
      throw new Error("Synthetic wake was lost");
    },
  });
  t.after(fixture.dispose);
  t.after(() => release.resolve());
  const { child } = await initialBuild(fixture, {
    userText: "Implement the reviewed plan and commit the verified slice.",
  });
  completeBuild(fixture, child.id);
  await pending(fixture);
  await firstPass.promise;

  const next = call(fixture, "implement next.md");
  await assert.rejects(
    async () => fixture.toolHooks["execute.before"]?.(next),
    /cleanup.*settle/i,
  );
  assert.equal(fixture.prompts.length, 2);
  release.resolve();

  const tests = await cleanupChild(fixture, 2, "/deslop-tests");
  await fixture.session.prompt({
    sessionID,
    text: "After cleanup, review the final diff before delivering.",
  });
  const review = call(fixture, "Review the final diff without editing.", {
    child: child.id,
  });
  const delivery = call(
    fixture,
    "Recheck the final diff and commit the verified slice.",
    { child: child.id },
  );
  for (const request of [review, delivery, next]) {
    await assert.rejects(
      async () => fixture.toolHooks["execute.before"]?.(request),
      /cleanup.*settle/i,
    );
  }
  const ask = call(fixture, "Read the existing requirements.", {
    target: "ask",
  });
  await fixture.toolHooks["execute.before"]?.(ask);
  assert.equal((await fixture.snapshot())?.passes[0]?.status, "running");
  fixture.complete(tests);
  for (const [index, title] of [
    "/deslop-complexity",
    "/deslop-docs",
  ].entries()) {
    const pass = await cleanupChild(fixture, 4 + index, title);
    await assert.rejects(
      async () => fixture.toolHooks["execute.before"]?.(delivery),
      /cleanup.*settle/i,
    );
    fixture.complete(pass);
  }
  const notice = await attempted.promise;
  assert.match(notice, /^Auto cleanup status: complete\./);
  assert.ok(notice.includes(child.id));
  assert.deepEqual(fixture.interruptions, []);
  assert.deepEqual(await fixture.contextSystem(sessionID, "auto"), []);
  await fixture.toolHooks["execute.before"]?.(delivery);
  const followup = await admit(fixture, delivery, {
    text: delivery.input.prompt,
  });
  assert.equal(followup.admitted.sessionID, child.id);
  assert.deepEqual(
    await fixture.contextSystem(child.id as typeof sessionID),
    [],
  );
  await pending(fixture);
  assert.equal(noticeAttempts, 1);
  assert.deepEqual(fixture.synthetic, []);
  assert.equal(fixture.prompts.length, 7);
  const retry = call(fixture, next.input.prompt);
  await fixture.toolHooks["execute.before"]?.(retry);
  const { child: subsequent } = await admit(fixture, retry);
  assert.notEqual(subsequent.id, child.id);
});

it("keeps the writer barrier for detached work and releases it after unconfirmed cleanup", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const notice = Promise.withResolvers<string>();
  const fixture = await setupPlugin({
    parentAgent: "auto",
    async deliverSynthetic({ text }) {
      notice.resolve(text);
      throw new Error("Synthetic wake was lost");
    },
  });
  t.after(fixture.dispose);
  const { child } = await initialBuild(fixture);
  completeBuild(fixture, child.id);
  await pending(fixture);
  const pass = await cleanupChild(fixture, 2, "/deslop-tests");
  const shellID = "sh_fixture_writer";
  await fixture.onIdle({
    sessionID: pass as typeof sessionID,
    background: [
      {
        kind: "shell",
        sessionID: pass as typeof sessionID,
        shellID,
        command: "fixture check",
      },
    ],
  });
  fixture.complete(pass, {
    outcome: "succeeded",
    text: "No pass result marker.",
  });
  await setImmediate();
  t.mock.timers.tick(2_000);
  const review = call(fixture, "Review the final diff.", { child: child.id });
  await assert.rejects(
    async () => fixture.toolHooks["execute.before"]?.(review),
    /writer settlement could not be confirmed/,
  );
  assert.equal((await fixture.snapshot())?.passes[0]?.status, "running");
  assert.deepEqual(fixture.interruptions, []);

  fixture.holdWait(pass);
  fixture.finishShell(pass, shellID);
  await fixture.onIdle({ sessionID: pass as typeof sessionID, background: [] });
  await setImmediate();
  assert.equal((await fixture.snapshot())?.passes[0]?.status, "running");
  fixture.complete(pass, {
    outcome: "succeeded",
    text: "No pass result marker.",
  });
  await setImmediate();
  t.mock.timers.tick(2_000);
  assert.match(await notice.promise, /result unconfirmed/);
  assert.deepEqual(
    (await fixture.snapshot())?.passes.map(({ status }) => status),
    ["failed", "skipped", "skipped"],
  );
  await fixture.toolHooks["execute.before"]?.(review);
  const { admitted } = await admit(fixture, review, {
    text: review.input.prompt,
  });
  assert.equal(admitted.sessionID, child.id);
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
      (await fixture.whenSynthetic()).text,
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
    (await fixture.whenSynthetic()).text,
    /delegation was not approved/,
  );
  assert.equal(await fixture.snapshot(), null);
  assert.deepEqual([...fixture.storage.values()], [true]);
});
