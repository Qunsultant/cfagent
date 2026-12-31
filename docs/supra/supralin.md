# SupraLin — the lineage and observability capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraLin owns lineage, observability, and audit trace over SupraRec records:
the trace from decision to record. It observes and traces; it never executes
and it does not own the run ledger. The ledger is SupraRec's — SupraLin walks
it, it does not write it.

SupraLin does not execute. It traces what executed.

## 1. Trace contract

1. **The trace follows the record.** Lineage is traced over SupraRec
   records. A trace that invents its own record home is not lineage; it is
   a second ledger.
2. **Telemetry is not audit.** Analytics Engine and OTel traces, metrics,
   and logs are operational signals. They observe; they do not substitute
   for the audit trail.
3. **The trace names its source.** A lineage entry names the record it
   traces from and the decision it traces to. A trace without endpoints is
   not a trace.
4. **Honest status.** Audit, OTel, and trace over SupraRec records exist;
   end-to-end lineage is incomplete. A trace that does not reach end to end
   does not claim to.

## 2. Lineage on main

Audit, OTel, and trace over SupraRec records exist: D1 audit/lineage records
over SupraRec, Analytics Engine `OBSERVABILITY`, OTel traces/metrics/logs,
and R2 evidence artifacts where linked. End-to-end lineage is incomplete.

## 3. Boundaries

- **SupraLin vs SupraRec:** SupraRec records; SupraLin observes and traces
  over those records. SupraLin never writes the ledger it traces.
- **SupraLin vs SupraAud:** SupraAud judges performance. SupraLin traces
  lineage. Tracing is not judging.
- **SupraLin vs SupraKno:** SupraKno holds the searchable record. SupraLin
  holds the trace from decision to record. Memory is not lineage.
- **SupraLin vs SupraFlo:** SupraLin never executes. It emits no jobs, runs
  no stages, and owns no lifecycle.

## 4. Landed vs open

**Landed on main:**

- Audit/OTel/trace over SupraRec records (D1 audit/lineage records,
  `OBSERVABILITY`, OTel).

**Open:**

- End-to-end lineage incomplete (supralab.md §4). The gap is a stated
  boundary, not a tracked issue in this record.

## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. Finite code/registry lists are enumerated in full. Registry
data rows remain single-sourced in their code/config reader and are enumerated by
that reader's validation, not copied into this document as a second list.

| Product | Complete features | Evidence |
|---|---|---|
| Lineage + observability | Audit/lineage records over SupraRec; Analytics Engine `OBSERVABILITY`; OTel traces/metrics/logs; R2 evidence artifacts where linked | D1 audit/lineage records, supralab.md §3 |

**Qualities:** loosely coupled through named ports/gateway/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

**DO-exit D1 adapters (#7530):** `src/supra/supralin/adapters/d1AdaptationAuditAdapter.ts`, `src/supra/supralin/adapters/d1ComparisonLedgerAdapter.ts`, `src/supra/supralin/adapters/d1OutcomeTrackingAdapter.ts`, `src/supra/supralin/adapters/d1UsageEventAdapter.ts` landed in the capability home as portable ANSI SQL D1 adapters (no runtime DDL, no SQLite-specific SQL; census `docs/architecture/domains/data/do-adapter-census-7530.md`). Consumers move off the DO adapters in the consumer async-ification slice; until then these adapters are landed-but-not-yet-consumed, not a completed migration.

Research DO exit (#8468): research execution is the SupraRes Worker executor; this capability consumes it through gateway/ports only, no ResearchAgent DO/binding/Think turn.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 3 file(s) under `src/supra/supralin/`
(gatewayCatalogue.ts, index.ts, mcp/reconcileTools.ts). No seed home in this capability: definitions it consumes are seeded once from the owning capability's `seeds/` through the SupraReg seeding engine; this slice adds no second seeding place. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.
