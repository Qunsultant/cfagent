# SupraSet — design

**Capability:** SupraSet (one-configuration). **Contract:**
[`../../supra/supraset.md`](../../supra/supraset.md). **Ways:**
[`../../supra/supraways/supraset-supraway.md`](../../supra/supraways/supraset-supraway.md).
**Programme:** #6899 (consolidation), #7313 (CAIO reference matrix).

## Problem

SupraSet had a contract and a reference resolver but no home: the
pipeline-policy and quota-policy resolvers lived inside SupraFlo
(`src/supra/supraflo/config/`), addressed by path, with no barrel,
no boundary, and no V2 door. SupraPub delivery configuration
resolved inside a SupraFlo file.

## Solution (slice status)

| Slice                                    | Issue                      | State                                                                                            |
| ---------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------ |
| Foundation home + resolver move + doors  | #7627 (sub-issue of #7313) | This PR                                                                                          |
| Reference-implementation matrix          | #7313 (CAIO)               | Open, CAIO-owned                                                                                 |
| Settings-key registration into SupraReg  | #7628 follow-on            | After CIO #7625 merges                                                                           |
| SupraPub webhook config through SupraSet | #7579 slice 2              | After PR #7623 merges                                                                            |
| Remaining config families converge       | #6899                      | Open programme                                                                                   |
| `pub` deliver-job family                 | #7885 (under #7579)        | This slice: values in `core/pubDeliverJobSettings.ts`, family on the one contract, existing door |

## Shape

`src/supra/supraset/{core,ports,adapters,doors,index.ts}`, addressed
only through the `@supra/set` barrel (tsconfig + vite alias, ESLint
boundary mirroring `@supra/pub`, pin
`tests/supraset_foundation_7627.test.ts`).

- `core/pipelinePolicy.ts` — types, recorded defaults, bounds,
  value parsers, `resolvePipelinePolicy`, `resolveFetchTimeoutMs`,
  `shouldNotify` (743 → ~530 lines; settings surface and manual
  delivery split out below).
- `core/pipelinePolicySettings.ts` — one key list, derived defaults
  record, settings reader, write validation by name.
- `core/manualDelivery.ts` — SupraPub delivery configuration
  resolution (envelope > settings > env > default, coded skips).
- `core/quotaPolicy.ts` — quota values, key list, validator, reader.
- `core/pubDeliverJobSettings.ts` — SupraPub deliver-job values
  (cadence/stale/channels recorded defaults, destination keys with
  no default), key list, validator, reader (#7885).
- `core/settingsContract.ts` — the settings-family registry: every
  family declares id/owner/keys/defaults/validator once; unknown
  family/key refuses by name; strict Zod door schemas
  (supravia-SW-2).
- `ports/settingsStore.ts` + `adapters/d1SettingsStore.ts` — the
  one persistence seam, bound to the existing D1 settings store
  (`agent_mcp_settings`); no second store, no data migration.
- `doors/settingsDoor.ts` — the one read/write implementation
  behind `GET/POST /api/v2/set/settings/{family}` and the MCP
  `set_settings_read`/`set_settings_write` tools, declared in
  `doors/operations.ts` (`SUPRASET_DOOR_ENTRY` derived, #7829).

Resolution precedence is unchanged for every value:
settings > env > recorded default. The Pipeline/Quota panels and
their Worker routes are reused untouched in behaviour, rewired to
the barrel — one UX, one store, same stored values.

## Boundaries

- SupraSet resolves values; SupraFlo/SupraSec/SupraPub consume them.
- SupraReg says what may be selected; SupraSet resolves its values.
  Key registration into SupraReg waits for CIO's home (#7625).
- No DO in the config path; residency R2 default.

`pub` family (#7890): retry policy values defined once in
`core/pubRetrySettings.ts` (key list, recorded defaults, validator by
name, reader/resolver — pipeline/quota pattern), consumed by the
SupraPub send door (publish gate) and retry consumer (exhaustion
gate) per caller scope. Sequence with B1 #7885 deliver-job keys:
union into the one `pub` family entry on rebase.

Research DO exit (#8468): consumption/import-path only for this capability — SupraRes executor successor, semantics unchanged.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 7 file(s) under `src/supra/supraset/`
(adapters/d1SettingsStore.ts, client.ts, doorCatalogue.ts, index.ts, mcp/settingsTools.ts, ports/settingsStore.ts, seeds/index.ts). Seed definitions live in `src/supra/supraset/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.
