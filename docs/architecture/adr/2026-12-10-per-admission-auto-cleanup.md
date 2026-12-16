# Claim Auto cleanup per implementation admission

Status: Accepted

## Context

An Auto session can implement multiple explicitly selected plans. A parent-wide claim excludes later plans, while a mandatory success receipt can stall authorized delivery when the runtime or client misses a notice.

## Decision

Keep native specialist delegation and the literal `implement <path>` handoff. Require the matching native report and recorded Build outcome. Persist the cleanup claim before dispatch, keyed by parent, linked Build, and initial admission, so a reload cannot replay the attempt. Preserve ownership for validated parent steers before the claim.

Use the shared command runner and progress RPC. Cleanup context and notices are advisory and scoped to the implementation Build.

## Consequences

An earlier claim does not exclude a later implementation in the same parent. New Build handoffs depend on [writer settlement](2026-12-10-cleanup-writer-settlement.md).
