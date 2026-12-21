# SupraReg — SupraWays

Ways owned by SupraReg. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprareg-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprareg.md`](../suprareg.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

## Capability ways

### Operation auto-catalogue way (suprareg-SW-1)

Every MCP/API operation is declared once in its capability home
(`*_DOOR_OPERATIONS` / `*_OPERATIONS`, SupraReg declaration shape in
`src/supra/suprareg/catalogue/operations.ts`) and automatically
appears in `OPERATION_CATALOGUE` (`@supra/reg/operations`): each
home derives `*_OPERATION_DECLARATIONS` in-home and the aggregator
is generated from those exports
(`scripts/generate-operations.mjs`), never a per-operation entry
and never a hand adapter. The same one definition generates the
API door, MCP door, OpenAPI operation, typed client and SupraReg
operation seed row; unmigrated legacy operations are an exact
shrink-only census, not registration. Canonical names derive as
`api_<slug>_<operation>` / `mcp_<slug>_<operation>` (#7843); legacy
families record actual names with the canonical target alongside.
No commands/interaction layer sits between a declaration and its
catalogue entry (#7793).

**Intent:** one platform registry; a new operation cannot exist
uncatalogued, and the catalogue cannot drift from declarations.
**Determinism:** derivation from declarations + census pin.
**Evidence:** `tests/suprareg_operation_catalogue_7793.test.ts` +
`tests/operation_generation_7793.test.ts` —
derived invariant (SW-23): every door-home declaration export is
aggregated, every catalogue entry traces to a declaration, every
literal `registerTool` name in a capability home is catalogued.
Added 2026-12-20 by #7793 foundation slice.
