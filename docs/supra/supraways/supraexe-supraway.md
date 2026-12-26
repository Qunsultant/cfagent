# SupraExe — SupraWays

Ways owned by SupraExe. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supraexe-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supraexe.md`](../supraexe.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

SupraExe owns no capability-specific way yet; the governing ways above are its complete way set. A new SupraExe way joins this file as `supraexe-SW-1` with pattern and enforcement defined, approved on entry.

### The DO-exit adapter way (supraexe-SW-DOEXIT)

SupraExe persistence adapters live in `src/supra/supraexe/adapters/`, speak portable ANSI/ISO SQL only (no `INSERT OR IGNORE`/`REPLACE`, no SQLite functions, no `PRAGMA`, no runtime DDL — schema is pre-deploy), and store nothing in Durable Objects. Landed under #7530: `src/supra/supraexe/adapters/d1LadderStateAdapter.ts`.

**Enforcement:** #7533 pin (zero DO data/logic, zero SQLite-specific SQL); consumer async-ification moves callers, #7531 retires the DO adapters.
- #8059: seed rows complete and separate — providers in SupraTap seeds, brokers in SupraExe seeds; folder↔row pin enforced.
## Way: providers read, brokers execute (#8055)
Provider folders hold read-only data code; broker folders hold
account/execution distinction (execution in SupraExe, human approval
before trade). Same company twice, never one file both.
Enforcement: `tests/provider_broker_structure_pin_8055.test.ts`.

## Trading Declared Doors

Trading tools declare once in SupraExe doors (supravia-SW-11);
registration, SupraSec gate, audit and catalogue derive from
the declaration. Enforcement: parity test on names/scopes/HITL.

Approval ticket (#8388) declares with the trading doors; identity
fields are derived server-side, never door arguments.

## Tastytrade execution home (issue 8042)

Owner ruling: data in SupraTap, execution in SupraExe.
`src/supra/supraexe/adapters/brokers/tastytrade/platform.ts`
(`TastytradeTradingPlatform`) composes the SupraTap data platform and
adds the write path only: order preview (dry-run), human-approved
execution, placement, and cancel. Human approval before any trade.
## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 1 file(s) under `src/supra/supraexe/`
(seeds/index.ts). Seed definitions live in `src/supra/supraexe/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/standards/suprahub-development-process.md`.
