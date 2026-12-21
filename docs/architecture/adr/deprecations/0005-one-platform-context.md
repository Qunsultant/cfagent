# 0005. One PlatformContext — ExecutionContext and UniversalEnvContext deprecated

- Status: accepted
- Date: 2026-12-14
- Deciders: owner
- Issue: #7743
- Class: deprecations

## Context

Dozens of `*Context` types (97 non-PlatformContext rows in the 2026-12-20 census) each carried overlapping identity, provider, broker, and environment fields, so consumers could disagree on who executes what.

## Decision

Just one context: PlatformContext, composed once per stable identity/tenant/environment/selection scope by one shared resolver and reused; run state lives in the run record. ExecutionContext and UniversalEnvContext are absorbed as field groups, deprecated in place, and archived. SupraWho owns who executes what (principal, tenant, roles/claims, selected broker/provider/channel, mode); SupraSec PDP decides permission, fail-closed; SupraReg owns catalogue/defaults/routes; SupraSet owns environment/config values. Move slices are filed discuss-first (#7919, #7920, #7921).

## Why

One context is the only way identity, selection, and authorization cannot diverge between doors, jobs, and UI.

## Successor

PlatformContext + shared resolver (merged foundation/feed/screener consumers, #7755/#7762/#7795); census ratchet shrink-only (#7758).

## Zero-caller proof

Census baseline lowers in each onboarding slice; provider/identity mismatch refuses named; zero-caller proof before each old context archives.

## Archive path

`archive/` mirrored paths for deprecated context modules, with ledger entries.

## Consequences

Onboarding is consumer-by-consumer; old contexts remain until their consumers move.
