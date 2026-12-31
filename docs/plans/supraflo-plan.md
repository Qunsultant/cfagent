# supraflo plan

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 46 file(s) under `src/supra/supraflo/`
(adapters/chainPipelineJobs.ts, adapters/inMemoryWorkflowAdapter.ts, adapters/optionsChainPipelineJobs.ts, adapters/optionsPipelineJobs.ts, adapters/optionsWorkflowHost.ts, adapters/researchPipelineJobs.ts, adapters/researchWorkflowHost.ts, adapters/screenerPipelineJobs.ts). Seed definitions live in `src/supra/supraflo/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

SupraSoc tenant administration is synchronous as `mcp_soc_manage_tenants` (#7793); the legacy `manage_tenants` name is retired from the synchronous classification.

Plan progress (#8141): catalogue operation landed first in the SupraFlo-first sequence; workflows, schema and doors follow in serial PRs to 100% resident.
