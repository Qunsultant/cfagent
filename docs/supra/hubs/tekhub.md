---
type: hub
hub: tekhub
owner: CTO-mbshr
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2]
links:
  master-entry: ../../index.md
  hubs-overview: README.md
issue: "#8051"
---

# TekHub — Technology and engineering hub (CTO-mbshr lane)

Owner lane: CTO-mbshr (`lane:cto-mbshr`). Hub document, consolidated
2026-12-22 from `docs/agentic-org/platforms-cto.md` (documentation reorganization slice 2,
Qunsultant/cfagent#8051); the original is archived path-mirrored at
`archive/docs/agentic-org/platforms-cto.deprecated.md`. Companion to the fleet
operating plan (`docs/plans/agentic-fleet-operating-plan.md`); this document
holds the CTO-mbshr lane's hub substance so the overall plan holds no
lane's work. Capability detail stays in the capability documents;
this document defines the hub and links them. Hubs overview:
[README.md](README.md). Ownership table: [`../suprahub.md`](../suprahub.md) §1.

## Purpose

TekHub is the technology and engineering hub of SupraHub: the shared runtime every other hub runs on — workflow execution, queues and events, the API and MCP generated gateway operations, delivery, and report generation, with substrate stewardship of the one registry and the one configuration. TekHub also owns SupraOps (delivery automation and the one generation pipeline) and SupraKit (reusable kits/scaffolds generated from capability definitions) — count home [`../suprahub.md`](../suprahub.md) §1, 34 ownable capabilities, TekHub 7.

## Hub substance (consolidated from the lane platform document)

> Landed with the #1024 Phase 2 contract slice (Qunsultant/cfagent#1024) — one Hono adapter + handler contract. Approved by Venus 2026-12-04; this doc rides with that PR.

Owner lane: CTO-mbshr (`lane:cto-mbshr`). Companion to the fleet operating plan
(`docs/plans/agentic-fleet-operating-plan.md`); this doc holds the CTO lane's substance so the
overall plan holds no lane's work.

## 1. What SupraHub platform this lane owns

**The Technology platform.** The owned SupraHub capabilities are **SupraFlo**
(workflow execution — the only executor), **SupraQue** (queues and events),
**SupraVia** (ingress — the API and MCP generated gateway operations), **SupraPub** (delivery and
publishing), and **SupraDoc** (report generation): `config/brand.json` names the
owner **CTO** and the platform **"Technology platform"** for each. This lane also
holds substrate stewardship of **SupraSet** (one configuration), **SupraReg** (one
registry), and **SupraWho** (one execution-context carrier). SupraTik (scheduling)
is COO-owned ("Operations platform", per `brand.json` and the operating plan);
this lane consumes it and does not own it. No other SupraHub platform is owned
by this lane.

## 2. Capabilities, runtime, dependencies

**Capabilities:** SupraFlo (owned — the J-stack, `JobPipelineEngine`, the only
executor), SupraQue (owned), SupraVia (owned — the Hono generated gateway with the schema as
its contract), SupraPub (owned — the one delivery seam), SupraDoc (owned).
SupraSet, SupraReg, SupraWho (substrate stewardship). SupraTik (consumed —
COO-owned), SupraRec (consumed — the one ledger, WisHub/CDO), SupraSec
(consumed — SecHub/CISO), SupraExp (consumed — the UX platform, surfaces
render through it).
**Runtime:** Cloudflare Workers — one Worker per capability, independently
deployed; SupraFlo Workflows residency (R2) for deterministic work; D1 for the
SupraRec ledger. No DOs for deterministic work; DOs for agent turns only.
**Non-SupraHub products:** NextGenTP (the Unified Goal Screener product,
`agent.openaimp.com`), the E*TRADE brokerage provider, Yahoo market-data
complement (columns only, never rows). All ride SupraFlo and read
SupraRec/SupraReg/SupraSet.
**Common capabilities used:** SupraRec, SupraReg, SupraSet, SupraWho, SupraSec,
SupraPub — the single substrate for runs, bindings, config, identity, security,
delivery.
**Not used, with why:** SupraBox (sandboxing — evaluation and research scope,
InvHub/RSIHub), SupraSim (simulation — InvHub), SupraKno/SupraAud/SupraSyn
(RSI — separate scope), SupraCap/SupraExe (live capital and execution — OpsHub/
InvHub, not in delivery scope), SupraTap (data ingestion — WisHub/CDO; this
lane consumes its feeds), SupraPay/SupraSub/SupraRev/SupraSoc/SupraMkt
(commercial — CBO/CFO lanes).

## 3. Areas building / optimizing / retiring

- **Built in this PR:** #1024 P2 contract slice — ONE Hono adapter + handler contract,
  FIRST (Venus 2026-12-04: fully and permanently, no DOs, no fallbacks); then
  the 11 family lanes in her order under the #6439 programme. Enables: every
  API on one adapter, one schema, one docs UI.
- **Building:** #6801 MERGED 2026-12-04 as PR #7179 — Scalar at `/api/docs`,
  Swagger retired. Enables: one docs UI for all platform APIs.
- **Building:** #7058 — retire the Worker `/mcp` inline-after-mint and the DO
  queued executor (unblocked: #6959 closed). Enables: the DO exit for the MCP
  path.
- **Optimizing:** G1 (#7055 merged) — MCP `inputSchema` derived from zod,
  151 hand-written `jsonSchema` literals deleted. Enables: one schema source
  for MCP, no drift.
- **Optimizing:** G2 (#7056 merged) — 29 stock schemas, the route-building
  supraway, the endpoint catalogue 145 → 183. Enables: routes built from zod.
- **Retiring:** the old hand-rolled router (`src/server.ts`) family by family
  as lanes cut over; it retires when the last family moves. The DO async
  executor + `mas_async_jobs` (#7060, last). Swagger retired (#6801).

## 4. Gaps and prioritized plan

| # | Gap | Close it | Enables |
|---|-----|----------|---------|
| 1 | P2 contract slice — the 11 lanes build against it | Closed by this PR: the P2 contract slice lands here | One adapter, one contract for every family |
| 2 | 177 of 183 catalogue entries unschemed ("not yet specified") | Family lanes in Venus's order: Market data → Schedules → Access & identity → Auth → Commercial → Trading → MCP & chat → Saga → Messaging → Privacy → Observability | One schema for all APIs; no manual steps, no drift |
| 3 | G3 pin (#7059) not built — no zero-unspecified guarantee yet | Build last, after the lanes | The build fails on any unschemed route |
| 4 | DO exits not built (#7058, #7060) | Build #7058 after P2, #7060 last | Zero DOs for deterministic work |
| 5 | Live proof owed: #6801 (`/api/docs`), G1 derived catalogue, G2 docs/explorer counts, F1–F3, #6482, #7007, #7012, #6799, #7009 | Prove live from the signed-in browser session | Merged is proven, not just built |
| 6 | Ownership conflict: `docs/supra/suprahub.md` still lists SupraTik under TekHub; `brand.json` + the operating plan assign it to COO | Correct suprahub.md (TekHub table + ownership count) | One ownership record, no contradiction |
| 7 | #7048 register does not exist (`tests/one_way_register.json` + `docs/architecture/enterprise/one-way-register.md` absent) | CPO programme; this lane's one-ways proposed in §5 | "Defined once" becomes a failing build, not a convention |

## 5. Proposed sub-issues under #7048 One-Way (to file, not filed)

#7048 (CPO, "One-Way process: one register, one workflow, one way to build") is
the machine check for "defined once and only once": one register
(`tests/one_way_register.json` + `docs/architecture/enterprise/one-way-register.md`), a census
test that fails the build on a duplicate, workflow wiring, recipes, workerd tests,
drift inventory. Each sub-issue registers one of this platform's canonical
one-ways (canonical location, forbidden alternatives, owning lane, enforcing test):

1. **One-Way: one API adapter** — Hono is the only API adapter. Value: no second
   adapter can be built; every route goes through the one generated gateway.
2. **One-Way: one schema** — zod is the only API/MCP schema source. Value: APIs
   and MCPs are generated from one schema and kept in sync automatically.
3. **One-Way: one docs UI** — Scalar is the only API docs UI. Value: one place
   to read every API.
4. **One-Way: one registry** — SupraReg is the only capability/route registry.
   Value: one identity and one resolution path for every registered thing.
5. **One-Way: one executor** — SupraFlo (the J-stack) is the only executor.
   Value: every job family runs on one engine, one scheduler, one ledger.
6. **One-Way: one MCP derivation** — MCP `inputSchema` is derived from
   `zodSchema` at catalogue build; no hand-written `jsonSchema` literals.
   Value: MCP tools cannot drift from their schemas.
7. **One-Way: one delivery seam** — SupraPub is the only delivery path for run
   outputs. Value: every run's email, Slack, and UI delivery goes through one
   seam.

Overall value: without register entries for this platform's one-ways, the census
test cannot catch duplicates in this lane's area. Each entry turns "defined once"
from a convention into a failing build.

## 6. References

- Fleet operating plan: `docs/plans/agentic-fleet-operating-plan.md`
- Platform definition: `docs/supra/suprahub.md`; capability owners: `config/brand.json`
- Federated model: `docs/supra/hubs/README.md`
- All-APIs-on-Scalar programme: #6439 (programme record); #1024 (implementation)
- One-Way process: #7048 (CPO)
- Scalar re-homing: #6801 (merged as PR #7179)
