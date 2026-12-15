import { Plugin } from "@opencode/plugin/tui";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  Show,
} from "solid-js";
import {
  type CleanupPassProgress,
  type CleanupProgress,
  type CleanupScope,
  DeslopProgressRpc,
  type PassReason,
  PLUGIN_ID,
  type ProgressResponse,
  type ScopeReason,
} from "./deslop-progress-rpc.js";

const changed = `rpc.${DeslopProgressRpc.id}.changed` as const;
const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

const scopeMessages: Record<ScopeReason, string> = {
  git_unavailable: "Could not read the Git worktree",
  detached_head: "Detached HEAD; choose an explicit mode",
  unknown_default: "Default branch unknown; choose an explicit mode",
  permission_required: "Git approval required",
};

const passMessages: Record<PassReason, string> = {
  admission_failed: "Could not start child",
  execution_failed: "Cleanup failed",
  cleanup_blocked: "Cleanup blocked",
  result_unconfirmed: "Result unconfirmed",
  interrupted: "Child interrupted",
};

function scopeLabel(scope: CleanupScope, spinner: string) {
  switch (scope.status) {
    case "resolving":
      return `${spinner}Selecting Git scope`;
    case "resolved":
      return `Scope: ${scope.mode}`;
    case "blocked":
      return scopeMessages[scope.reason];
  }
}

function passLabel(pass: CleanupPassProgress, spinner: string) {
  const command = `/${pass.command}`;
  if (pass.reason === "result_unconfirmed")
    return `${command} — ${passMessages.result_unconfirmed}`;
  switch (pass.status) {
    case "succeeded":
      return `✓ ${command}`;
    case "running":
      return `${spinner}${command}${spinner ? "" : " — Running"}`;
    case "failed":
    case "cancelled": {
      const state = pass.status === "failed" ? "Failed" : "Cancelled";
      return `${command} — ${state}${pass.reason ? `: ${passMessages[pass.reason]}` : ""}`;
    }
    case "pending":
      return `${command} — Pending`;
    case "skipped":
      return `${command} — Skipped`;
  }
}

function DeslopSidebar(props: {
  readonly sessionID: string;
  readonly context: Plugin.Context;
}) {
  const { context } = props;
  const [snapshot, setSnapshot] = createSignal<CleanupProgress | null>(null);
  const [available, setAvailable] = createSignal(false);
  const [frame, setFrame] = createSignal(0);
  const directoryForSession = createMemo(
    () =>
      (
        context.data.session.get(props.sessionID)?.location ??
        context.location ??
        context.data.location.default()
      ).directory,
  );

  createEffect(() => {
    const sessionID = props.sessionID;
    const directory = directoryForSession();
    const lifetime = new AbortController();
    let read: AbortController | undefined;
    let listening = false;
    setSnapshot(null);
    setAvailable(false);

    function unavailable() {
      read?.abort();
      setAvailable(false);
    }

    async function refresh() {
      if (lifetime.signal.aborted) return;
      read?.abort();
      const request = new AbortController();
      read = request;
      try {
        const result = (await context.client.rpc(DeslopProgressRpc).getProgress(
          { sessionID },
          {
            location: { directory },
            signal: AbortSignal.any([
              request.signal,
              AbortSignal.timeout(5_000),
            ]),
          },
        )) as ProgressResponse;
        if (request.signal.aborted) return;
        if (result.snapshot && result.snapshot.sessionID !== sessionID) {
          unavailable();
          return;
        }
        setSnapshot(result.snapshot);
        setAvailable(true);
      } catch {
        if (!request.signal.aborted) setAvailable(false);
      }
    }

    async function listen() {
      if (listening || lifetime.signal.aborted) return;
      listening = true;
      try {
        for await (const event of context.client.event.subscribe({
          types: [changed],
          signal: lifetime.signal,
        })) {
          if (lifetime.signal.aborted) return;
          if (
            event.type === "server.connected" ||
            (event.type === changed &&
              event.location?.directory === directory &&
              event.data.sessionID === sessionID)
          )
            void refresh();
        }
      } catch {
        // A server reconnect will attach a new listener and read a fresh snapshot.
      } finally {
        listening = false;
        if (!lifetime.signal.aborted) unavailable();
      }
    }

    const stopReconnect = context.data.on("server.connected", () => {
      void listen();
      void refresh();
    });
    const stopReload = context.data.on("plugin.updated", (event) => {
      if (event.location?.directory === directory) void refresh();
    });
    // Subscribe before reading; the existing connection may already be open.
    void listen();
    void refresh();
    onCleanup(() => {
      lifetime.abort();
      read?.abort();
      stopReconnect();
      stopReload();
    });
  });

  const animating = createMemo(() => {
    const run = snapshot();
    return (
      available() &&
      !!run &&
      (run.scope.status === "resolving" ||
        run.passes.some(({ status }) => status === "running"))
    );
  });
  createEffect(() => {
    if (!animating()) return;
    const timer = setInterval(
      () => setFrame((value) => (value + 1) % frames.length),
      100,
    );
    onCleanup(() => clearInterval(timer));
  });
  const spinner = () => (animating() ? `${frames[frame()]} ` : "");

  return (
    <Show when={snapshot()}>
      {(run) => (
        <box flexDirection="column">
          <text
            fg={context.theme.text.base}
          >{`/${run().command} progress`}</text>
          <Show when={!available()}>
            <text fg={context.theme.text.muted}>Progress unavailable</text>
          </Show>
          <text
            fg={
              run().scope.status === "blocked"
                ? context.theme.text.feedback.warning.base
                : context.theme.text.muted
            }
          >
            {scopeLabel(run().scope, spinner())}
          </text>
          <For each={run().passes}>
            {(pass) => (
              <text
                fg={
                  pass.status === "succeeded"
                    ? context.theme.text.feedback.success.base
                    : pass.status === "cancelled" ||
                        pass.reason === "result_unconfirmed"
                      ? context.theme.text.feedback.warning.base
                      : pass.status === "failed"
                        ? context.theme.text.feedback.error.base
                        : pass.status === "running"
                          ? context.theme.text.base
                          : context.theme.text.muted
                }
              >
                {passLabel(pass, pass.status === "running" ? spinner() : "")}
              </text>
            )}
          </For>
        </box>
      )}
    </Show>
  );
}

export default Plugin.define({
  id: PLUGIN_ID,
  setup(context) {
    return context.ui.slot({
      append: "sidebar.content",
      render: (slot) => (
        <DeslopSidebar context={context} sessionID={slot.sessionID} />
      ),
    });
  },
});
