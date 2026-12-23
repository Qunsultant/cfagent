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
appears in `OPERATION_CATALOGUE` (`@supra/reg/operations`): the
aggregator holds one import + one family adapter per capability,
never a per-operation entry. Canonical names derive as
`api_<slug>_<operation>` / `mcp_<slug>_<operation>` (#7843); legacy
families record actual names with the canonical target alongside.
No commands/interaction layer sits between a declaration and its
catalogue entry (#7793).

**Intent:** one platform registry; a new operation cannot exist
uncatalogued, and the catalogue cannot drift from declarations.
**Determinism:** derivation from declarations + census pin.
**Evidence:** `tests/suprareg_operation_catalogue_7793.test.ts` —
derived invariant (SW-23): every door-home declaration export is
aggregated, every catalogue entry traces to a declaration, every
literal `registerTool` name in a capability home is catalogued.
Added 2026-12-20 by #7793 foundation slice.

### Vocabulary singularity way (suprareg-SW-2) — one vocabulary definition, derived everywhere

Pattern: sectors, universes, providers, brokers, modes and capabilities
are defined once in `src/supra/suprareg/catalogue/*`. Every other
surface derives — the server vocabulary reader, client pickers, door
enums, feed matrix, trading registry tables. A redundant duplicate
definition is deprecated in place and archived path-mirrored with
zero-caller proof both ways; unique code moves to its one home, never
archives. Defaults stay externalized configuration, not code literals.

Enforcement: `tests/vocabulary_singularity_8016.test.ts` (zero-duplicate
pin, #8016) plus the axis pins in `tests/vocabulary_5515.test.ts`.
