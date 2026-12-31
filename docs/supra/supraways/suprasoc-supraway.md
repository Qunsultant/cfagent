# SupraSoc — SupraWays

Ways owned by SupraSoc. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprasoc-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprasoc.md`](../suprasoc.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

SupraSoc owns no capability-specific way yet; the governing ways above are its complete way set. A new SupraSoc way joins this file as `suprasoc-SW-1` with pattern and enforcement defined, approved on entry.

BizCopilot administration follows the governing ways above: one executor
per activity, consumed through its MCP tool (issue 7466); no
deterministic branch or parser in the agent turn.

Referral gateway (#8569): declare every handler response field in the one
commercial schema registry; projection stripping is pinned by test.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 2 file(s) under `src/supra/suprasoc/`
(index.ts, seeds/index.ts). Seed definitions live in `src/supra/suprasoc/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Generated biz operations (#7793): define each operation once in the
capability definition; the one generator + gateway registrar +
registerGateways derive API/MCP/OpenAPI/client/SupraReg. Hand route or
registerTool loops for these operations are forbidden; enforcement
is Policy Gate checks (u)/(v) plus the generated contract suite.

Plan record: five biz operations defined once in the SupraSoc home feeding the single generator, legacy registry entries removed and tenant command archived (#7793, PR #8008).

Gateway #8769: one definition generates api_soc_/mcp_soc_ surfaces through the Hono middleware gateway.
