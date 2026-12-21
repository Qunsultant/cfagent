# SupraSoc — SupraWays

Ways owned by SupraSoc. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprasoc-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprasoc.md`](../suprasoc.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

SupraSoc owns no capability-specific way yet; the governing ways above are its complete way set. A new SupraSoc way joins this file as `suprasoc-SW-1` with pattern and enforcement defined, approved on entry.

## suprasoc-SW-1 — Direct doors from the home (#7793)

Pattern: every SupraSoc operation is defined once in the
operations array in `src/supra/suprasoc/doors/operations.ts`;
`api_soc_<operation>` and `mcp_soc_<operation>` are derived from
that one definition over the core service. No command-registry
registration, no SupraFlo or commands layer in MCP invocation.
Enforcement: `tests/suprasoc_direct_doors_7793.test.ts` (call-
proving) plus the #7793 registry shrink pin baseline.
