# 0003. Provider jobs are parameterized — Template Method job, Strategy adapters, Factory from seed

- Status: accepted
- Date: 2026-12-20
- Deciders: owner
- Issue: #8051
- Class: deprecations

## Context

Index-list refresh and provider pulls risked per-provider jobs and per-provider code paths, although HTML-table, holdings-CSV, listings-directory, and market-data providers differ only at the fetch/parse edge: fetch, parse, symbols, snapshot, store.

## Decision

One simple job: Template Method skeleton in SupraTap core (select, fetch, floor-validate, snapshot, store, named failures; partial completes, all-failed throws). Provider fetch/parse is a Strategy adapter in `adapters/providers/<provider>/`, created by Factory from the seed row `adapterKind`. Provider is data: seed rows (`seeds/providers.ts`, `seeds/feedJobs.ts`) carry precedence, credential reference, indices, cadence, budget, floor. No per-provider job and no command layer; invocation is the generated door operation.

## Why

The variation point is one interface; everything else is shared. Adding a provider becomes one adapter plus one seed row, zero job changes.

## Successor

Parameterized SupraTap job + provider adapters registered against seed rows; doors generate API+MCP from one Zod definition.

## Zero-caller proof

Existing job tests stay green through the move; adapter registration pin proves every seed `adapterKind` resolves to exactly one adapter.

## Archive path

Per-provider job code, where found, archives mirrored under `archive/` after its consumers move to the parameterized job.

## Consequences

Freshness budgets and floors stay per-index data, not code branches.
