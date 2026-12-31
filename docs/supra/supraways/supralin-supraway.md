# SupraLin — SupraWays

Ways owned by SupraLin. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supralin-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supralin.md`](../supralin.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

SupraLin owns no capability-specific way yet; the governing ways above are its complete way set. A new SupraLin way joins this file as `supralin-SW-1` with pattern and enforcement defined, approved on entry.

### The DO-exit adapter way (supralin-SW-DOEXIT)

SupraLin persistence adapters live in `src/supra/supralin/adapters/`, speak portable ANSI/ISO SQL only (no `INSERT OR IGNORE`/`REPLACE`, no SQLite functions, no `PRAGMA`, no runtime DDL — schema is pre-deploy), and store nothing in Durable Objects. Landed under #7530: `src/supra/supralin/adapters/d1AdaptationAuditAdapter.ts`, `src/supra/supralin/adapters/d1ComparisonLedgerAdapter.ts`, `src/supra/supralin/adapters/d1OutcomeTrackingAdapter.ts`, `src/supra/supralin/adapters/d1UsageEventAdapter.ts`.

**Enforcement:** #7533 pin (zero DO data/logic, zero SQLite-specific SQL); consumer async-ification moves callers, #7531 retires the DO adapters.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 3 file(s) under `src/supra/supralin/`
(gatewayCatalogue.ts, index.ts, mcp/reconcileTools.ts). No seed home in this capability: definitions it consumes are seeded once from the owning capability's `seeds/` through the SupraReg seeding engine; this slice adds no second seeding place. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.
