import { Rpc } from "@opencode/plugin/rpc";

export const PLUGIN_ID = "n3ziniuka5.opencode-harness-engineering";

const modes = ["uncommitted", "branch", "full"] as const;
const commands = ["deslop-tests", "deslop-complexity", "deslop-docs"] as const;
const statuses = [
  "pending",
  "running",
  "succeeded",
  "failed",
  "cancelled",
  "skipped",
] as const;
const scopeReasons = [
  "git_unavailable",
  "detached_head",
  "unknown_default",
  "permission_required",
] as const;
const passReasons = [
  "admission_failed",
  "execution_failed",
  "cleanup_blocked",
  "result_unconfirmed",
  "interrupted",
] as const;

export type CleanupMode = (typeof modes)[number];
export type PassCommand = (typeof commands)[number];
export type DeslopCommand = "deslop" | PassCommand;
export type ScopeReason = (typeof scopeReasons)[number];
export type PassReason = (typeof passReasons)[number];

export type CleanupScope =
  | { readonly status: "resolving" }
  | { readonly status: "resolved"; readonly mode: CleanupMode }
  | { readonly status: "blocked"; readonly reason: ScopeReason };

export type CleanupPassProgress = {
  readonly command: PassCommand;
  readonly status: (typeof statuses)[number];
  readonly reason?: PassReason;
};

export type CleanupProgress = {
  readonly sessionID: string;
  readonly command: DeslopCommand;
  readonly scope: CleanupScope;
  readonly passes: readonly CleanupPassProgress[];
};

export type ProgressResponse = { snapshot: CleanupProgress | null };

const sessionID = { type: "string", minLength: 1 } as const;
const sessionInput = {
  type: "object",
  properties: { sessionID },
  required: ["sessionID"],
  additionalProperties: false,
} as const;

export const DeslopProgressRpc = Rpc.define({
  id: `${PLUGIN_ID}.deslop`,
  methods: {
    getProgress: {
      input: sessionInput,
      output: {
        type: "object",
        required: ["snapshot"],
        additionalProperties: false,
        properties: {
          snapshot: {
            anyOf: [
              { type: "null" },
              {
                type: "object",
                required: ["sessionID", "command", "scope", "passes"],
                additionalProperties: false,
                properties: {
                  sessionID,
                  command: { enum: ["deslop", ...commands] },
                  scope: {
                    anyOf: [
                      {
                        type: "object",
                        required: ["status"],
                        properties: { status: { const: "resolving" } },
                        additionalProperties: false,
                      },
                      {
                        type: "object",
                        required: ["status", "mode"],
                        properties: {
                          status: { const: "resolved" },
                          mode: { enum: modes },
                        },
                        additionalProperties: false,
                      },
                      {
                        type: "object",
                        required: ["status", "reason"],
                        properties: {
                          status: { const: "blocked" },
                          reason: { enum: scopeReasons },
                        },
                        additionalProperties: false,
                      },
                    ],
                  },
                  passes: {
                    type: "array",
                    items: {
                      type: "object",
                      required: ["command", "status"],
                      properties: {
                        command: { enum: commands },
                        status: { enum: statuses },
                        reason: { enum: passReasons },
                      },
                      additionalProperties: false,
                    },
                  },
                },
              },
            ],
          },
        },
      },
    },
  },
  events: { changed: { schema: sessionInput } },
});
