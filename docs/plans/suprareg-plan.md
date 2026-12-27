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

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/solution/suprahub-solution.md`.
The operation catalogue derives the five SupraSoc biz operations from `SUPRASOC_DOOR_OPERATIONS` uniform fields (#7793); it never restates their names, scopes, or paths.
