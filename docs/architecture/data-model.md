# Data Model

This package has no database, persisted application state, or service-owned storage. It registers OpenCode agent and command definitions and provides prompts that describe the documentation scaffold.

## Plugin Options

Plugin options are untrusted `PluginOptions`. No plugin options currently affect behavior.

## Agent Config

Bundled agent definitions provide a replacement `system` prompt and a model reference that includes the preferred `high` reasoning variant. Permissions are ordered `{ action, resource, effect }` rules. The last matching rule takes precedence; unlisted actions therefore follow the agent's wildcard rule. The [agent contract](api-contracts.md#agent-contract) describes bundled defaults and user overrides.

## Command Config

A bundled command definition has a name, description, and executor. The executor receives raw prompt text, attachments, session ID, and delivery mode. It prepares the text and leaves prompt admission to OpenCode.

## Documentation Scaffold Concepts

The scaffold organizes durable knowledge into product, feature, architecture, engineering, runbook, generated, execution-plan, quality, and reference docs. Optional sibling repository maps live under references when that context is relevant. Unknown facts should be explicit `TODO:` markers instead of inferred claims.
