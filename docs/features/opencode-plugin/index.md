# OpenCode Plugin Features

This directory records durable behavior for the current OpenCode plugin bundle.

## Files

| File | Purpose | Read when |
| ---- | ------- | --------- |
| [`ask-agent.md`](ask-agent.md) | Behavior and constraints for the `ask` primary answer agent. | You are changing answer behavior, model, variant, permissions, prompt, or default override behavior. |
| [`brainstorm-agent.md`](brainstorm-agent.md) | Behavior and constraints for the `brainstorm` primary ideation agent. | You are changing brainstorming behavior, model, variant, permissions, prompt, or default override behavior. |
| [`explore-agent.md`](explore-agent.md) | Behavior and constraints for the `explore` read-only discovery subagent. | You are changing discovery behavior, model, variant, permissions, prompt, or default override behavior. |
| [`draft-agent.md`](draft-agent.md) | Behavior and constraints for the `draft` bundled planning agent. | You are changing the planning prompt, permissions, model, variant, or completion handoff. |
| [`init-harness-engineering-command.md`](init-harness-engineering-command.md) | Behavior and contract for `/init-harness-engineering`. | You are changing documentation scaffold requirements or command registration. |
| [`docs-cleanup-command.md`](docs-cleanup-command.md) | Scope, stack-base resolution, and editing behavior for `/docs-cleanup`. | You are cleaning up documentation or changing the command. |
