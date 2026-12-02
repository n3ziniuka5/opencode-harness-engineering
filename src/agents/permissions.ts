import { homedir } from "node:os";
import { isAbsolute, join, parse } from "node:path";
import type { Agent } from "@opencode/plugin";

export type BundledAgentConfig = Required<
  Pick<Agent.Info, "description" | "mode" | "model" | "system" | "permissions">
> &
  Pick<Agent.Info, "color"> &
  Partial<Pick<Agent.Info, "name">>;

const packageDirectories = [
  // JavaScript and TypeScript: npm, pnpm, Yarn, Bun.
  ".npm/_cacache",
  ".local/share/pnpm/store",
  "Library/pnpm/store",
  "AppData/Local/pnpm/store",
  ".cache/yarn",
  ".yarn/berry/cache",
  "Library/Caches/Yarn",
  "AppData/Local/Yarn/Cache",
  ".bun/install/cache",
  // Python: pip and uv.
  ".cache/pip",
  ".cache/uv",
  "Library/Caches/pip",
  "Library/Caches/uv",
  "AppData/Local/pip/Cache",
  "AppData/Local/uv/cache",
  // Java, Kotlin, and Scala: Maven, Gradle, Kotlin/Native, Ivy, Coursier, sbt.
  ".m2/repository",
  ".gradle/caches/modules-2/files-2.1",
  ".konan/cache",
  ".konan/dependencies",
  ".ivy2/cache",
  ".ivy2/local",
  ".cache/coursier/v1",
  "Library/Caches/Coursier/v1",
  "AppData/Local/Coursier/Cache/v1",
  ".sbt/boot",
  // Go, Rust, .NET, Ruby, and PHP.
  "go/pkg/mod",
  ".cargo/registry",
  ".cargo/git/checkouts",
  ".nuget/packages",
  ".gem/ruby/*/gems",
  ".local/share/gem/ruby/*/gems",
  ".cache/composer",
  ".composer/cache",
];

export function retrievalPermissions(): Agent.Info["permissions"] {
  const home = homedir();
  // Plugin rules are matched as absolute paths; the host expands ~ only in config.
  // Don't treat wildcard characters in a literal home path as permission globs.
  const directories =
    isAbsolute(home) && home !== parse(home).root && !/[?*]/.test(home)
      ? packageDirectories
      : [];
  return [
    ...[
      "glob",
      "grep",
      "read",
      "shell",
      "webfetch",
      "websearch",
      "context7_*",
      "skill",
    ].map((action) => ({ action, resource: "*", effect: "allow" as const })),
    { action: "external_directory", resource: "*", effect: "ask" },
    ...directories.map((directory) => ({
      action: "external_directory",
      resource: join(home, directory, "*").replaceAll("\\", "/"),
      effect: "allow" as const,
    })),
  ];
}

export function primaryPermissions(): Agent.Info["permissions"] {
  return [
    { action: "*", resource: "*", effect: "ask" },
    { action: "subagent", resource: "explore", effect: "allow" },
    { action: "question", resource: "*", effect: "allow" },
    ...retrievalPermissions(),
  ];
}
