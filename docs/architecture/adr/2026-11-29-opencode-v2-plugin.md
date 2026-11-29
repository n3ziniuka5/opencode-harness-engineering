# ADR: OpenCode v2 Plugin

Status: Accepted

## Decision

Plugin `2.x` targets OpenCode `>=2.4.2 <3` using its published Promise SDK. Keep the npm package, plugin ID, and built exports from the [package identity ADR](2026-05-31-npm-release-automation-and-package-identity.md). Users on OpenCode v1 stay on the published plugin `1.x` line.

Register agent definitions and command executors through v2 transforms. OpenCode applies user config afterward and owns global defaults, including delegation depth. Executors handle bundled command arguments at dispatch, so user overrides use their own command semantics.

## Tradeoffs

A dual v1/v2 module would require maintaining two registration and dispatch paths. Letting the host apply overrides changes the old forced `draft` default and depth behavior, but avoids rewriting config or adding reloads to force precedence.
