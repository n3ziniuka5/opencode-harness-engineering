# OpenCode Plugin Reference

This reference was derived from `../opencode` during project initialization.

## Server Plugin Module

OpenCode v1 server plugins default-export an object with this shape:

```ts
import type { PluginModule } from "@opencode-ai/plugin";

const plugin: PluginModule & { id: string } = {
  id: "example.plugin",
  server: async (input, options) => {
    return {};
  },
};

export default plugin;
```

For file/path plugins, OpenCode requires a non-empty `id`. For npm plugins, OpenCode can fall back to the package name, but this repo still exports an explicit id for clarity.

## Package Entrypoints

For npm packages, OpenCode resolves server plugins from `package.json` in this order:

- `exports["./server"]`
- `main`, only when no server export is available

This package exposes `./server` and `.` to the same built file.

## Config Hooks, Agents, And Commands

OpenCode server plugins can also return a `config` hook. The hook receives the resolved OpenCode config object and may mutate it before OpenCode builds its agent registry.

The example below shows how this plugin registers agents and sets defaults without replacing all of `config.agent.build`. See the [plugin contracts](../architecture/api-contracts.md) for the full registration behavior.

```ts
return {
  async config(input) {
    if (!input.agent) input.agent = {};
    input.agent.explore = {
      mode: "subagent",
      model: "openai/gpt-6-luna",
      variant: "high",
      permission: { "*": "deny", read: "allow", grep: "allow" },
      prompt: "...",
    };
    input.agent.ask = ASK_AGENT_CONFIG;
    input.agent.brainstorm = BRAINSTORM_AGENT_CONFIG;
    input.agent.draft = DRAFT_AGENT_CONFIG;
    input.agent.build ??= {};
    input.agent.build.color = "secondary";
    input.agent.plan = { disable: true };
    input.default_agent = "draft";
    input.subagent_depth ??= 3;
  },
};
```

Agent config accepts a provider-specific `variant`, such as OpenAI reasoning effort `low` or `high` when the model supports it. See the [GPT-6 parameter constraints](openai-gpt-6-prompting.md#model-constraints). Restart OpenCode after installing or upgrading the plugin because config loads at startup.

[`subagent_depth`](https://opencode.ai/docs/config/#subagent-depth) is an optional global, nonnegative integer in the current [OpenCode schema](https://opencode.ai/config.json). OpenCode introduced it in [v1.18.2](https://github.com/anomalyco/opencode/blob/v1.18.2/packages/core/src/v1/config/config.ts#L84-L87). This plugin changes the already parsed config in its hook, so on older versions the added field is expected to be inert rather than a config-file validation failure; explicitly adding the unsupported field to a user's config file on those versions may fail validation. The installed `@opencode-ai/plugin` declaration does not yet type this field, so the entrypoint's local mutable config shape carries it. Agent-level task permissions still restrict delegation independently of the global depth.

Command config supports a `template` prompt and optional `description`, `agent`, `model`, and `subtask` fields. The plugin uses `??=` to preserve existing command entries.

## Local Development

`opencode.json` can load a local file plugin:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugin": ["./src/index.ts"]
}
```

OpenCode also supports tuple options as `[spec, options]` for plugins that need options.
