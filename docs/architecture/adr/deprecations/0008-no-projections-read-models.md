# 0008. No projections or read-models — one owner per table, non-owners through doors

- Status: accepted
- Date: 2026-12-17
- Deciders: owner
- Issue: #7911
- Class: deprecations

## Context

Read-model/projection copies let non-owning capabilities read another capability's tables through a duplicated shape that drifts from the owner's schema.

## Decision

No projections/read-models. One owner per table; non-owners access data only through the owner's doors. A needed read shape is a door operation on the owner, generated from its one definition.

## Why

A projection is a second definition of the owner's data; drift is silent and authorization bypasses the owner's door.

## Successor

Owner doors (`api_`/`mcp_`) as the only cross-capability data path.

## Zero-caller proof

Table-ownership census: every table one owner; cross-capability direct table reads zero by pin/search in each slice.

## Archive path

Projection modules archive mirrored under `archive/` with ledger entries at zero callers.

## Consequences

Some reads get slower through doors; correctness and authorization win.
