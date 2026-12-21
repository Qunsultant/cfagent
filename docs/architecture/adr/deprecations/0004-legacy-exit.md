# 0004. Legacy exit — no legacy routes, endpoints, or tools; archive, never delete

- Status: accepted
- Date: 2026-12-17
- Deciders: owner
- Issue: #7949
- Class: deprecations

## Context

Legacy routes/endpoints/tools and a legacy MCP Explorer surface coexisted with v2 doors, so every capability had two surfaces to keep correct.

## Decision

Platform-wide legacy exit: no legacy routes, endpoints, or tools; MCP Explorer is entirely v2; a legacy-only tool registers as `api_`/`mcp_` doors or leaves. Superseded code is renamed `.deprecated.ts` and archived under repo-root `archive/` with mirrored paths — never deleted outright. Deletion needs zero consumers, an owner decision, and a gate amendment.

## Why

Two surfaces drift and double the proof burden; deletion destroys the record needed to prove nothing was lost.

## Successor

v2 one-definition doors per capability; archive tree with deprecation ledger.

## Zero-caller proof

Zero-caller proof per retired surface (search recorded in the slice), closure watchdog rules for superseded PRs, census shrink-only.

## Archive path

`archive/` mirrored paths per file; ledger `docs/architecture/transition/deprecations.md`.

## Consequences

Exit is consumer-by-consumer; a legacy surface with live consumers stays frozen, not deleted.
