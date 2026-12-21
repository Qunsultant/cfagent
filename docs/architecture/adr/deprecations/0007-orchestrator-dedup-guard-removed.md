# 0007. Orchestrator per-minute dedup guard removed; orchestrator routes and dispatches only

- Status: accepted
- Date: 2026-12-17
- Deciders: owner
- Issue: #7456
- Class: deprecations

## Context

OrchestratorAgent carried a per-minute dedup guard deciding whether work runs, alongside route/dispatch/coordination logic.

## Decision

The dedup guard is removed entirely, not rebuilt. OrchestratorAgent is stripped to route, dispatch, and coordinate only, with no say in whether work runs; scheduling/dedup decisions belong to SupraTik/SupraFlo deterministic machinery.

## Why

An agent deciding whether deterministic work runs reverses dependence and hides scheduling policy in agent state.

## Successor

SupraTik scheduling + SupraFlo execution; thin orchestrator over doors.

## Zero-caller proof

Extraction slices prove dispatch behavior unchanged without the guard; guard symbol zero-caller search recorded.

## Archive path

Removed guard code archives mirrored under `archive/` with ledger entry.

## Consequences

Any needed dedup returns as deterministic SupraTik policy, never agent logic.
