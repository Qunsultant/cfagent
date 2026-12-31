---
type: hub
hub: opshub
owner: COO-spr9
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2]
links:
  master-entry: ../../index.md
  hubs-overview: README.md
issue: "#8051"
---

# OpsHub — Operations and service-delivery hub (COO-spr9 lane)

Owner lane: COO-spr9 (`lane:coo-spr9`). Hub document, consolidated
2026-12-22 from `docs/agentic-org/platforms-coo.md` (documentation reorganization slice 2,
Qunsultant/cfagent#8051); the original is archived path-mirrored at
`archive/docs/agentic-org/platforms-coo.deprecated.md`. Companion to the fleet
operating plan (`docs/plans/agentic-fleet-operating-plan.md`); this document
holds the COO-spr9 lane's hub substance so the overall plan holds no
lane's work. Capability detail stays in the capability documents;
this document defines the hub and links them. Hubs overview:
[README.md](README.md). Ownership table: [`../suprahub.md`](../suprahub.md) §1.

## Purpose

OpsHub is the operations and service-delivery hub of SupraHub: scheduling today, with execution and serving of stored artifacts as its named capabilities in the hub ownership table. It consumes the shared runtime through gateway and owns no second executor or scheduler.

## Hub substance (consolidated from the lane platform document)

Owner lane: COO-spr9 (`lane:coo-spr9`). Companion to the fleet operating plan
(`docs/plans/agentic-fleet-operating-plan.md`); this doc holds the COO lane's substance so the
overall plan holds no lane's work.

## 1. What SupraHub platform this lane owns

**The Operations platform.** The owned SupraHub capabilities are **SupraTik**
(scheduling — timed and recurring triggers for workflows), **SupraExe**
(broker order execution), **SupraSrv** (the one serve/pull path), **SupraDoc**
(report generation), and **SupraPub** (delivery and publishing)
(`docs/supra/suprahub.md` §1 names OpsHub/COO as their owner; SupraDoc/SupraPub
owner ruling 2026-12-17). TekHub stewards the SupraTik/SupraDoc/SupraPub
runtimes. SupraFlo (workflow execution) is CTO-owned ("Technology platform");
this lane consumes it and does not own it. No other SupraHub platform is owned
by this lane.

| Capability | Doc | Role in this hub |
|---|---|---|
| SupraExe | [`../supraexe.md`](../supraexe.md) | Broker order execution through the approvals gateway, inside SupraPre's limits. The execution half of run-and-deliver. |
| SupraTik | [`../supratik.md`](../supratik.md) | Scheduling only — a dispatcher/gateway for timed and recurring triggers; executes nothing. TekHub stewards its runtime. |
| SupraSrv | [`../suprasrv.md`](../suprasrv.md) | The one serve (pull) path for stored artifacts — signed-URL serving of generated content. |
| SupraDoc | [`../supradoc.md`](../supradoc.md) | Report generation: the one generate path for documents and artifacts. TekHub stewards its runtime. |
| SupraPub | [`../suprapub.md`](../suprapub.md) | Delivery and publishing: the one delivery seam for generated content. TekHub stewards its runtime. |

## 2. Capabilities, runtime, dependencies

**Capabilities:** SupraTik, SupraExe, SupraSrv, SupraDoc, SupraPub (owned),
SupraFlo (consumed — the only executor),
SupraRec (one ledger), SupraReg (one registry), SupraSet (one configuration),
SupraPub (delivery), SupraWho (identity), SupraSec (security).
**Runtime:** SupraFlo R2 (workflow residency) + SupraTik. No DOs for deterministic work.
**Non-SupraHub products:** screener / index-refresh (SupraRes), billing servicing
(SupraSub), payments (SupraPay). All ride SupraFlo/SupraTik and read
SupraRec/SupraReg/SupraSet.
**Common capabilities used:** SupraRec, SupraReg, SupraSet, SupraWho, SupraSec,
SupraPub — the single substrate for runs, bindings, config, identity, security,
delivery.
**Not used, with why:** SupraBox (sandboxing — deterministic delivery needs no
sandbox), SupraSim (simulation — not in delivery scope), SupraKno/SupraAud/SupraSyn
(RSI — separate scope), SupraCap/SupraExe (live capital/execution — not in delivery
scope).

## 3. Areas building / optimizing / retiring

- **Building:** SupraFlo R2 parity (#6783) — A1 + A3 live; B (#6799) and C (#6800)
  not started. Enables: every scheduled job on one engine, one scheduler, one
  ledger, with live per-job proof.
- **Optimizing:** index-list refresh as parameterized feed jobs (PR #7042 merged
  2026-12-02 as `ee5421c31`) — one feed-job implementation pulling different
  datasets. Enables: one implementation for Wikipedia + holdings, externalized
  config, one UX surface.
- **Optimizing:** no-fixed-dates (#7050) — dynamic fixtures in tests, externalized
  dates in code. Enables: tests that never time-bomb again.
- **Retiring:** #5828 partial (PR #7014 merged) — deprecate `runSharded` +
  `createScreenerStepRegistry` in place, because a better capability exists in
  SupraFlo. Enables: one sharding path, one step registry.
- **Retiring:** R1/DO scheduled paths as R2 parity lands — deprecate in place,
  never delete without a successor.

## 4. Gaps and prioritized plan

| # | Gap | Close it | Enables |
|---|-----|----------|---------|
| 1 | #7050 not built — fixed dates still in `screener_cutover_4192` (clock-freeze stopgap on main) | Build the dynamic-fixture fix + repo-wide sweep + guard | Tests that never expire; one date rule, enforced |
| 2 | A2 9 verification pins unlanded (`fix/6797-a2-pipeline-steps`, local-only) | File (strip 12 obsolete gap pins) or abandon — discussion decision 1 | Live proof the screener steps ride R2 |
| 3 | #7042 live iShares fetch proof owed (direct fetch 403 in-seat) | Prove Worker egress with browser-like UA | The holdings path proven live, not just in tests |
| 4 | B (#6799) + C (#6800) not started | Build per discussion decision 4; C inside #3121's consolidation | All scheduled work on R2; goals fire from the consolidated store/tick |
| 5 | A1 residency setting env-only, no management UX | Managed `pipeline.jobResidency` setting in Platform Admin | Operators control residency without code |
| 6 | §15 owed on #6983, #5827, #7143; close-outs owed on #5160, #6258, #6160, #6165, #6180 | Post §15 / close per the brief's decisions 9–10 | No open issue without its completion record |

## 5. Proposed sub-issues under #7048 One-Way (to file, not filed)

#7048 (CPO, "One-Way process: one register, one workflow, one way to build") is
the machine check for "defined once and only once": one register
(`tests/one_way_register.json` + `docs/architecture/enterprise/one-way-register.md`), a census
test that fails the build on a duplicate, workflow wiring, recipes, workerd tests,
drift inventory. Each sub-issue registers one of this platform's canonical
one-ways (canonical location, forbidden alternatives, owning lane, enforcing test):

1. **One-Way: one pipeline dispatch** — `dispatchScheduledPipelineJob` is the only
   dispatch. Value: no second dispatch path can be built; all scheduled work has
   exactly one entry to R2.
2. **One-Way: one feed-job config** — `feedJobConfig` (env > D1 row > file default)
   is the only feed-job configuration. Value: one config source; no second config
   surface to drift.
3. **One-Way: one run ledger** — SupraRec/D1 run ledger is the only run record.
   Value: one run record; no second ledger to reconcile.
4. **One-Way: one outcome catalog** — `src/outcomes/outcomeCatalog.json` is the only
   coded-message source. Value: every user-facing message is catalogued; no
   literal strings.
5. **One-Way: one schedule tick** — SupraTik is the only schedule evaluation.
   Value: one schedule evaluation; no second scheduler.
6. **One-Way: one brand port** — BrandPort is the only brand read path. Value: one
   brand read path; no hardcoded brand strings.

Overall value: without register entries for this platform's one-ways, the census
test cannot catch duplicates in this lane's area. Each entry turns "defined once"
from a convention into a failing build.

## 6. References

- Fleet operating plan: `docs/plans/agentic-fleet-operating-plan.md`
- SupraFlo R2 parity program: #6783 (slices #6796–#6800)
- One-Way process: #7048 (CPO)
- Platform definition: `docs/supra/suprahub.md`; capability owners: `config/brand.json`
