import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";

export function gitFixture(test: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "deslop-test-")));
  test.after(() => rmSync(root, { force: true, recursive: true }));
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)),
    ),
    GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z",
    GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z",
    GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
  };
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trimEnd();
  const write = (file: string, text: string) =>
    writeFileSync(join(root, file), text);
  git("init", "--initial-branch=main");
  git("config", "user.name", "Deslop Fixture");
  git("config", "user.email", "deslop@example.test");
  mkdirSync(join(root, "nested"));
  write(".gitignore", "/ignored.txt\n");
  write("nested/README.md", "Nested\n");
  write("tracked.txt", "Initial\n");
  git("add", ".");
  git("commit", "-m", "Initial");
  return { root, git, write };
}
