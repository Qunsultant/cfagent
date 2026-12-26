# SupraPub plan

Programme: #7579 (delivery consolidation into one SupraPub home).
Capability doc: `docs/supra/suprapub.md`; solution:
`docs/architecture/solution/suprapub-solution.md`; way:
`docs/supra/supraways/suprapub-supraway.md`.

## Current slice

- #8741: operations onto the one CFO/CTO definition
  (`defineDoor` schema/permission/service, CFO #8523/#8695,
  CTO #8578); MCP through `registerDoors`; SupraSec scopes
  derived from the one access declaration.

## Named residue (owning issues, never claimed done)

- Capability-definition identity/data/UI/test-invariant
  generation beyond operations: CTO #8116 pipeline.
- REST gateway registrar family migration: CTO #7677 sequence.
- `pub_*` rename to `api_pub_*`/`mcp_pub_*`: separate rename
  slice after definition conformance.
- Docker/live proof: production deploy held, merged != live;
  Docker Scalar/MCP Explorer proof owed after merge.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 4 file(s) under `src/supra/suprapub/`
(adapters/deliverPipelineJobs.ts, adapters/orderExecutionNotifier.ts, doors/emailDoors.ts, seeds/index.ts). Seed definitions live in `src/supra/suprapub/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/standards/suprahub-development-process.md`.
