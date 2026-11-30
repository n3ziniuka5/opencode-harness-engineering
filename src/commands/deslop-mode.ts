import { execFile } from "node:child_process";
import { isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { Agent, type Plugin } from "@opencode/plugin";
import type { CleanupMode, ScopeReason } from "../deslop-progress-rpc.js";
import type { CommandSession } from "./session.js";

type Parent = Pick<
  Awaited<ReturnType<CommandSession["get"]>>,
  "id" | "location" | "subpath"
>;
type ModeContext = {
  location: { project: { directory: string } };
  permission: Pick<Plugin.Context["permission"], "assert">;
};

const git = promisify(execFile);
const gitOptions = [
  "--no-optional-locks",
  "--no-pager",
  "-c",
  "core.fsmonitor=false",
];
const headPrefix = "refs/heads/";
const conventionalNames = ["main", "master"];

export class CleanupScopeError extends Error {
  constructor(
    readonly reason: ScopeReason,
    message: string,
    cause?: unknown,
  ) {
    super(`${message} Rerun with an explicit mode if appropriate.`, { cause });
  }
}

function inside(directory: string, root: string): boolean {
  const path = relative(root, directory);
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

export function createAutomaticCleanupMode({
  location,
  permission,
}: ModeContext) {
  return async function resolveAutomaticCleanupMode(
    parent: Parent,
    signal: AbortSignal,
  ): Promise<CleanupMode> {
    const projectRoot = location.project.directory;
    const sessionDirectory = parent.location.directory;
    // On v2.4.2 a nested location already includes the project-relative subpath.
    const directory =
      parent.subpath &&
      resolve(projectRoot, parent.subpath) !== sessionDirectory
        ? resolve(sessionDirectory, parent.subpath)
        : sessionDirectory;
    const env = {
      ...Object.fromEntries(
        Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)),
      ),
      GIT_NO_LAZY_FETCH: "1",
      GIT_ALLOW_PROTOCOL: "",
      GIT_TERMINAL_PROMPT: "0",
    };

    async function run(cwd: string, args: string[], allowAbsent = false) {
      const argv = [...gitOptions, ...args];
      const command = ["git", ...argv.map(shellLiteral)].join(" ");
      const request = {
        sessionID: parent.id,
        agent: Agent.ID.make("explore"),
        metadata: { description: "Select deslop Git scope", command, cwd },
      };
      try {
        signal.throwIfAborted();
        if (
          !inside(cwd, directory) &&
          (projectRoot === parse(projectRoot).root || !inside(cwd, projectRoot))
        ) {
          await permission.assert({
            ...request,
            action: "external_directory",
            resources: [join(cwd, "*").replaceAll("\\", "/")],
          });
        }
        signal.throwIfAborted();
        await permission.assert({
          ...request,
          action: "shell",
          resources: [command],
        });
      } catch (error) {
        throw new CleanupScopeError(
          "permission_required",
          "Git scope selection requires permission for the read-only Git queries.",
          error,
        );
      }

      signal.throwIfAborted();
      try {
        const { stdout } = await git("git", argv, {
          cwd,
          env,
          signal,
          timeout: 5_000,
          maxBuffer: 8 * 1024 * 1024,
          killSignal: "SIGKILL",
          windowsHide: true,
        });
        return stdout;
      } catch (error) {
        if (
          allowAbsent &&
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === 1
        ) {
          return "";
        }
        throw new CleanupScopeError(
          "git_unavailable",
          "Could not read the Git worktree. Check that the session is in an accessible Git worktree.",
          error,
        );
      }
    }

    const root = (
      await run(directory, ["rev-parse", "--show-toplevel"])
    ).replace(/\n$/, "");
    if (!isAbsolute(root)) {
      throw new CleanupScopeError(
        "git_unavailable",
        "Git did not identify a worktree root.",
      );
    }
    const status = await run(root, [
      "status",
      "--porcelain=v1",
      "-z",
      "--untracked-files=all",
      "--ignore-submodules=none",
    ]);
    if (status.length > 0) return "uncommitted";

    const current = (
      await run(root, ["symbolic-ref", "--quiet", "HEAD"], true)
    ).replace(/\r?\n$/, "");
    if (!current.startsWith(headPrefix)) {
      throw new CleanupScopeError(
        "detached_head",
        "The clean worktree has no named branch.",
      );
    }
    const remoteNames = (await run(root, ["remote"]))
      .split(/\r?\n/)
      .filter(Boolean);
    const remote = remoteNames.includes("origin")
      ? "origin"
      : remoteNames.length === 1
        ? remoteNames[0]
        : undefined;

    async function existingRefs(refs: string[]) {
      const output = await run(root, [
        "for-each-ref",
        "--format=%(refname)",
        ...refs,
      ]);
      const names = output.split(/\r?\n/);
      return refs.filter((ref) => names.includes(ref));
    }

    async function conventionalDefault(prefix: string) {
      const candidates = await existingRefs(
        conventionalNames.map((name) => prefix + name),
      );
      if (candidates.length > 1) throw unknownDefault();
      return candidates[0]?.slice(prefix.length);
    }

    let defaultBranch: string | undefined;
    if (remote) {
      const prefix = `refs/remotes/${remote}/`;
      const target = (
        await run(root, ["symbolic-ref", "--quiet", `${prefix}HEAD`], true)
      ).replace(/\r?\n$/, "");
      if (
        target.startsWith(prefix) &&
        (await existingRefs([target])).length === 1
      ) {
        defaultBranch = target.slice(prefix.length);
      } else {
        defaultBranch = await conventionalDefault(prefix);
      }
    }
    defaultBranch ||= await conventionalDefault(headPrefix);
    if (!defaultBranch) throw unknownDefault();
    return current === headPrefix + defaultBranch ? "full" : "branch";
  };
}

function unknownDefault() {
  return new CleanupScopeError(
    "unknown_default",
    "Could not identify an unambiguous default Git branch.",
  );
}

// Permission resources are literal shell command text; execFile never sees this spelling.
function shellLiteral(arg: string): string {
  return /^[\w./:=+-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`;
}
