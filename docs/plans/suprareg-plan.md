# SupraReg plan

Generated operations manifest and catalogue derive from the one
operation definition; `npm run gen:all` regenerates,
`gen:check` fails required CI on drift (#8645, pipeline #8163).

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 37 file(s) under `src/supra/suprareg/`
(catalogue/accountTypes.ts, catalogue/assetTypes.ts, catalogue/brokers.ts, catalogue/channels.ts, catalogue/horizons.ts, catalogue/indexes.ts, catalogue/jobs.ts, catalogue/modes.ts). Seed definitions live in `src/supra/suprareg/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Generated unique URLs platform-wide; nav/action catalogs regenerated, duplicateCanonical=0 (#8823).
The operation catalogue derives the five SupraSoc biz operations from `SUPRASOC_DOOR_OPERATIONS` uniform fields (#7793); it never restates their names, scopes, or paths.

- Consumption (#8157): generated operation client consumed by EquityHub screener; screener definitions in one generator (37 migrated); hand client archived zero-caller.
Client boundary: pure SupraRes seed definitions are consumed through `@supra/res/client` only; the server barrel `@supra/res` must never enter the client graph (blank signed-in page, #8328 invariant).
