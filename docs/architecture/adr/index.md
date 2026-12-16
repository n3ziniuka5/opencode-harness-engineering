# Architecture Decision Records

ADR files preserve durable decisions, context, tradeoffs, and consequences. Do not rewrite old ADRs to make them look current; mark outdated decisions as `Superseded` and link to the replacement.

## Files

| File | Purpose | Read when |
| ---- | ------- | --------- |
| [`2026-05-09-opencode-server-plugin-bundle.md`](2026-05-09-opencode-server-plugin-bundle.md) | Superseded decision to package this repository as an OpenCode server plugin bundle with config-registered agents and commands. | You need historical context for the original package shape and plugin id. |
| [`2026-05-31-npm-release-automation-and-package-identity.md`](2026-05-31-npm-release-automation-and-package-identity.md) | Current decision for npm package identity, plugin id, Release Please, and npm Trusted Publishing. | You are changing package identity, release automation, or publishing setup. |
| [`2026-11-29-opencode-v2-plugin.md`](2026-11-29-opencode-v2-plugin.md) | One host major per plugin major, with OpenCode v2 owning config precedence. | You are changing SDK integration, compatibility, or registration order. |
| [`2026-12-01-auto-agent-orchestration.md`](2026-12-01-auto-agent-orchestration.md) | Native specialist delegation and the original parent-wide cleanup claim. | You need the rationale for native delegation and the original claim. |
| [`2026-12-02-auto-cleanup-repair.md`](2026-12-02-auto-cleanup-repair.md) | Auto-only repair at the current cleanup pass, under the original claim. | You are changing recovery eligibility, pass sequencing, or delivery after repair. |
| [`2026-12-05-auto-workflow-ownership.md`](2026-12-05-auto-workflow-ownership.md) | Preserve initial Build ownership through parent steering; original edit-gate decision. | You need the rationale for accepting steered input before the cleanup claim. |
| [`2026-12-10-per-admission-auto-cleanup.md`](2026-12-10-per-admission-auto-cleanup.md) | Claim cleanup per implementation admission and keep notices advisory. | You are changing Auto settlement, ownership, or delivery coordination. |
| [`2026-12-10-cleanup-writer-settlement.md`](2026-12-10-cleanup-writer-settlement.md) | Defer Build admission until owned cleanup writers settle. | You are changing writer sequencing, cancellation, or descendant settlement. |

## Naming

Use `YYYY-MM-DD-short-decision.md` with lowercase words separated by hyphens.

## Status Values

- `Proposed`: under discussion and not yet the source of truth.
- `Accepted`: current decision.
- `Superseded`: replaced by a newer decision; include a link to the replacement.
- `Rejected`: considered and intentionally not adopted.

## When To Add An ADR

Add an ADR when a decision changes architecture shape, responsibility boundaries, persistence, public contracts, deployment topology, major dependencies, or durable engineering process. Do not add ADRs for routine implementation details.
