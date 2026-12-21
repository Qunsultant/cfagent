# 0013. D1 is authoritative for deterministic work; no DO-to-D1 migration or backfill

- Formerly: ADR 0044 (flat numbering before 2026-12-20 categorization; now data 0013, see ../README.md old-to-new mapping)

- Status: Accepted (owner ruling 2026-12-08)
- Date: 2026-12-08
- Deciders: owner
- Issue: #7378
- Implementing PR: #7386

## Context

Verified live on `main`, 2026-12-07.

1. **ADR 0040 (2026-11-26)** states: "D1 is the system of record for all durable application data. DO holds no system-of-record data." DO is retained as the agent runtime only.
2. **ADR 0002 / ADR 0033** order DO-first: write durable-object state first, then project to D1, with reconcile as the backstop. Cross-store atomicity is a decided non-goal: a DO write plus a D1 write can never be atomic.
3. **Live code already implements D1-first writes** at all four usage-events sites (`recordUsageEvent` posts D1 first when env is passed; the meter route and the paid gates refuse when the D1 post reports false) while #7169 still frames the decision as owed. That D1-first ordering contradicts ADR 0002/0033, which no live ADR has superseded for this store.
4. **Owner direction (2026-11-30):** "instead of using DO tables — just use D1 tables... we are not keeping DO and D1 in sync and there is no backfill from DO to D1 at all... all jobs just need to use D1 as system of record."
5. **Owner direction (2026-12-07):** "we are off of DO now."

## Decision

**D1 is authoritative for all deterministic work. DO is for agentic/reasoning work only.**

- Deterministic logic runs on Workers; deterministic data lives in D1. Portable and platform-neutral: the contract is HTTP API, MCP, and events over standard SQL — no Cloudflare-only construct (DO, DO SQLite, DO alarms) is ever the contract for deterministic work. Service bindings are a same-cloud optimization only, never the contract.
- All sync and async deterministic work runs on SupraFlo R2. Sync and async are delivery modes over the one dispatch, never separate residencies; R1 sync-host is not a deterministic-work residency (owner ruling 2026-12-08).
- A Durable Object writes no durable application data. The only DO residents are the agent runtime's own transient state (chat store, hibernated sockets, alarms), which are not application records. Note: this keeps ADR 0040's runtime-state exception, as ruled by the owner 2026-12-08.
- Agent code is thin: it holds only multi-modal, multi-model, multi-turn, and multi-agent concerns, and uses channels and tools. It owns no API, service, or MCP — those run on Workers and are reused, never hosted in a DO. All business/domain logic and data is non-DO.
- No DO-to-D1 data migration or backfill, ever. Old DO rows stay frozen history, never merged into D1. New rows go to D1 only.
- No writing to DO at all for application data. No DO fallbacks: a write that cannot land in D1 refuses by name or queues to SupraQue for retry/DLQ — it never silently lands in a DO, and never falls through to a DO-only write.
- All data in D1 is ACID. Multi-step deterministic operations are atomic through D1 transactions (batch plus versioned conditional writes). This defines the transaction discipline suprahub.md §15 left open, for deterministic writes. There is only one store, so there is no cross-store transaction problem.
- The reconcile sweep's backfill role ends with this ADR. Its retention prune survives as a SupraTik scheduled D1 job (see ADR 0045 for the metering half).

## Consequences

- Per-table cutover with pin tests and replay verification (same inputs, same outputs). Each boundary-test `ALLOWED_CALLS` entry is removed in the same PR that lands its table's D1 home. Extraction is a move, never a copy.
- The promotion-unit problem from ADR 0040 (the `transactionSync` wrap) is solved by the D1 mechanism above, not by keeping a DO copy.
- Sessions/tokens/keys migrate last (ADR 0040 D-I step 5), as the most availability-critical data; the CISO programme owns the extraction.
- `standards.md:110` (DO as ACID transactional state) must be corrected in the same change; it contradicts this ADR, ADD.md, suprahub.md, and ADR 0040.
- suprahub.md §11 and supraway.md gain SW-51 (the deterministic way) and SW-53 (the agentic way) in the same change.

## Alternatives considered

1. **Dual-write DO + D1 with DO authoritative (status quo, ADR 0022 D-G).** Rejected: preserves split authority; ADR 0040 already rejected it.
2. **D1-first dual-write with DO as cache.** Rejected: a cache that accepts writes is a second store. A cache is read-only or it does not exist.
3. **Backfill DO rows into D1 once, then cut over.** Rejected by the owner: no backfill at all. Frozen history stays frozen.
4. **Literal zero data in DO, including runtime state.** Rejected as unachievable without leaving DOs entirely (ADR 0040 alternative 2); the agent runtime is a DO by definition.
