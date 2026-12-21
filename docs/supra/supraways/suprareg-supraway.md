# SupraReg — SupraWays

Ways owned by SupraReg. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprareg-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprareg.md`](../suprareg.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

## Capability ways

### Operation generation way (suprareg-SW-1)

Every MCP/API operation is defined once in its capability door
home (`src/supra/<capability>/doors/*_OPERATIONS`, uniform
definition fields + one Zod schema) and
`scripts/generate-operations.mjs` reads those definitions
DIRECTLY to generate the API door, MCP door, OpenAPI operation,
typed client and SupraReg operation seed row
(`src/supra/suprareg/operations.generated.ts`). No catalogue
file, no `*_OPERATION_DECLARATIONS` aggregation, no family
adapter and no commands/interaction layer sits between a
definition and generation (owner ruling 2026-12-21); unmigrated
legacy operations are an exact shrink-only census, not
registration. Canonical names derive as
`api_<slug>_<operation>` / `mcp_<slug>_<operation>` (#7843);
legacy families record actual names in the definition.

**Intent:** one platform registry generated from the one
definitions; a new operation cannot exist unregistered, and
registration cannot drift from definitions.
**Determinism:** direct generation from definitions + census pin.
**Evidence:** `tests/operation_generation_7793.test.ts` —
derived invariant (SW-23): generated doors/seed/client/OpenAPI
are exactly the door-home definitions, every literal
`registerTool` name in a capability home is a definition, and
zero intermediate catalogue/declaration files remain in `src/`.
Added 2026-12-20 by #7793; direct-generation form 2026-12-21.

