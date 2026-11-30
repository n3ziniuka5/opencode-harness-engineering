import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, parse } from "node:path";
import { test } from "node:test";
import type { Plugin } from "@opencode/plugin";
import { createAutomaticCleanupMode } from "../src/commands/deslop-mode.js";
import { gitFixture } from "./git-fixture.js";
import { sessionID } from "./plugin-fixture.js";

type AssertInput = Parameters<Plugin.Context["permission"]["assert"]>[0];
type Parent = Parameters<ReturnType<typeof createAutomaticCleanupMode>>[0];

function selector(root: string, directory = root, subpath?: string) {
  const permissions: AssertInput[] = [];
  const parent: Parent = {
    id: sessionID,
    location: { directory: directory as Parent["location"]["directory"] },
    ...(subpath ? { subpath: subpath as NonNullable<Parent["subpath"]> } : {}),
  };
  const context = {
    location: { project: { directory: root } },
    permission: {
      async assert(input: AssertInput) {
        permissions.push(input);
      },
    },
  };
  const resolve = createAutomaticCleanupMode(context);
  return {
    permissions,
    select: (signal = new AbortController().signal) => resolve(parent, signal),
  };
}

test("status covers the whole worktree and distinguishes ignored, staged, and unstaged changes", async (t) => {
  const { root, git, write } = gitFixture(t);
  git("switch", "-c", "feature");
  const { select, permissions } = selector(root, root, "nested");
  write("ignored.txt", "Ignore this\n");
  assert.equal(await select(), "branch");
  assert.equal(permissions[0]?.metadata?.cwd, join(root, "nested"));

  write("untracked.txt", "Untracked outside the session subpath\n");
  assert.equal(await select(), "uncommitted");
  git("add", "untracked.txt");
  const index = readFileSync(join(root, ".git", "index"));
  const refs = git("for-each-ref");
  assert.equal(await select(), "uncommitted");
  assert.deepEqual(readFileSync(join(root, ".git", "index")), index);
  assert.equal(git("for-each-ref"), refs);

  git("commit", "-m", "Track the new file");
  write("tracked.txt", "Edited outside the session subpath\n");
  const nested = selector(root, join(root, "nested"), "nested");
  assert.equal(await nested.select(), "uncommitted");
  assert.equal(nested.permissions[0]?.metadata?.cwd, join(root, "nested"));
});

test("the confirmed default is full whether equal to, ahead of, or behind the known tip", async (t) => {
  const { root, git } = gitFixture(t);
  const defaultBranch = "trunk/default\u00a0";
  const knownTip = `refs/remotes/origin/${defaultBranch}`;
  git("branch", "-m", defaultBranch);
  git("branch", "main");
  git("branch", "master");
  git("remote", "add", "origin", "https://example.invalid/repository");
  git("update-ref", knownTip, "HEAD");
  git("symbolic-ref", "refs/remotes/origin/HEAD", knownTip);
  const { select } = selector(root);
  assert.equal(await select(), "full");
  git("commit", "--allow-empty", "-m", "Ahead of the known tip");
  assert.equal(await select(), "full");
  git("update-ref", knownTip, "HEAD");
  git("switch", "main");
  git("branch", "-f", defaultBranch, "HEAD");
  git("switch", defaultBranch);
  assert.equal(await select(), "full");
});

test("the sole remote namespace can disambiguate a conventional default", async (t) => {
  const { root, git } = gitFixture(t);
  git("branch", "master");
  git("remote", "add", "upstream", "https://example.invalid/repository");
  git("update-ref", "refs/remotes/upstream/master", "HEAD");
  const { select } = selector(root);
  assert.equal(await select(), "branch");
  git("switch", "master");
  assert.equal(await select(), "full");
});

test("clean detachment and ambiguous defaults block; dirty status needs neither branch nor default", async (t) => {
  const { root, git, write } = gitFixture(t);
  const { select, permissions } = selector(root);
  git("branch", "master");
  await assert.rejects(select(), {
    reason: "unknown_default",
    message: /explicit mode/,
  });
  git("switch", "--detach");
  await assert.rejects(select(), {
    reason: "detached_head",
    message: /explicit mode/,
  });
  const start = permissions.length;
  write("tracked.txt", "Dirty and detached\n");
  assert.equal(await select(), "uncommitted");
  assert.deepEqual(
    permissions
      .slice(start)
      .map(({ resources }) => resources[0]?.split(" ")[5]),
    ["rev-parse", "status"],
  );
});

test("permission for an external Git root is checked before running status", async (t) => {
  const { root } = gitFixture(t);
  const { select, permissions } = selector(
    parse(root).root,
    join(root, "nested"),
  );
  assert.equal(await select(), "full");
  assert.deepEqual(
    permissions
      .slice(0, 3)
      .map(({ action, resources, agent, sessionID: id, save }) => [
        action,
        resources[0],
        agent,
        id,
        save,
      ]),
    [
      [
        "shell",
        "git --no-optional-locks --no-pager -c core.fsmonitor=false rev-parse --show-toplevel",
        "explore",
        sessionID,
        undefined,
      ],
      [
        "external_directory",
        join(root, "*").replaceAll("\\", "/"),
        "explore",
        sessionID,
        undefined,
      ],
      [
        "shell",
        "git --no-optional-locks --no-pager -c core.fsmonitor=false status --porcelain=v1 -z --untracked-files=all --ignore-submodules=none",
        "explore",
        sessionID,
        undefined,
      ],
    ],
  );
});

test("inherited Git overrides cannot redirect the query or inject fsmonitor config", async (t) => {
  const { root, git } = gitFixture(t);
  const previous = process.env;
  process.env = {
    ...previous,
    GIT_DIR: join(dirname(root), "nonexistent"),
    GIT_INDEX_FILE: join(root, "bogus-index"),
    GIT_WORK_TREE: dirname(root),
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "core.bare",
    GIT_CONFIG_VALUE_0: "true",
  };
  try {
    git("config", "core.fsmonitor", join(root, "monitor-that-must-not-run"));
    const { select } = selector(root);
    assert.equal(await select(), "full");
  } finally {
    process.env = previous;
  }
});
