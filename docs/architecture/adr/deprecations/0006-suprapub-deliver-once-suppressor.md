# 0006. SupraPub deliver-once suppressor was the wrong fix — one Slack send path

- Status: accepted
- Date: 2026-12-17
- Deciders: owner
- Issue: #7164
- Class: deprecations

## Context

Duplicate Slack deliveries were suppressed at delivery time by a deliver-once suppressor, masking that more than one send path existed.

## Decision

The suppressor approach is deprecated and #7164 must not be built. The fix is one Slack send path in SupraPub; duplication is removed at the source, not filtered at the sink.

## Why

A suppressor hides the duplicate-path defect, can drop legitimate repeats, and adds state to a deterministic delivery path.

## Successor

One SupraPub send path (COO slices), delivery recorded in the run ledger.

## Zero-caller proof

Send-path census: exactly one Slack send implementation; duplicate-delivery proof on the live path after merge/deploy.

## Archive path

Suppressor code, where present, archives mirrored under `archive/` with ledger entry at zero callers.

## Consequences

Until the one-path consolidation is live-proven, duplicates are a known defect, not silently filtered.
