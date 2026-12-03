import assert from "node:assert/strict";
import { it } from "node:test";
import { Agent, Model } from "@opencode/plugin";
import {
  invoke,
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

async function finishCleanup(fixture: Fixture) {
  for (const [index, command] of ["tests", "complexity", "docs"].entries()) {
    const prompt = await fixture.whenAdmitted(index + 2);
    const create = fixture.calls.findLast((entry) => entry.type === "create");
    assert.ok(create);
    assert.equal(create.input.title, `/deslop-${command}`);
    assert.deepEqual(create.input.model, sessionModel);
    assert.equal(create.input.parentID, sessionID);
    assert.match(prompt.text, /cleanup mode: uncommitted$/);
    assert.equal(fixture.synthetic.length, 0);
    fixture.complete(prompt.sessionID);
  }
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
  assert.equal((await fixture.contextSystem(sessionID)).length, 0);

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
  completeBuild(fixture, child.id);
  await Promise.all([pending(fixture), pending(fixture)]);

  await finishCleanup(fixture);
  assert.match(
    (await fixture.whenSynthetic).text,
    /^Auto cleanup status: complete\./,
  );
  assert.deepEqual(fixture.parent.model, astra);
  assert.deepEqual(fixture.permissions, [
    {
      sessionID,
      agent: "auto",
      action: "subagent",
      resources: ["build"],
      save: [],
    },
  ]);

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
  assert.equal(
    fixture.calls.filter((entry) => entry.type === "create").length,
    5,
  );
});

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
  assert.deepEqual([...fixture.storage.values()], [true]);
  await finishCleanup(fixture);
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
    4,
  );
  assert.equal(fixture.permissions.length, 1);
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
  "superseded",
  "interrupted",
  "switched",
  "reloaded",
] as const) {
  it(`does not start cleanup after the Auto turn is ${stop}`, async (t) => {
    const fixture = await setupPlugin({ parentAgent: "auto" });
    t.after(fixture.dispose);
    const { child, admitted } = await initialBuild(fixture);
    if (stop === "superseded")
      await fixture.session.prompt({ sessionID, text: "Pause the workflow." });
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
  const manual = fixture.calls.findLast((entry) => entry.type === "create");
  assert.deepEqual(manual?.input.model, astra);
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
