# suprasoc solution

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 2 file(s) under `src/supra/suprasoc/`
(index.ts, seeds/index.ts). Seed definitions live in `src/supra/suprasoc/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

## Generated operations delta (#7793, #8008)

Five SupraSoc operations (manage_categories, manage_referrals,
manage_external_ads, get_revenue_summary, manage_tenants) are
defined once via defineDoor in the capability home and generated
through the single existing pipeline: api_soc_* REST via the
SupraVia gateway registrar (verified caller threaded losslessly),
mcp_soc_* MCP via registerDoors, SupraReg/client/OpenAPI derived.
Legacy registry/domain entries removed, tenant command archived
path-mirrored, zero live legacy implementation.

Plan record: five biz operations defined once in the SupraSoc home feeding the single generator, legacy registry entries removed and tenant command archived (#7793, PR #8008).

Gateway #8769: SupraSoc operations defined once, generated API/MCP/OpenAPI/catalogue parity.
