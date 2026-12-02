# OpenCode Plugin Features

This directory records durable behavior for the current OpenCode plugin bundle.

## Files

| File | Purpose | Read when |
| ---- | ------- | --------- |
| [`auto-agent.md`](auto-agent.md) | Default agent, specialist handoffs, approval checkpoints, and automatic cleanup. | You are routing requests through Auto or changing its workflow. |
| [`ask-agent.md`](ask-agent.md) | Behavior and constraints for the `ask` answer agent. | You are changing answer behavior, model, variant, permissions, prompt, or default override behavior. |
| [`brainstorm-agent.md`](brainstorm-agent.md) | Behavior and constraints for the `brainstorm` ideation agent. | You are changing brainstorming behavior, model, variant, permissions, prompt, or default override behavior. |
| [`explore-agent.md`](explore-agent.md) | Behavior and constraints for the `explore` read-only discovery subagent. | You are changing discovery behavior, model, variant, permissions, prompt, or default override behavior. |
| [`draft-agent.md`](draft-agent.md) | Behavior and constraints for the `draft` bundled planning agent. | You are changing the planning prompt, permissions, model, variant, or completion handoff. |
| [`init-harness-engineering-command.md`](init-harness-engineering-command.md) | Behavior and contract for `/init-harness-engineering`. | You are changing documentation scaffold requirements or command registration. |
| [`deslop-command.md`](deslop-command.md) | Shared Git mode selection, sequential cleanup, and sidebar progress. | You are running multiple cleanup passes or changing their dispatch. |
| [`deslop-docs-command.md`](deslop-docs-command.md) | Scope, stack-base resolution, and editing behavior for `/deslop-docs`. | You are cleaning up documentation or changing the command. |
| [`deslop-tests-command.md`](deslop-tests-command.md) | Scope, coverage rules, and validation for `/deslop-tests`. | You are consolidating tests or changing the command. |
| [`deslop-complexity-command.md`](deslop-complexity-command.md) | Scope, refactor boundaries, and validation for `/deslop-complexity`. | You are simplifying implementation or changing the command. |
