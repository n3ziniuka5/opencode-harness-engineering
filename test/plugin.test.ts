import assert from "node:assert/strict";
import { homedir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { Model, type Agent } from "@opencode/plugin";
import plugin, {
  DRAFT_AGENT_CONFIG,
  DRAFT_AGENT_DESCRIPTION,
  PLAN_AGENT_CONFIG,
  PLAN_AGENT_DESCRIPTION,
  PLAN_AGENT_NAME,
  PLUGIN_ID,
} from "../src/index.js";
import * as pluginExports from "../src/index.js";
import { defaultAgent, setupPlugin } from "./plugin-fixture.js";

// For the patterns we ship, OpenCode's last matching rule wins and both
// wildcards can match '/'. Check outcomes rather than rule-array snapshots.
function permission(agent: Agent.Info, action: string, resource = "*") {
  function match(value: string, pattern: string) {
    const regex = pattern
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replaceAll("*", ".*")
      .replaceAll("?", ".");
    return new RegExp(`^${regex}$`, "s").test(value.replaceAll("\\", "/"));
  }
  return agent.permissions.findLast(
    (rule) => match(action, rule.action) && match(resource, rule.resource),
  )?.effect;
}

describe("harness agents plugin", () => {
  it("exports the v2 definition and retains the deprecated plan aliases", () => {
    assert.equal(plugin.id, "n3ziniuka5.opencode-harness-engineering");
    assert.equal(PLUGIN_ID, plugin.id);
    assert.equal("server" in pluginExports, false);
    assert.equal(pluginExports.AUTO_AGENT_NAME, "auto");
    assert.equal(
      pluginExports.AUTO_AGENT_CONFIG.description,
      pluginExports.AUTO_AGENT_DESCRIPTION,
    );
    assert.equal(
      pluginExports.AUTO_AGENT_CONFIG.system,
      pluginExports.AUTO_AGENT_PROMPT,
    );
    assert.equal(PLAN_AGENT_NAME, "draft");
    assert.equal(PLAN_AGENT_CONFIG, DRAFT_AGENT_CONFIG);
    assert.equal(PLAN_AGENT_DESCRIPTION, DRAFT_AGENT_DESCRIPTION);
  });

  it("nominates Auto, puts Draft next, and preserves native agent definitions", async () => {
    const { agents: apply } = await setupPlugin();
    const build = defaultAgent("build");
    build.system = "custom build system";
    build.description = "custom build";
    build.model = Model.Ref.parse("fixture/build-model");
    build.permissions.push({ action: "edit", resource: "*", effect: "deny" });
    const originalBuild = structuredClone(build);
    const unrelated = defaultAgent("unrelated");
    const originalUnrelated = structuredClone(unrelated);

    const { agents, nominated } = apply(build, defaultAgent("plan"), unrelated);
    assert.equal(nominated, "auto");
    assert.deepEqual([...agents.keys()].slice(0, 4), [
      "auto",
      "draft",
      "build",
      "unrelated",
    ]);
    assert.equal(agents.has("plan"), false);
    const transformedBuild = agents.get("build");
    assert.ok(transformedBuild);
    const { instructions, ...buildSettings } = transformedBuild;
    assert.ok(typeof instructions === "string" && instructions.trim());
    assert.deepEqual(buildSettings, {
      ...originalBuild,
      color: "#3B82F6",
      mode: "all",
      model: Model.Ref.parse("openai/gpt-6.2-sol#high"),
    });
    assert.deepEqual(agents.get("unrelated"), originalUnrelated);
  });

  it("appends build discovery after existing active instructions", async () => {
    const { agents: apply } = await setupPlugin();
    const active = "Existing build instructions";
    const unselected = "Follow these instructions after switching away.\n";
    const appendedDiscovery = /^Existing build instructions\n\n\s*\S/;

    const textBuild = defaultAgent("build");
    textBuild.instructions = active;
    const textInstructions = apply(textBuild).agents.get("build")?.instructions;
    assert.ok(typeof textInstructions === "string");
    assert.match(textInstructions, appendedDiscovery);

    const pairedBuild = defaultAgent("build");
    pairedBuild.instructions = { selected: active, unselected };
    const pairedInstructions =
      apply(pairedBuild).agents.get("build")?.instructions;
    assert.ok(pairedInstructions && typeof pairedInstructions === "object");
    assert.match(pairedInstructions.selected, appendedDiscovery);
    assert.equal(pairedInstructions.unselected, unselected);
  });

  it("starts explore from clean defaults and replays without sharing mutable state", async () => {
    const { agents: apply } = await setupPlugin();
    const oldExplore = defaultAgent("explore");
    oldExplore.instructions = "old instructions";
    oldExplore.hidden = true;
    oldExplore.request.headers["x-stale"] = "stale";
    oldExplore.permissions.push({
      action: "execute",
      resource: "*",
      effect: "allow",
    });

    const first = apply(oldExplore).agents.get("explore");
    assert.ok(first);
    assert.equal(first.instructions, undefined);
    assert.equal(first.hidden, false);
    assert.deepEqual(first.request.headers, {});
    assert.equal(permission(first, "execute"), "deny");
    assert.ok(first.model && first.permissions[0]);
    const originalModelID = first.model.id;
    first.model.id = Model.ID.make("modified");
    first.permissions[0].effect = "allow";
    first.permissions.push({ action: "edit", resource: "*", effect: "allow" });
    first.request.headers["x-test"] = "modified";

    const fresh = apply().agents.get("explore");
    assert.ok(fresh);
    assert.equal(fresh.model?.id, originalModelID);
    assert.equal(permission(fresh, "execute"), "deny");
    assert.equal(permission(fresh, "edit", "README.md"), "deny");
    assert.deepEqual(fresh.request.headers, {});
  });

  for (const { id, mode, model } of [
    {
      id: "ask",
      mode: "all",
      model: "gpt-6.2-sol",
    },
    {
      id: "brainstorm",
      mode: "all",
      model: "gpt-6.2-sol",
    },
    {
      id: "draft",
      mode: "all",
      model: "gpt-6.2-sol",
    },
    {
      id: "explore",
      mode: "subagent",
      model: "gpt-6-luna-fast",
    },
  ]) {
    it(`registers ${id} with its preferred model, system, and tool boundaries`, async () => {
      const fixture = await setupPlugin();
      const { agents } = fixture.agents();
      const agent = agents.get(id);
      assert.ok(agent?.system);
      assert.equal(agent.mode, mode);
      assert.deepEqual(agent.model, {
        providerID: "openai",
        id: model,
        variant: "high",
      });
      assert.deepEqual(agent.request.settings, {});
      assert.ok(agent.description);
      assert.match(agent.system, new RegExp(`Role: You are the ${id}`));

      for (const action of ["glob", "grep", "read", "webfetch", "websearch"]) {
        assert.equal(permission(agent, action), "allow", action);
      }
      assert.equal(permission(agent, "shell", "git status"), "allow");
      assert.equal(permission(agent, "context7_query-docs"), "allow");
      assert.equal(permission(agent, "skill", "repository-guide"), "allow");
      const defaultEffect = id === "explore" ? "deny" : "ask";
      assert.equal(permission(agent, "edit", "src/index.ts"), defaultEffect);
      assert.equal(permission(agent, "subagent", "general"), defaultEffect);
      assert.equal(permission(agent, "todowrite"), defaultEffect);
      if (id === "explore") {
        assert.match(agent.system, /Shell commands must be read-only/);
        assert.equal(permission(agent, "subagent", "explore"), "deny");
      } else {
        assert.match(agent.color ?? "", /^#[\da-f]{6}$/i);
        assert.equal(permission(agent, "subagent", "explore"), "allow");
        assert.equal(permission(agent, "question"), "allow");
      }
    });
  }

  it("registers Auto with the routing model and a limited tool set", async () => {
    const fixture = await setupPlugin();
    const auto = fixture.agents().agents.get("auto");
    assert.ok(auto?.system);
    assert.equal(auto.name, "Auto");
    assert.equal(auto.mode, "primary");
    assert.equal(auto.color, "#14B8A6");
    assert.deepEqual(auto.model, Model.Ref.parse("openai/gpt-6.2-astra#high"));
    for (const target of ["ask", "brainstorm", "draft", "build"])
      assert.equal(permission(auto, "subagent", target), "allow");
    for (const target of ["explore", "general", "plan"])
      assert.equal(permission(auto, "subagent", target), "deny");
    assert.equal(permission(auto, "read", "plans/ship.md"), "allow");
    assert.equal(permission(auto, "skill", "repository-guide"), "allow");
    assert.equal(permission(auto, "question"), "allow");
    assert.equal(permission(auto, "shell", "git status"), "deny");
  });

  it("allows external package caches without approving their parents or similar paths", async () => {
    const { agents: apply } = await setupPlugin();
    const { agents } = apply();
    for (const id of ["ask", "brainstorm", "draft", "explore"]) {
      const agent = agents.get(id);
      assert.ok(agent);
      for (const path of [
        ".npm/_cacache/*",
        ".cargo/registry/src/mock/example/*",
        "go/pkg/mod/example.com/module/*",
        ".m2/repository/org/example/*",
        ".gradle/caches/modules-2/files-2.1/org.jetbrains.kotlin/*",
        ".konan/dependencies/llvm/*",
        ".ivy2/cache/org.scala-lang/*",
        ".ivy2/local/*",
        ".cache/coursier/v1/https/repo.maven.apache.org/*",
        "Library/Caches/Coursier/v1/https/repo.maven.apache.org/*",
        "AppData/Local/Coursier/Cache/v1/https/repo.maven.apache.org/*",
        ".sbt/boot/scala-2.12.20/*",
      ]) {
        assert.equal(
          permission(agent, "external_directory", join(homedir(), path)),
          "allow",
          path,
        );
      }
      for (const path of [
        "*",
        ".npm/*",
        ".cargo/*",
        ".cargo/registry-backup/*",
        ".ivy2/*",
        ".sbt/1.0/*",
        "work/other-project/node_modules/*",
      ]) {
        assert.equal(
          permission(agent, "external_directory", join(homedir(), path)),
          "ask",
          path,
        );
      }
    }
  });

  it("pre-approves dated plan edits directly inside the active directory only for draft", async () => {
    const { agents: apply } = await setupPlugin();
    const { agents } = apply();
    const plan = "docs/exec-plans/active/2026-11-29-port.md";
    for (const id of ["auto", "ask", "brainstorm", "explore"]) {
      const agent = agents.get(id);
      assert.ok(agent);
      assert.equal(
        permission(agent, "edit", plan),
        id === "explore" || id === "auto" ? "deny" : "ask",
      );
    }
    const draft = agents.get("draft");
    assert.ok(draft);
    assert.equal(permission(draft, "edit", plan), "allow");
    for (const path of [
      "docs/exec-plans/active/2026-11-29-subdir/nested.md",
      "docs/exec-plans/active/subdir/2026-11-29-port.md",
      "docs/exec-plans/active/2026-11-29-subdir\\nested.md",
      "docs/exec-plans/active/undated.md",
      "docs/exec-plans/completed/2026-11-29-port.md",
      "docs/index.md",
    ]) {
      assert.equal(permission(draft, "edit", path), "ask", path);
    }
  });
});
