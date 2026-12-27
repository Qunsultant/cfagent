# supradoc plan

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 10 file(s) under `src/supra/supradoc/`
(core/generateApply.ts, core/generateJobs.ts, core/renderers, core/reportAssets.ts, core/reportPipeline.ts, core/types.ts, index.ts, seeds/index.ts). Seed definitions live in `src/supra/supradoc/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/solution/suprahub-solution.md`.
Door-input reading is consumed from the SupraVia capability home (`@supra/via/doors`) after the residency move out of `src/api/` (#8716); behaviour unchanged.
