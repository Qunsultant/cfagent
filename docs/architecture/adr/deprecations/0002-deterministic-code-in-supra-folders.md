# 0002. Deterministic code lives in Supra folders only; nothing built for agents or Durable Objects

- Status: accepted
- Date: 2026-12-20
- Deciders: owner
- Issue: #8051
- Class: deprecations

## Context

Deterministic capability code was scattered across `src/services/`, `src/agents/`, `src/server/routes/`, `src/data/`, and `src/trading/`, while `src/supra/<capability>/` folders were inconsistent (non-standard subfolders, README-only provider folders).

## Decision

All deterministic code lives in `src/supra/<capability>/{core,ports,adapters,doors,seeds,index.ts}` — complete standard structure, one barrel, barrel-only consumers, no deep imports. Outside working code moves in as-is, whole-file (imports/barrel only, no rewrite); split only mixed-capability files. Nothing is built for agents or Durable Objects: no new line of code in agents, and deterministic code found in agents moves out into its Supra home, thinning the agent. Agents consume deterministic doors later, unchanged.

## Why

One home per capability makes ownership, reuse, and census possible; agent/DO residency makes deterministic work depend on an agent, reversing the dependence direction.

## Successor

Supra capability folders with structure pins per slice (e.g. SupraRes/SupraTap structure pins in the 2026-12-20 InvHub PRs).

## Zero-caller proof

Per-slice structure pin proves standard folders complete, barrel-only consumption, and no capability logic outside for that slice; remainder inventoried with full paths in sub-issues, never claimed complete.

## Archive path

Superseded remainders archive under `archive/` mirrored paths with deprecation-ledger entries; never delete.

## Consequences

Move-in is a programme, not one PR; each slice lands complete structure plus its coherent move-in.
