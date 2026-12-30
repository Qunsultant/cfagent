---
type: survey
hub: platform
owner: CFO-qunso
status: proposed
version: 1.1.0
date: 2026-12-30
domains: [platform]
capabilities: [SupraHub]
issue: "#7665"
adr: []
---

# Capability Residency Census — File-by-File Home Map (2026-12-30)

One home for the census. The rule it measures against is the
[Capability Residency Guideline](../../guidelines/capability-residency.md)
(CISO-owned, #8121); capability/hub ownership is
`docs/supra/suprahub.md` §1 — this document does not restate counts from
that definition and creates no capability by itself. Owner decisions recorded 2026-12-30 (§3, §6): **SupraPri** (privacy),
**SupraObs** (observability/monitoring), **SupraBrk** (circuit breakers,
separate capability controlling the SupraVia gateway). Names conform to
Supra + three letters. Nothing here is a move already done; creation and
moves start per decision (§6).

## 1. Denominator and headline

Verified on latest main (includes merged #9047 Orchestrator home exit):

| Home | Files | % of `src/` |
|---|---:|---:|
| `src/supra/<capability>/` | 1,438 | 44.0% |
| `src/platforms/` | 2 | 0.1% |
| **Outside capability/hub homes** | **1,827** | **55.9%** |
| **Total `src/`** | **3,267** | 100% |
| **Residency** | **1,440 / 3,267** | **44.1%** |

Not every outside file relocates verbatim: generated artifacts stay in
the generated home, worker entries stay entry-only, and pure consumers
(client shell) stay consumers of generated API/MCP. What must move is
owned logic, config, data adapters, catalogue and operation bodies.
Appendix A nevertheless gives **every one of the 1,827 files** a proposed
home, a business/technical/consumer/generated classification, and the
action — so no file is unaccounted.

Classification totals (Appendix A): business 228, consumer 457, generated 7, technical 1034, unclassified 101.

Inside the capability folders, two exits remain: **doors 153 files
across 32 capabilities** (`src/supra/*/doors/` — resident but deprecated;
generated definitions register in the one SupraVia gateway, doors archive
proof-based; largest SupraSec 32, SupraPub 21, SupraRes 18, SupraTik 15)
and **NLQ 16 files** named across agents/client/config/server/services
plus SupraTik doors/ports — deprecated in favour of Copilot+MCP through
the gateway, capability preserved, not simply removed.

FinHub (CFO): SupraPay 14 + SupraRev 10 + SupraSub 11 = 35 files inside,
shells with doors; 115 finance-named files outside; named residency
35/150 = 23.3%. SupraTik (COO-owned, CFO optimizing): 119 inside
(doors 15, `schedulesHandler` modular extraction still owed), 68
schedule-named outside; named residency 119/187 = 63.6%.

## 2. Business capabilities vs technical capabilities — keep separate

**Business capabilities** own a customer/business outcome, business
rules, and business data: e.g. SupraPay (charging), SupraRes
(screening/research), SupraTik (scheduling), SupraPub (publishing/
delivery), SupraPri (decided: privacy rights, consent, DSAR).
**Technical capabilities** own a platform mechanism reused by business
capabilities and carry no business rule of their own: e.g. SupraVia
(gateway), SupraQue (queueing), SupraSet (config/flags), SupraObs
(decided: observability/monitoring), SupraBrk (decided: circuit breakers controlling SupraVia).

Mixing them is how the current folders went wrong: business lineage
(SupraLin — where a business record came from, for business/audit
purposes) was proposed as the home for technology telemetry (OTel
traces/metrics/logs — how the running system behaves). Those are
different capabilities, different hubs, different consumers. Every
Appendix A row is classified so the split is visible file by file.

## 3. Proposed new capabilities (name suggestions)

| Proposed name | Kind | Hub | Owns | Why existing homes do not fit | Alternatives considered |
|---|---|---|---|---|---|
| **SupraObs** | technical | TekHub / CTO | observability and monitoring: OTel traces/metrics/logs, structured logging, alerting, tenant observability views, resource-usage telemetry mechanism. COBIT MEA (Monitor, Evaluate and Assess), MEA01 performance/conformance monitoring | SupraLin is business lineage; SupraRec is the ledger/record contract; neither runs telemetry pipelines. SupraSig rejected: signals means trading indicators/patterns/strategies on this platform | SupraTel, SupraMon, SupraSig (rejected, trading-signal confusion) |
| **SupraBrk** | technical | TekHub / CTO | circuit breakers as a **separate capability controlling what happens through SupraVia**: breaker state machine (closed/open/half-open), trip/recovery policy, state store, trip alerts, gateway middleware enforcement (§3.1) | SupraVia is the gateway/transport; SupraBrk is the control policy over it — separate capability because it governs every consumer through the gateway, not one domain. SupraTap owns data-provider access, not generic resilience. SupraPre is business risk prevention/kill switches, a different breaker meaning, kept separate | SupraTrp, SupraCut, SupraFlt; Guard/Shield/Fuse/Resil rejected (non-conforming names) |
| **SupraPri** | business | GRCHub / CLO | privacy: DSAR, consent, erasure/export, retention, opt-out/GPC, privacy preferences/modes, reconcile. COBIT MEA03 external-requirements compliance for privacy | SupraSec enforces security policy (who is allowed); privacy rights are a business/regulatory capability with own data and journeys. Trust is a broader future outcome — transparency, provenance, audit, safety, reliability — composed across SupraPri/SupraAud/SupraSec/SupraLin/SupraObs/SupraPre; no SupraTru/TruHub is created, it replaces nothing and moves nothing (§6 D13) | inside SupraSec (rejected: enforcement ≠ rights) |

### 3.1 SupraBrk — circuit breakers controlling SupraVia

SupraBrk is a separate technical capability (TekHub), not a module buried
in SupraVia and not part of SupraTap: it **controls what happens through
the SupraVia gateway**. SupraVia owns transport (one Hono middleware
gateway, generated API+MCP); SupraBrk owns the breaker policy and state
enforced as gateway middleware — one enabling place, inherited by every
generated operation, no per-consumer breaker code.

What it enables: stop calling a failing provider (fail fast), protect
budget/quota, prevent cascade failure, half-open probe and auto-recover,
fallback/cache/degraded mode, durable trip state and trip alerts.

**All consumers through the breaker** (holistic, not only today's callers):

- API operations (generated gateway) and MCP operations/tools
  (Copilot/Autopilot through the gateway, protocol only)
- A2A and all dispatch services
- Broker execution and quotes (SupraExe/SupraTap; broker/provider
  neutrality preserved, `brokerId`/`dataProviderId` independent)
- Payments, billing, credits (FinHub providers, e.g. Stripe/x402)
- Data-provider ingestion (SupraTap market/news/fundamentals)
- Workflows (SupraFlo external steps) and schedules (SupraTik fired
  operations)
- Messaging and publishing (SupraQue/SupraPub email/Slack delivery)
- AI/model, search and retrieval providers (SupraRSI/SupraKno)
- Client server calls (through the gateway; no direct provider calls)
- Webhooks and external integrations/APIs
- Feature-flag evaluation (Flagship fallback, §4 features)
- Observability exporters (SupraObs; breaker prevents exporter cascade)

**Policy in the operation definition**, per operation/provider/tenant:
failure threshold, window, half-open probe, timeout, retry/backoff,
fallback semantics (owned by the consuming capability), budget gate,
breaker key, alert route. SupraObs emits trip metrics/alerts. **SupraPre
stays separate**: business risk limits/kill switches/refusals are not
technical circuit breaking, and conflating them is rejected. The one
domain wrapper today, `marketDataBreakerWrapper`, moves to SupraTap as a
consumer policy; the mechanism moves to SupraBrk.

### 3.2 Naming rule

Capability names are **Supra + three letters** (SupraPri, SupraObs,
SupraBrk, SupraGov). Longer coinages (Fuse, Guard, Shield, Resil, Priv)
do not conform and are not used.

No other new capability is created: SupraGov/SupraTru/TruHub are future potential only (§6 D13). In particular: no SupraTrade
(trading splits across existing SupraRes/SupraExe/SupraCap/SupraTap —
decision D7), no SupraData (SupraTap + SupraRec + capability-owned
adapters), no SupraFlag (SupraSet), no SupraMsg (SupraQue vs SupraPub
boundary, §4), no SupraClient (SupraExp shell + generated surfaces).

## 4. Contested folders — evidence and verdict

- **messaging (15)** — contents are queue transport: CF Queue adapter,
  DLQ store/persist/replay/depth alert, job-pipeline and screener event
  consumers, messaging ports. That is **SupraQue (technical)**, not
  SupraPub. SupraPub publishes/delivers business artefacts (reports,
  notifications) to people/channels; it does not own dead-letter queues.
  Screener event *bodies* belong SupraRes; transport SupraQue.
- **breakers (8)** — generic circuit-breaker decorator, ports, state
  store, trip alert, durable/in-memory adapters, plus one
  `marketDataBreakerWrapper`. Mechanism is provider-neutral resilience:
  **SupraBrk (new technical, separate capability controlling SupraVia
  gateway middleware, §3.1)**. Only the market-data wrapper is a
  SupraTap consumer policy. Putting the mechanism in SupraTap would make
  every non-data consumer depend on the data capability; burying it in
  SupraVia would hide the control policy inside transport.
- **observability (30) + telemetry (17)** — OTel ingestion/backend/
  traces/metrics/logs/alerting/archive, analytics adapter, structured
  logger, resource-usage ports/adapters/rollups. Technology telemetry:
  **SupraObs (new technical, TekHub)** — observability and monitoring,
  COBIT MEA01. Not SupraLin (business lineage). SupraSig rejected:
  signals are trading indicators/patterns/strategies here.
  Resource-usage *metering for billing* splits to SupraSub (FinHub) —
  decision D3. `provenanceTuple` is the one lineage-adjacent file:
  SupraLin/SupraRec decision D3.
- **features (7)** — feature flags: Flagship/env/in-memory adapters,
  flag port, defaults, schedule channel flags. **SupraSet owns flag
  definition/defaults/resolution policy; the provider is an adapter —
  leverage the product, do not build a flag engine.** Operational flags:
  Cloudflare **Flagship** (native Workers binding) through **OpenFeature**
  (CNCF open standard; evaluation code written once, provider swapped by
  configuration) — `cfFlagshipAdapter` already exists. **Amplitude**
  Experiment is flags plus A/B experimentation and product analytics/
  cohorts: use only as an experimentation adapter (SupraExp/CAIO) if
  experimentation analytics are chosen, not for operational flags.
  Flag values owned by the capability they gate (schedule flags →
  SupraTik). No new capability, no SupraFlag.
- **privacy (2, plus privacy-named files in api/config/data/server/
  services)** — DSAR + privacy routes/preferences/modes/reconcile.
  **SupraPri (new business, GRCHub)**; SupraSec keeps enforcement.
- **retrieval (9)** — hybrid retrieval, vector search/memory adapters,
  market-graph population/adapters. Mechanism **SupraKno**; market-graph
  *content* is investment domain (SupraRes) — decision D9.
- **trading (118)** — three businesses in one folder: research/
  screening/options strategies (SupraRes, InvHub), broker execution/
  orders/credentials for Alpaca/E*TRADE/tastytrade (SupraExe, OpsHub;
  credentials via SupraSec/SupraWho), portfolio/account (SupraCap,
  InvHub), data providers (SupraTap), presentation (SupraExp generated),
  channel agents (thin, SupraRSI + SupraPub/SupraVia). No SupraTrade;
  split — decision D7. Broker/provider neutrality (`brokerId` /
  `dataProviderId` independent) is preserved in every target.
- **client (457)** — **SupraExp shell**; feature surfaces generated from
  owning capability definitions (options→SupraRes, chat→SupraVia/
  SupraRSI, schedules→SupraTik, billing→FinHub). Consumer, not owner.
- **data (446)** — capability-owned adapters/ports in each capability
  folder; schema generated from definitions; ledger contract
  **SupraRec**; provider access **SupraTap**. No central data folder —
  decision D5 (table-by-table owner).
- **server routes (116) + api (41) + gateway (7) + mcps (29)** —
  **SupraVia** one Hono middleware gateway, generated API+MCP identical
  names; route bodies move to owning capability operations. The second
  gateway-named folder (`src/gateway/`) consolidates into SupraVia.
- **config (69)** — **SupraSet** resolution mechanism; values in owning
  capability config. **workflows (55)** — **SupraFlo** job specs, domain
  bodies to owners. **actors/agentic (17)** — **SupraRSI**.
  **agents (39)** — thin wrappers only; logic/data/config/doors out.

## 5. Folder summary (outside homes)

| Folder | Files | Proposed home (summary) |
|---|---:|---|
| `src/client/` | 457 | SupraExp shell; surfaces generated from owning definitions |
| `src/data/` | 446 | capability adapters/ports; generated schema; SupraRec ledger; SupraTap providers |
| `src/services/` | 285 | split by owner (FinHub/SupraTik/SupraRes/SupraFlo/SupraVia/SupraSec…) |
| `src/trading/` | 118 | SupraRes / SupraExe / SupraCap / SupraTap / SupraExp split (D7) |
| `src/server/` | 116 | SupraVia gateway; bodies to owners |
| `src/config/` | 69 | SupraSet mechanism; capability values |
| `src/workflows/` | 55 | SupraFlo; domain bodies to owners |
| `src/api/` | 41 | SupraVia generated gateway; legacy v2 exit |
| `src/agents/` | 39 | thin wrappers; logic SupraRSI/SupraVia/FinHub; NLQ→Copilot+MCP |
| `src/observability/` | 30 | SupraObs (NEW technical) |
| `src/mcps/` | 29 | SupraVia generated MCP; client SupraRSI |
| `src/telemetry/` | 17 | SupraObs (NEW); metering split SupraSub (D3) |
| `src/messaging/` | 15 | SupraQue (not SupraPub) |
| `src/actors/` | 10 | SupraRSI |
| `src/(root)/` | 10 | owner per Appendix A row |
| `src/retrieval/` | 9 | SupraKno; market content SupraRes (D9) |
| `src/breakers/` | 8 | SupraBrk (NEW technical); wrapper SupraTap |
| `src/agentic/` | 7 | SupraRSI |
| `src/features/` | 7 | SupraSet feature flags |
| `src/gateway/` | 7 | SupraVia (consolidate second gateway folder) |
| `src/generated/` | 7 | stays generated home |
| `src/patterns/` | 6 | SupraWay catalogue |
| `src/aspects/` | 5 | owning capability / SupraObs cross-cutting |
| `src/shared/` | 5 | nothing — owner per file, archive folder |
| `src/orchestrations/` | 4 | SupraFlo |
| `src/a2a/` | 3 | SupraVia/SupraRSI |
| `src/enrichment/` | 3 | SupraTap/SupraRes |
| `src/payments/` | 3 | SupraPay (FinHub) |
| `src/mlsecops/` | 2 | owner per Appendix A row |
| `src/models/` | 2 | owner per Appendix A row |
| `src/orm/` | 2 | owner per Appendix A row |
| `src/outcomes/` | 2 | owner per Appendix A row |
| `src/privacy/` | 2 | SupraPri (NEW business/GRCHub) |
| `src/events/` | 1 | owner per Appendix A row |
| `src/memory/` | 1 | owner per Appendix A row |
| `src/ports/` | 1 | owner per Appendix A row |
| `src/rsi/` | 1 | owner per Appendix A row |
| `src/runtime/` | 1 | owner per Appendix A row |
| `src/theme/` | 1 | owner per Appendix A row |
| **Total outside** | **1,827** | |

## 6. Decision list — one by one

Each decision is taken separately; a yes on one does not approve moves
under another. Filing/moving starts only on owner direction per decision.

- **D1 SupraObs — DECIDED 2026-12-30**: create technical observability/
  monitoring capability (TekHub), COBIT MEA01. Creation/move order next.
- **D2 SupraBrk — DECIDED 2026-12-30**: create separate technical
  circuit-breaker capability (TekHub) controlling SupraVia gateway
  middleware, all consumers §3.1, SupraPre separate. Creation/move next.
- **D3 Telemetry splits** — resource-usage metering to SupraSub?
  `provenanceTuple` to SupraLin/SupraRec?
- **D4 SupraPri — DECIDED 2026-12-30**: create business privacy
  capability (GRCHub), existing privacy files included; SupraSec keeps
  enforcement. Creation/move order next.
- **D5 Data** — table-by-table owner map for `src/data/` (446) approved
  as the move order (capability adapters, generated schema, SupraRec)?
- **D6 Client** — SupraExp shell + generated surfaces order of migration
  (options/chat/schedules/billing first)?
- **D7 Trading** — split SupraRes/SupraExe/SupraCap/SupraTap as §4, no
  SupraTrade? Portfolio boundary SupraCap vs SupraExe?
- **D8 Messaging** — SupraQue transport / SupraPub publishing boundary
  as §4 confirmed?
- **D9 Retrieval** — SupraKno mechanism / SupraRes market content split?
- **D10 Services** — flat `src/services/` (285) owner split order,
  FinHub first (23.3% residency)?
- **D11 Doors/NLQ** — doors 153→0 and NLQ 16 exit order by capability,
  generated gateway registration first?
- **D12 Unclassified rows** — Appendix A rows marked DECISION: name each
  owner on its issue before any move (guideline rule 1).
- **D13 SupraGov/SupraTru/TruHub — NOT created, future potential only**:
  owner direction 2026-12-30 — do not create SupraGov, SupraTru or
  TruHub; they replace nothing (SecHub and existing hubs stand) and no
  part moves for them. Mentioned here and in SupraHub only as future
  potential: trust/governance as an outcome composed across SupraPri
  (privacy), SupraAud (audit evidence, COBIT MEA02/MEA04), SupraSec
  (security/access), SupraLin (business lineage/provenance), SupraObs
  (technical reliability, MEA01) and SupraPre (risk prevention), to be
  revisited only on owner direction.

## 7. How a move is done (per slice, once decided)

Agreed capabilities and owners: **SupraPri** privacy, GRCHub/CLO;
**SupraObs** observability/monitoring, TekHub/CTO; **SupraBrk** circuit
breakers, TekHub/CTO, separate capability controlling SupraVia gateway
middleware (§3.1). SupraGov/SupraTru/TruHub are not created (§6 D13).

Order of work per capability: **bring files into their homes first,
generating afterwards** — residency and meaningful boundaries first,
then the one full-stack definition generates API/MCP/UI/tests/docs.
Generating over unresident files would cement the wrong homes.

Per slice: one owning capability per PR; **no numbered files ever**
(no `Part1…PartN`, no numbered modules) — meaningful names by
responsibility, boundaries redrawn where a chunk straddles two
responsibilities, not renamed mechanically; consumers rewired same PR
through generated gateway operations; old path exits proof-based
(successor proven and consumed, zero callers both ways, `.deprecated.ts`
superseded-by marker, `archive/` path-mirrored, never deleted);
checks green by name; serial Merge Queue; merged ≠ Docker/live proof.

Documentation per capability, same PR as the code it documents
(doc-sync, one owning capability): capability doc
`docs/supra/<capability>.md`, SupraWay doc
`docs/supra/supraways/<capability>-supraway.md`, design/solution doc
`docs/architecture/solution/<capability>-design.md`, plan entry, and
`docs/supra/suprahub.md` §1 hub/owner registration (counts live there
only, pin-enforced). Definition plan: one definition in the capability
home — identity/owner/hub, operations (schema, permission, service),
data, UI surfaces, security, test invariants — from which the CTO
generation pipeline generates SupraReg catalogue, API, MCP, DB/Zod, UI,
tests and docs stubs behind the one SupraVia gateway; no hand-built
doors, no manual pins, generated tests in SupraOps CI.

## Appendix A — File-by-file home map (1,827 files)

Grouped by current folder. `Home` is the proposed owning capability;
`Kind` separates business / technical / consumer / generated.
Rows marked DECISION have no honest owner from path evidence alone and
must be settled before moving — they are named, not hidden.


### `src/a2a/` (3 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/a2a/index.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/a2a/orchestratorWorkerExecutor.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/a2a/resolution.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |

### `src/actors/` (10 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/actors/actorPorts.ts` | SupraRSI (RSIHub) | technical | move |
| `src/actors/actorSessionStore.ts` | SupraRSI (RSIHub) | technical | move |
| `src/actors/actorTurnRunner.ts` | SupraRSI (RSIHub) | technical | move |
| `src/actors/agentEmailRouting.ts` | SupraRSI (RSIHub) | technical | move |
| `src/actors/capabilityManifest.ts` | SupraRSI (RSIHub) | technical | move |
| `src/actors/cfAgentsAdapter.ts` | SupraRSI (RSIHub) | technical | move |
| `src/actors/createActorPorts.ts` | SupraRSI (RSIHub) | technical | move |
| `src/actors/inMemoryActorAdapter.ts` | SupraRSI (RSIHub) | technical | move |
| `src/actors/thinkAdapter.ts` | SupraRSI (RSIHub) | technical | move |
| `src/actors/thinkPortMapping.ts` | SupraRSI (RSIHub) | technical | move |

### `src/agentic/` (7 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/agentic/capabilityRegistry.ts` | SupraRSI (RSIHub) | technical | move |
| `src/agentic/chainExecutor.ts` | SupraRSI (RSIHub) | technical | move |
| `src/agentic/chainFiring.ts` | SupraRSI (RSIHub) | technical | move |
| `src/agentic/chainGovernance.ts` | SupraRSI (RSIHub) | technical | move |
| `src/agentic/compositionMemory.ts` | SupraRSI (RSIHub) | technical | move |
| `src/agentic/jobSynthesis.ts` | SupraRSI (RSIHub) | technical | move |
| `src/agentic/unitDrivers.ts` | SupraRSI (RSIHub) | technical | move |

### `src/agents/` (39 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/agents/aiSearchDispatch.ts` | SupraKno (WisHub); thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/aiSearchPaths.ts` | SupraKno (WisHub); thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/browserA2aDispatch.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/chatErrorFallback.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/chatPrompt.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/copilotLimitsAnswers.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/copilotTradingMode.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/did.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/judge.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/mas.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/mcpAdapter.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/model.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/model/adapters/openAiCompatibleAdapter.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/model/adapters/workersAiAdapter.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/model/index.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/model/ports/modelPort.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/nlq.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/nlq/execution.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/nlq/formatting.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/nlq/llmPlanning.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/nlq/orderParams.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/nlq/planning.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/nlq/schema.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/nlq/types.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/nlqOptionsStrategy.ts` | SupraRes (InvHub); thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/optionsRuns.ts` | SupraRes (InvHub); thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/payments/a2aDispatch.ts` | FinHub: SupraPay/SupraRev/SupraSub; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/payments/workerExecutor.ts` | FinHub: SupraPay/SupraRev/SupraSub; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/prompts/stockCopilotPrompt.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/queryPorts.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/registry.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/resourceGoals.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/sandboxA2aDispatch.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/scheduledTasksCompletion.ts` | SupraTik (OpsHub); thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/schedulingPort.ts` | SupraTik (OpsHub); thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/screenerAgent.ts` | SupraRes (InvHub); thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/tickerAgentName.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/trading-agent.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |
| `src/agents/trading-trade-workflow.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7; thin wrapper only | technical | extract logic/data/config; agent delegates via gateway |

### `src/api/` (41 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/api/commercialSchemas.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/contractRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/handlerContract.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/handlers/me.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/honoAdapter.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/huntHonoApp.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/ingress.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/ingressSchemas.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/openApiDrift.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/opportunityHuntSchemas.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/requestValidation.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/routeSchemas.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/app.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/domainSchemas.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/openApiFactory.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/platformApp.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/agentsChatRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/dataProvidersRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraTap (WisHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/domainBridge.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/jobsRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/marketDataRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraTap (WisHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/mcpMountRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/messagingSocialRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/opportunityHuntRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/opsRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/platformRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/privacyUserRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraPri (NEW, business/GRCHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/sagaRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/settingsRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/suprafloRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/supralinRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/suprapubRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/suprasetRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/supratapRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/supratikRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraTik (OpsHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/supraviaRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/systemRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/tradingRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/routes/workflowRunDoorRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/v2/schemas.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/api/wsRoutes.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |

### `src/aspects/` (5 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/aspects/analyticsLakeAspect.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/aspects/errorCodes.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/aspects/loggingAspect.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/aspects/nodeAsyncHooks.d.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/aspects/transactionAspect.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |

### `src/breakers/` (8 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/breakers/breakerDecorator.ts` | SupraBrk (NEW, technical/TekHub) resilience | technical | move mechanism; consumers keep own policy config |
| `src/breakers/breakerPorts.ts` | SupraBrk (NEW, technical/TekHub) resilience | technical | move mechanism; consumers keep own policy config |
| `src/breakers/breakerStateStorePorts.ts` | SupraBrk (NEW, technical/TekHub) resilience | technical | move mechanism; consumers keep own policy config |
| `src/breakers/breakerTripAlert.ts` | SupraBrk (NEW, technical/TekHub) resilience | technical | move mechanism; consumers keep own policy config |
| `src/breakers/createBreakerPorts.ts` | SupraBrk (NEW, technical/TekHub) resilience | technical | move mechanism; consumers keep own policy config |
| `src/breakers/durableBreakerAdapter.ts` | SupraBrk (NEW, technical/TekHub) resilience | technical | move mechanism; consumers keep own policy config |
| `src/breakers/inMemoryBreakerAdapter.ts` | SupraBrk (NEW, technical/TekHub) resilience | technical | move mechanism; consumers keep own policy config |
| `src/breakers/marketDataBreakerWrapper.ts` | SupraTap (WisHub) consumer of SupraBrk | technical | wrapper moves SupraTap; breaker mechanism SupraBrk |

### `src/client/` (457 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/client/AccountAdminPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/AccountBindingSelector.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/AccountPanels.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/AccountVersionMoveSection.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ActiveBindingBadge.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/AdminQueueWipePanel.tsx` | SupraExp shell; surface generated from SupraQue (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/AgenticWalletPanel.tsx` | SupraExp shell; surface generated from SupraRSI (RSIHub); thin agent wrapper only in agents/ definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/AgentsPanel.tsx` | SupraExp shell; surface generated from SupraRSI (RSIHub); thin agent wrapper only in agents/ definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/AlpacaSignInCard.tsx` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/AmazonAdUnit.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ApprovedFreeQuotaSection.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/AssociatesAdCard.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/AsyncJobResultViewer.tsx` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/AsyncJobsPanel.tsx` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/AuditVaultPage.tsx` | SupraExp shell; surface generated from SupraPre/SupraAud (GRCHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/BillingPolicySection.tsx` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/BillingServicingPanel.tsx` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/BootToast.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/BootstrapProposalsPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/BrokerDynamicMenu.tsx` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/BrokerPanel.tsx` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/BrokerSurfaceGate.tsx` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/CalibrationDashboard.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/CancelAllControl.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/CapabilityMapView.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ChannelsAdminPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/Chat.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/CheckoutPanel.tsx` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/DataHubHome.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/DataLifecyclePanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/DataProvidersPanel.tsx` | SupraExp shell; surface generated from SupraTap (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/DelegationContractPreview.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/DlqPanel.tsx` | SupraExp shell; surface generated from SupraQue (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/DocsAndReportsPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/DownloadsPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/EnrichmentDashboard.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/EquityHub.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ErrorBoundary.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/FeedJobConfigSection.tsx` | SupraExp shell; surface generated from SupraTap (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/FirstRunGate.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/FirstRunScreen.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/FreeAccessGrantSection.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/FreeRunAllowanceSection.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/GoalScreenPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/GoogleAdUnit.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/HouseAdCard.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/IaaaAdminPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/IdpProfileConfigPanel.tsx` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/InlineAccountBindingSelector.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/IvHistoryPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/JobsPanel.tsx` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/LedgerPanel.tsx` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/LlmOptionsIdeasPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/LoggedInUsersPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/MarketDataResearchHub.tsx` | SupraExp shell; surface generated from SupraTap (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/MarketingHubHome.tsx` | SupraExp shell; surface generated from BizHub: SupraSoc/SupraMkt/SupraSku definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/McpApiExplorer.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/MemoryBrowser.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/MorningDigest.tsx` | SupraExp shell; surface generated from SupraPub (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/NavAdminConfigPanel.tsx` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/NavSettingsPage.tsx` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/NotificationPreferencesPanel.tsx` | SupraExp shell; surface generated from SupraPub (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ObservabilityHome.tsx` | SupraExp shell; surface generated from SupraObs (NEW, technical/TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/OfferRulesSection.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/OmnichannelPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/OodaResearchPage.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/OpportunityHuntChart.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/OpportunityHuntPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/OpportunityHuntReportView.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/OptionsCriteriaPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/OptionsHub.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/OptionsResearchPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/OptionsScreenerPage.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/OrderTicketPanel.tsx` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/OtelArchivePanel.tsx` | SupraExp shell; surface generated from SupraObs (NEW, technical/TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/OtelConfigPanel.tsx` | SupraExp shell; surface generated from SupraObs (NEW, technical/TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/PatternsPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/PaymentWorkflowAssurance.tsx` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/PaymentsPage.tsx` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/PdpPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/PendingReviewQueue.tsx` | SupraExp shell; surface generated from SupraQue (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/PepPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/PipPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/PipelinePolicyPanel.tsx` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/PlanCompare.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/PlanStripePriceSection.tsx` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/PlatformAdminPage.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/PlatformAdminPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/PolicyProposalsPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/PortfolioPanel.tsx` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/PortfolioRiskPanel.tsx` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/PresetsPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/PriceCatalogueSection.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ProductCatalogPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ProductHub.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ProductsSection.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ProfileSection.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ProviderConnectivityDashboard.tsx` | SupraExp shell; surface generated from SupraTap (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/PublicTokenCard.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/QueuesPage.tsx` | SupraExp shell; surface generated from SupraQue (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/QuotaPolicyPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ReferralCodesSection.tsx` | SupraExp shell; surface generated from BizHub: SupraSoc/SupraMkt/SupraSku definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ReferralCreditRulesSection.tsx` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ReferralTrialSection.tsx` | SupraExp shell; surface generated from BizHub: SupraSoc/SupraMkt/SupraSku definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/RefundFlowSection.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/RefundPolicySection.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/RegeneratePdfButton.tsx` | SupraExp shell; surface generated from SupraDoc (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ReportLinkRow.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ReportsPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ResearchReportActions.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/RiskAnalysisPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/RoleGrantsPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/RunDetailView.tsx` | SupraExp shell; surface generated from SupraRSI (RSIHub); thin agent wrapper only in agents/ definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ScannerPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ScheduleAuditTrailPanel.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ScheduleChannelFlagsPanel.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ScheduleControlsPanel.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ScheduleCreatePanel.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ScheduleQueueView.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ScheduleTriggerPanel.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ScheduledGoalsPanel.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ScheduledOptionsManager.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/SchedulesHome.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/SchedulesPanel.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ScreenerPresetManager.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ScreenersHub.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ScreeningOutcomesPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ScreeningReviewPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/SecurityHubHome.tsx` | SupraExp shell; surface generated from SupraSec/SupraWho (SecHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/ServiceUserSection.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/SettingsMenu.tsx` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/SetupCatalogPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/SloPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/StartupGateSettingsPanel.tsx` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/StockCopilotPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/StockCopilotVoiceControl.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/StockCriteriaPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/StoreOperatorsPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/StrategyReviewPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/SubscriptionGrantSection.tsx` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/SupraPubGeneratedSurface.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/TabHoverItem.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/TenantAdminPanel.tsx` | SupraExp shell; surface generated from SupraSec/SupraWho (SecHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/TopUpLimitsSection.tsx` | SupraExp shell; surface generated from SupraPre/SupraAud (GRCHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/TrackRecordPanel.tsx` | SupraExp shell; surface generated from SupraRec (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/TradeExecutionPreview.tsx` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/TradeHub.tsx` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/TradingApprovalsQueue.tsx` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/UnlimitedFreeGrantSection.tsx` | SupraExp shell; surface generated from SupraPre/SupraAud (GRCHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/UpgradeOffer.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/UsageBillingSection.tsx` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/UserAdminPanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/VoicePanel.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/WorkflowCatalogPage.tsx` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/WorkflowCatalogPanel.tsx` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/WorkflowDefinitionFlow.tsx` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/WorkflowJobsPanel.tsx` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/WorkflowRunsPanel.tsx` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/WorkflowsHub.tsx` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/accountApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/accountBindingStore.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/accountPanels.css` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ad-display.config.json` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/adBannerConfig.ts` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/adBeacons.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/adminQueueApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/adsense.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/agenticWalletApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/agenticWalletPanel.css` | SupraExp shell; surface generated from SupraRSI (RSIHub); thin agent wrapper only in agents/ definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/apiFetch.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/approvedFreeQuotaApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/aps.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/associates.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/autoRefresh.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/billingPolicyApi.ts` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/bootstrapProposalsApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/branding.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/brokerEndpoints.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/brokerEnvironment.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/brokerOptions.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/brokerPortfolio.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/brokerSectionNav.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/channelAdminApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/AgentChatTabContent.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/ChatComposerVoiceControl.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/MarkdownContent.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/OptionsStrategyCard.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/chat/ReasoningView.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/SchedulerCopilotSurface.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/chat/ToolResultView.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/bindingBridge.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/copilotRegistry.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/optionsCard.css` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/chat/renderInlineFormatted.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/tabs/AdsTab.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/tabs/EndpointsTab.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/tabs/ReferralsTab.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/tabs/ResearchIdeasBrowser.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/tabs/ResearchRunDetail.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/tabs/ResearchTrackRecord.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/tabs/RevenueTab.tsx` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/chat/types.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/chat/workerChatClient.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/clientLogger.ts` | SupraExp shell; surface generated from SupraObs (NEW, technical/TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/commercialApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/AskAgentWidget.tsx` | SupraExp shell; surface generated from SupraRSI (RSIHub); thin agent wrapper only in agents/ definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/components/AuditEventCard.tsx` | SupraExp shell; surface generated from SupraPre/SupraAud (GRCHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/components/AutopilotControlCenter.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/CapabilityNavBar.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/LeftNavBar.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/MarketStatusPill.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/MarketTickerTape.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/NavigationMenu.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/PartnerDealsModal.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/RunDetailsModal.tsx` | SupraExp shell; surface generated from SupraRSI (RSIHub); thin agent wrapper only in agents/ definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/components/StockSearchBar.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/components/UniversalChart.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/UnknownView.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/ActionBar.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/ActionButton.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Badge.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Button.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Card.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/CardHeader.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Checkbox.tsx` | SupraExp shell; surface generated from SupraBox (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/components/ui/ContextStrip.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/DetailCard.tsx` | SupraExp shell; surface generated from SupraRSI (RSIHub); thin agent wrapper only in agents/ definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/components/ui/Disclosure.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Drawer.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/EmptyState.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Field.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/FileInput.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Flex.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Grid.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/KpiRibbon.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Menu.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Modal.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Notice.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/PageShell.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/PageTemplate.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/PillGroup.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Popover.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/QueueFeed.tsx` | SupraExp shell; surface generated from SupraTap (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/components/ui/SegmentedControl.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Select.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Skeleton.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/SkipLink.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/SmallHeader.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Spinner.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Stack.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/SummaryCard.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Table.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Tabs.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/TextInput.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/Toast.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/WorkCard.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/WorkspaceGrid.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/anchorPosition.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/components/ui/index.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/layout.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/primitives.css` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/components/ui/segmentedNavigation.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/confirmationCard.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/copilotChannelsApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ctrlKIndex.generated.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/dataHubView.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/dataProvidersApi.ts` | SupraExp shell; surface generated from SupraTap (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/deepLinks.generated.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/deepLinks.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/delegationContract.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/designTokens.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/discoveryApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/docsAndReports.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/executionCard.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/feature-flag-classes.json` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/featureFlagClasses.ts` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/featureFlags.tsx` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/feedJobConfigApi.ts` | SupraExp shell; surface generated from SupraTap (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/firstRunApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/firstRunBrokerStep.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/formatters.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/iaaaAdminApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/iaaaAdminSections.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/iaaaEndpointCatalog.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/identityDisplay.tsx` | SupraExp shell; surface generated from SupraSec/SupraWho (SecHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/idpProfileAdminApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/jobsApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/landing.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/ledgerTable.ts` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/loggedInUsersApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/main.tsx` | SupraExp shell; surface generated from SupraRSI (RSIHub); thin agent wrapper only in agents/ definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/marketClock.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/marketingHubView.ts` | SupraExp shell; surface generated from BizHub: SupraSoc/SupraMkt/SupraSku definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/mcpCatalog.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/memoryApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/navAdminApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/navConfig.ts` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/navPresets.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/navPresetsApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/navSettingsView.ts` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/observabilityView.ts` | SupraExp shell; surface generated from SupraObs (NEW, technical/TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/opportunityHuntReportModel.ts` | SupraExp shell; surface generated from SupraRSI (RSIHub); thin agent wrapper only in agents/ definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/opportunityHuntView.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/options/AutonomousOptionsRuns.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/ConfidenceMethodBreakdown.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/DiscoveryRunsPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/EtapiConfigModal.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/LlmOptionsIdeasPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/LlmStrategyEvalModal.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/OptionsDataDownloadDropdown.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/OptionsResearchHost.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/OptionsResearchPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/RawContractsScreener.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/ResearchRunsPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/RiskAnalysisModal.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/ScheduledOptionsRunForm.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/ScreeningActivityPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/StrategyDiscoveryPanel.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/StrategyLibraryModal.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/ThreeWayComparison.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/blackScholes.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/confidenceMethod.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/cronTime.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/flows/FlowFiltersSidebar.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/flows/FlowSummaryDualBars.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/flows/FlowTradeDetailModal.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/flows/OptionsFlowsHub.tsx` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/flows/index.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/flows/newsSentimentDisplay.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/flows/optionsFlows.css` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/index.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/optionsResearch.css` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/researchStageElapsed.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/researchSurface.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/riskAnalysis.css` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/riskManagementEngine.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/serverDiscovery.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/strategyDiscovery.css` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/options/strategyDiscoveryEngine.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/optionsLatestShared.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/optionsResearch.css` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/orderPreviewCard.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/otelArchiveApi.ts` | SupraExp shell; surface generated from SupraObs (NEW, technical/TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/otelConfigApi.ts` | SupraExp shell; surface generated from SupraObs (NEW, technical/TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/otelSloApi.ts` | SupraExp shell; surface generated from SupraObs (NEW, technical/TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/paidScreenSubmit.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/patternApplyHandoff.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/pdpApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/pepApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/persona.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/pipApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/pipelinePolicyApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/platformAdminConfig.ts` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/platformContextNav.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/platformContextStore.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/policyProposalsApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/polling.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/pollingConfig.ts` | SupraExp shell; surface generated from SupraSet (TekHub substrate) + owning capability config definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/portfolioRiskApi.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/portfolioRiskPanel.css` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/priceCatalogueApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/profileApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/quotaPolicyApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/quotes/quotesService.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/quotes/symbolSetResolver.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/quotes/symbolSets.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/quotes/tickerVisibility.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/quotes/useMarketQuotes.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/referralRulesApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/referralTrialApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/refundFlowApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/refundPolicyApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/replayReport.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/reports.css` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/researchReports.css` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/restCatalogGenerator.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/restEndpointOverlay.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/restEndpointsData.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/roleGrantsApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/router.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/routes.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/runDetails.ts` | SupraExp shell; surface generated from SupraRSI (RSIHub); thin agent wrapper only in agents/ definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/runLedgerAutopilotOutcomes.ts` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/runLedgerOptionsRuns.ts` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/runLedgerReportRuns.ts` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scannerApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/scannerPanel.css` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/scheduledOptions.css` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/AuditTrailSection.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/CadenceFields.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/CadenceModal.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/ConfirmModal.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/DiscoveryFormSections.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/LatestRunsSection.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/LiveResultPreview.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/NotificationFields.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/QuickCreateModal.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/RunTargetFields.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/ScheduleCard.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/ScheduleDetailModal.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/ScheduleFormModal.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/SchedulesSection.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/ThesisRiskFields.tsx` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/discoveryRequests.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/format.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/index.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/noView.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/payloadBuilders.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/profileDerived.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/quickCreate.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/scheduleDetail.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/scheduleEdit.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/systemJobs.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/scheduledOptionsManager/types.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/schedulesHomeView.ts` | SupraExp shell; surface generated from SupraTik (OpsHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/screeningAdapters.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/search/SearchHub.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/search/searchTabTypes.ts` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/search/tabs/AiSearchAgentTab.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/search/tabs/CorpusTab.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/search/tabs/KnowledgeTab.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/search/tabs/MemorySearchTab.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/search/tabs/NlqSearchTab.tsx` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/search/tabs/SearchAgentTab.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/search/tabs/SearchMasTab.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/search/tabs/SemanticSearchTab.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/search/tabs/ToolSearchTab.tsx` | SupraExp shell; surface generated from SupraKno (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/securityHubView.ts` | SupraExp shell; surface generated from SupraSec/SupraWho (SecHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/serviceUserApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/stockCopilotApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/stockCopilotPanel.css` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/styles.css` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/suprapubApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/tenantAdminApi.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/tenantProviders.ts` | SupraExp shell; surface generated from SupraTap (WisHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/theme.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/tokens.css` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/tradeExecutionPreviewModel.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/trading/LiveModeSwitchDialog.tsx` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/trading/liveMode.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/trading/orderPreviewBody.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/trading/strategyAutobuild.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/trading/tradeOrderContext.ts` | SupraExp shell; surface generated from SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/typography.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/usageBillingApi.ts` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/usePolling.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/useUrlSyncedTabs.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/v2/apiClient.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/v2/operationClient.generated.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/viewResolution.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/vocabularyOptions.ts` | SupraExp shell; surface generated from SupraRes (InvHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/voiceBackend.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/voiceDeskClient.ts` | SupraExp (ExpHub) shell | consumer | stay as shell/consumer of generated API/MCP; owned logic moves out |
| `src/client/workflowRunSort.ts` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/workflowsFaqData.ts` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/workflowsHub.css` | SupraExp shell; surface generated from SupraFlo (TekHub) definition | consumer | generate UI from owning definition; shell stays SupraExp |
| `src/client/x402Pay.ts` | SupraExp shell; surface generated from FinHub: SupraPay/SupraRev/SupraSub definition | consumer | generate UI from owning definition; shell stays SupraExp |

### `src/config/` (69 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/config/accountBindings.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/adsRevenueModes.ts` | SupraSet (TekHub) resolution; values: FinHub: SupraPay/SupraRev/SupraSub | technical | split mechanism vs capability-owned values |
| `src/config/agentDb.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/agenticPaymentsModes.ts` | SupraSet (TekHub) resolution; values: FinHub: SupraPay/SupraRev/SupraSub | technical | split mechanism vs capability-owned values |
| `src/config/analyticsLakeConfig.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/apiIngressModes.ts` | SupraSet (TekHub) resolution; values: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | split mechanism vs capability-owned values |
| `src/config/auditPlatform.ts` | SupraSet (TekHub) resolution; values: SupraPre/SupraAud (GRCHub) | technical | split mechanism vs capability-owned values |
| `src/config/brand.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/brokerRegistry.ts` | SupraSet (TekHub) resolution; values: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | split mechanism vs capability-owned values |
| `src/config/chatNlqModes.ts` | SupraSet (TekHub) resolution; values: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | split mechanism vs capability-owned values |
| `src/config/cloudflareBrowserMiscModes.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/commercialDefaults.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/cronV2.ts` | SupraSet (TekHub) resolution; values: SupraTik (OpsHub) | technical | split mechanism vs capability-owned values |
| `src/config/curatedStockUniverse.json` | SupraSet (TekHub) resolution; values: SupraRes (InvHub) | technical | split mechanism vs capability-owned values |
| `src/config/curatedStockUniverse.ts` | SupraSet (TekHub) resolution; values: SupraRes (InvHub) | technical | split mechanism vs capability-owned values |
| `src/config/defaultUniverse.ts` | SupraSet (TekHub) resolution; values: SupraRes (InvHub) | technical | split mechanism vs capability-owned values |
| `src/config/demoMode.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/discoveryRankingModes.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/dlqDepthAlert.ts` | SupraSet (TekHub) resolution; values: SupraQue (TekHub) | technical | split mechanism vs capability-owned values |
| `src/config/emailAllowedDomains.ts` | SupraSet (TekHub) resolution; values: SupraPub (OpsHub) | technical | split mechanism vs capability-owned values |
| `src/config/envBindings.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/environment.config.json` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/environment.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/etapiConfig.ts` | SupraSet (TekHub) resolution; values: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | split mechanism vs capability-owned values |
| `src/config/etradeModes.ts` | SupraSet (TekHub) resolution; values: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | split mechanism vs capability-owned values |
| `src/config/featureFlags.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/genesisConfig.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/goalChainModes.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/ibkr.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/idpProfile.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/inMemoryProcessingMode.ts` | SupraSet (TekHub) resolution; values: SupraKno (WisHub) | technical | split mechanism vs capability-owned values |
| `src/config/knowledgeMemoryModes.ts` | SupraSet (TekHub) resolution; values: SupraKno (WisHub) | technical | split mechanism vs capability-owned values |
| `src/config/legacyOnStartLegs.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/lifecycleDefaults.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/marketDataModes.ts` | SupraSet (TekHub) resolution; values: SupraTap (WisHub) | technical | split mechanism vs capability-owned values |
| `src/config/modeSwitch.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/newsSentiment.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/nlqModes.ts` | SupraSet (TekHub) resolution; values: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | split mechanism vs capability-owned values |
| `src/config/opportunityHuntLevels.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/orderCapabilities.ts` | SupraSet (TekHub) resolution; values: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | split mechanism vs capability-owned values |
| `src/config/otelConfigPort.ts` | SupraSet (TekHub) resolution; values: SupraObs (NEW, technical/TekHub) | technical | split mechanism vs capability-owned values |
| `src/config/otelModes.ts` | SupraSet (TekHub) resolution; values: SupraObs (NEW, technical/TekHub) | technical | split mechanism vs capability-owned values |
| `src/config/paymentsFlowModes.ts` | SupraSet (TekHub) resolution; values: FinHub: SupraPay/SupraRev/SupraSub | technical | split mechanism vs capability-owned values |
| `src/config/platformContext.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/platformId.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/portfolioRepairModes.ts` | SupraSet (TekHub) resolution; values: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | split mechanism vs capability-owned values |
| `src/config/privacyModes.ts` | SupraSet (TekHub) resolution; values: SupraPri (NEW, business/GRCHub) | technical | split mechanism vs capability-owned values |
| `src/config/profileLimits.ts` | SupraSet (TekHub) resolution; values: SupraPre/SupraAud (GRCHub) | technical | split mechanism vs capability-owned values |
| `src/config/publicData.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/quoteModes.ts` | SupraSet (TekHub) resolution; values: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | split mechanism vs capability-owned values |
| `src/config/researchJobConfig.ts` | SupraSet (TekHub) resolution; values: SupraFlo (TekHub) | technical | split mechanism vs capability-owned values |
| `src/config/researchRules.ts` | SupraSet (TekHub) resolution; values: SupraKno (WisHub) | technical | split mechanism vs capability-owned values |
| `src/config/researchStageTypes.ts` | SupraSet (TekHub) resolution; values: SupraKno (WisHub) | technical | split mechanism vs capability-owned values |
| `src/config/restTwinsModes.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/schemaMigrationModes.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/screenerEventsQueue.ts` | SupraSet (TekHub) resolution; values: SupraRes (InvHub) | technical | split mechanism vs capability-owned values |
| `src/config/screenerModes.ts` | SupraSet (TekHub) resolution; values: SupraRes (InvHub) | technical | split mechanism vs capability-owned values |
| `src/config/sechubModes.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/sloThresholds.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/socialRewardLimits.ts` | SupraSet (TekHub) resolution; values: SupraPre/SupraAud (GRCHub) | technical | split mechanism vs capability-owned values |
| `src/config/startupGateConfig.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/stuckRunAlert.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/tastytrade.ts` | SupraSet (TekHub) resolution; values: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | split mechanism vs capability-owned values |
| `src/config/tenantDefaults.ts` | SupraSet (TekHub) resolution; values: SupraSec/SupraWho (SecHub) | technical | split mechanism vs capability-owned values |
| `src/config/tradesInMemoryMode.ts` | SupraSet (TekHub) resolution; values: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | split mechanism vs capability-owned values |
| `src/config/tradingAgentConfig.ts` | SupraSet (TekHub) resolution; values: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | split mechanism vs capability-owned values |
| `src/config/turnStepTimeout.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/universalModes.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |
| `src/config/v2Config.ts` | SupraSet (TekHub) resolution; values: SupraSet (TekHub substrate) + owning capability config | technical | split mechanism vs capability-owned values |

### `src/(root)/` (10 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/containerWorkerEntry.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ | technical | move to owning capability folder; consumers via generated gateway |

### `src/data/` (446 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/data/adaptationAuditPorts.ts` | SupraPre/SupraAud (GRCHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/analyticsLakePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/analyzedDatasetPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/asyncEventLogPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/asyncJobPorts.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/auditReportPorts.ts` | SupraPre/SupraAud (GRCHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/auditReportProjection.ts` | SupraPre/SupraAud (GRCHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/auditReportRoute.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/basinLakeAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/billingCustomerPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/billingPolicyPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/billingServicing.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/bucketPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/buildDataProviderPorts.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/buildMarketplacePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/cancelPreviewPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/cfpayChannelPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/challengerPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/cleanDatabase.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/commercialPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/commercialUrlCatalog.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/comparisonLedgerPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createAccountBindingPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createAnalyticsLakePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createAnalyzedDatasetPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createAsyncJobPorts.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createAuditReportPorts.ts` | SupraPre/SupraAud (GRCHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createAutopilotPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createBillingCustomerPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createBillingPolicyPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createBreakerStateStorePorts.ts` | SupraBrk (NEW, technical/TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createCfpayChannelPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createCommercialPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createD1DoExitPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createDeadLetterStorePorts.ts` | SupraQue (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createEnrichedDatasetPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createFleetRegistryPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createFreeRunCounterPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createGeneratedDatasetPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createGovernancePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createJobPipelinePorts.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createJobRunRecordPorts.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createJournalPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createLifecyclePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createMarketplacePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createMeshEvalPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createMeshProposalPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createMeshTracePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createNativeLedgerPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createNavAdminConfigPorts.ts` | SupraSet (TekHub substrate) + owning capability config adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createNavPresetPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createOfferSuppressionPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createOnboardingPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createOptionsDiscoveryPorts.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createOrchestratorTablePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createOrmFamilyPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createOrmPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createPriceCataloguePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createProductBundlePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createProductPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createProofRedemptionPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createProposalLedgerPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createProviderCapturePorts.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createProviderConfigPorts.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createQuoteSourcePorts.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createReferralCodePorts.ts` | BizHub: SupraSoc/SupraMkt/SupraSku adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createRefundPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createReportConfirmationPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createResearchStoreD1Ports.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createResearchStorePorts.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createResearchTaskLedger.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createResourceRollupPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createRetentionPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createRunLedgerPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createRunRegistryPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createRunsPackPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createScreenRunLockPorts.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createSettingsPorts.ts` | SupraSet (TekHub substrate) + owning capability config adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createShardJobPorts.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createStockCopilotStorePorts.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createStrategyClusterPorts.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createSubscriptionPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createSynthesizedSourcePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createTenantChannelPorts.ts` | SupraSec/SupraWho (SecHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createTenantDirectoryPorts.ts` | SupraSec/SupraWho (SecHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createTopUpPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createTraceRecordPorts.ts` | SupraRec (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createTradePorts.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createUsageEventMirrorPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/createWorkItemEventPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1AccountBindingAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1AnalyzedDatasetAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1AsyncJobAdapter.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1AuditReportAdapter.ts` | SupraPre/SupraAud (GRCHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1AutopilotStateAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1BatchRunner.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1BillingCustomerAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1BillingPolicyAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1BreakerStateStoreAdapter.ts` | SupraBrk (NEW, technical/TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1CfpayChannelAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ClaimAdapter.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1CommercialAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1DataLifecycleAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1DeadLetterStoreAdapter.ts` | SupraQue (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1DiscoveryAlertAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1DiscoveryRunAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1DiscoverySetupAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1EnrichedDatasetAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1EventLogReaderAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1FeedSnapshotAdapter.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1FleetRegistryAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ForeignKeys.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1FreeRunCounterAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1GeneratedDatasetAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1GovernanceAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1IndexListAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1IvHistoryAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1JobPipelineAdapter.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1JobRunRecordAdapter.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1JobStageEventAdapter.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1JournalAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1LifecycleAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1MailSuppressionAdapter.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1MarketplaceAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1McpStore.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1MemoryAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1MeshEvalAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1MeshProposalAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1MeshTraceAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1MessageAdapter.ts` | SupraQue (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1NativeLedgerAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1NavAdminConfigAdapter.ts` | SupraSet (TekHub substrate) + owning capability config adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1NavPresetAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1OfferSuppressionAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1OnboardingAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1OptionsChainCacheAdapter.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1PolicyVerdictAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1PriceCatalogueAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1PrivacyPreferencesAdapter.ts` | SupraPri (NEW, business/GRCHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ProductAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ProductBundleAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1PromotionsAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ProofRedemptionAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ProposalLedgerAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ProposalsAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ProviderCaptureAdapter.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ProviderConfigAdapter.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1QueryLogger.ts` | SupraObs (NEW, technical/TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1QuoteSourceAdapter.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ReceiptAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ReferralCodeAdapter.ts` | BizHub: SupraSoc/SupraMkt/SupraSku adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1RefundAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ReportConfirmationAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1RepositoryAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ResearchStoreAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ResearchTaskLedgerAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ResourceRollupAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ResourceUsageAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1RetentionAdapters.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1RetryPolicy.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1RunLedgerAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1RunsPackAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ScanRunAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ScreenerPresetsAdapter.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ScreenerTaskStoreAdapter.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ScreeningActivity.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ShardJobAdapter.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1StockCopilotActivityAdapter.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1SubscriptionAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1SynthesizedSourceAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1TenantChannelAdapter.ts` | SupraSec/SupraWho (SecHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1TenantDirectoryAdapter.ts` | SupraSec/SupraWho (SecHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1TopUpAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1TraceRecordAdapter.ts` | SupraRec (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1TradeAdapter.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1TransactionLedgerAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1UsageEventMirrorAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1ValueSize.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1WatchlistAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1WorkItemEventAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/d1WorkerApiQueryAdapter.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/dataProviderPortsProvider.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/ddl/README.md` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/ddl/d1/bookkeeping.sql` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/ddl/d1/recreate_seeds.sql` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/ddl/do/do_framework_indexes.sql` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/ddl/do/do_legacy_compat.sql` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/deliveryDatasetPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/discoveryAlertPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/discoveryRunPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/discoverySetupPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/doSchemaMarker.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/doSchemaMigrations.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/doSqliteResearchTaskStore.deprecated.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/drizzleSchema.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/drizzleSchemas.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/enrichedDatasetPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/ensureTenantParent.ts` | SupraSec/SupraWho (SecHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/evaluations/v1/cases.json` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/evaluations/v1/manifest.json` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/evaluations/v2/cases.json` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/evaluations/v2/manifest.json` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/eventLogPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/externalDdl.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/feedSnapshotPayload.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/feedSnapshotPorts.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/fleetRegistryPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/frameworkQueueIndexSchema.ts` | SupraQue (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/freeRunCounterPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/generatedDatasetPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/goalScenarioPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/governancePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/governedHalt.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryAdaptationAuditAdapter.ts` | SupraPre/SupraAud (GRCHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryAnalyticsLakeAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryAnalyzedDatasetAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryAsyncJobAdapter.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryAuditReportAdapter.ts` | SupraPre/SupraAud (GRCHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryBillingCustomerAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryBillingPolicyAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryBreakerStateStoreAdapter.ts` | SupraBrk (NEW, technical/TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryCfpayChannelAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryChallengerAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryCommercialAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryComparisonLedgerAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryDeadLetterStoreAdapter.ts` | SupraQue (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryDeliveryDatasetAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryDiscoveryAlertAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryDiscoveryRunAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryDiscoverySetupAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryEnrichedDatasetAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryFeedSnapshotAdapter.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryFleetRegistryAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryFreeRunCounterAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryGeneratedDatasetAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryGoalScenarioAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryGovernanceAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryIndexListAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryIvHistoryAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryJobOutcomeAdapter.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryJobPipelineAdapter.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryJobRunRecordAdapter.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryJobStageEventAdapter.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryJournalAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryLifecycleAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryMarketplaceAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryMeshEvalAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryMeshProposalAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryMeshTraceAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryNativeLedgerAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryNavAdminConfigAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryNavPresetAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryOfferSuppressionAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryOnboardingAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryOrchestratorTableAdapters.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryOrmAdapters.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryOutcomeTrackingAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryPriceCatalogueAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryProductAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryProductBundleAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryProofRedemptionAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryProposalLedgerAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryProviderCaptureAdapter.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryProviderConfigAdapter.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryQuoteSourceAdapter.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryReferralCodeAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryRefundAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryResearchStoreAdapters.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryResearchTaskLedgerAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryReselectionAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryResourceRollupAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryRunRegistryAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryRunsPackAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryScanRunAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryScreenRunLockAdapter.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryScreenerTaskStoreAdapter.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryScreeningActivityAdapter.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryShardJobAdapter.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryStockCopilotStoreAdapter.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryStockCopilotSurfaceAdapter.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryStrategyPolicyAdapter.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryStrategyProfileAdapter.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryStrategyReviewAdapter.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryStrategyWeightsAdapter.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemorySubscriptionAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryTenantChannelAdapter.ts` | SupraSec/SupraWho (SecHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryTenantDirectoryAdapter.ts` | SupraSec/SupraWho (SecHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryTopUpAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryTraceRecordAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryTradeAdapter.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/inMemoryWorkItemEventAdapter.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/indexListPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/ivHistoryPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/jobOutcomePorts.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/jobPipelinePorts.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/jobPipelineStageCheckpoint.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/jobRunRecordIndexSchema.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/jobRunRecordPorts.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/jobStageEventPorts.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/journalPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/ladderStatePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/layeredJobDefinitionStore.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/learningsStorePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/lifecyclePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/mainnetGate.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/marketplacePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/masRetentionIndexSchema.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/memoryPorts.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/meshEvalPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/meshProposalPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/meshTracePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/meshTraceRoute.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/messagePorts.ts` | SupraQue (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/migrationReconciler.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/migrationRunner.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/migrations/20261226214246_baseline_8399.sql` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/migrations/index.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/migrations/meta/20261226214246_snapshot.json` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/migrations/meta/_journal.json` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/nativeLedgerPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/navAdminConfigPorts.ts` | SupraSet (TekHub substrate) + owning capability config adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/navPresetPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/offerSuppressionPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/onboardingPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/optionsChainCachePorts.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/orchestratorTablePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/ormColumnMaps.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/ormFacade.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/ormRepositoryCore.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/ormSchema.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/otelConfigOverridesStore.ts` | SupraObs (NEW, technical/TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/outcomeTrackingPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/pilotGate.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/platformUrlCatalog.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/priceCataloguePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/productAccess.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/productBundles.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/productCatalogue.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/productMarketing.ts` | BizHub: SupraSoc/SupraMkt/SupraSku adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/productPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/productRollout.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/productSelling.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/promotionsPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/promotionsReadAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/proofRedemptionPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/proposalLedgerPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/providerCapturePorts.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/providerConfigPorts.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/quoteSourcePorts.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/r2CaptureBlobAdapter.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/readinessGate.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/referralCodePorts.ts` | BizHub: SupraSoc/SupraMkt/SupraSku adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/refundPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/registerServerPortBuilders.ts` | SupraSrv (OpsHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/repositoryPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/researchStoreD1Ports.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/researchStorePorts.ts` | SupraKno (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/reselectionPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/resilienceV2.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/resourceRollupPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/retention1766.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/retentionPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/retentionPurge.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/retentionRoute.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/rolloutBudget.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/rolloutRisks.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/runLedgerPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/runLedgerProjection.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/runRegistryPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/runsPackPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/scanRunPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/schema/bizhub/supramkt.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/bizhub/suprasku.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/bizhub/suprasoc.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/exphub/supraexp.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/finhub/suprapay.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/finhub/suprarev.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/finhub/suprasub.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/grchub/supraaud.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/grchub/supraivv.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/invhub/suprares.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/invhub/suprasim.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/opshub/supradoc.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/opshub/suprapub.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/opshub/suprasrv.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/opshub/supratik.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/rsihub/suprarsi.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/rsihub/suprasyn.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/sechub/suprasec.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/sechub/suprawho.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/tekhub/supraflo.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/tekhub/supraque.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/tekhub/suprareg.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/tekhub/supraset.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/tekhub/supravia.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/wishub/suprakno.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/wishub/supralin.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/wishub/suprarec.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schema/wishub/supratap.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/catalogue.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/catalogueTypes.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/d1Catalogue.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/dmlCatalogue.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/dmlEntries.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/dmlExecutor.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/doCatalogue.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/equalityHarness.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/executor.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/index.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/ormCatalogue.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/recreatePlanner.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/recreateRunner.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/remainderCatalogue.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/schemaErrors.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/schemaComponent/statementCodes.ts` | generated schema from capability definitions; ledger contract SupraRec (WisHub) | technical | generate; no hand DDL; table owner = one capability |
| `src/data/screenRunLockPorts.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/screeningActivityPorts.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/sectorIds.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/seedGovernanceRoute.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/seedRowStores.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/settingsReadPorts.ts` | SupraSet (TekHub substrate) + owning capability config adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/shardJobPorts.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/shardJobProjection.ts` | SupraFlo (TekHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/shardJobRoute.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/socialRewardModel.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/stageClaimsStore.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/stockCopilotStorePorts.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/strategyPolicyPorts.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/strategyReviewPorts.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/strategyWeightsPorts.ts` | SupraRes (InvHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/subscriptionPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/synthesizedSourcePorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/tenantChannelPorts.ts` | SupraSec/SupraWho (SecHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/tenantDirectoryPorts.ts` | SupraSec/SupraWho (SecHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/tenantScope.ts` | SupraSec/SupraWho (SecHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/topUpPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/traceRecordPorts.ts` | SupraRec (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/tradePorts.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/tradePortsProvider.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/transactionLedgerPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/transactionRunner.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/transactionRunnerProvider.ts` | SupraTap (WisHub) adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/usageBilling.ts` | FinHub: SupraPay/SupraRev/SupraSub adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/usageEventProjection.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/watchlistPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |
| `src/data/workItemEventPorts.ts` | owning capability (by table) — decision D5 adapters/ports | technical | move adapter/port into owning capability folder |

### `src/enrichment/` (3 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/enrichment/enrichmentPorts.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/enrichment/enrichmentService.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/enrichment/enrichmentStore.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |

### `src/(root)/` (10 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/env.d.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |

### `src/events/` (1 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/events/screenerEvents.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |

### `src/features/` (7 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/features/cfFlagshipAdapter.ts` | SupraSet (TekHub substrate) feature flags; flag values owning capability | technical | move mechanism SupraSet; scheduleChannelFlags values SupraTik |
| `src/features/createFeatureFlagPort.ts` | SupraSet (TekHub substrate) feature flags; flag values owning capability | technical | move mechanism SupraSet; scheduleChannelFlags values SupraTik |
| `src/features/envFeatureFlagAdapter.ts` | SupraSet (TekHub substrate) feature flags; flag values owning capability | technical | move mechanism SupraSet; scheduleChannelFlags values SupraTik |
| `src/features/featureDefaults.ts` | SupraSet (TekHub substrate) feature flags; flag values owning capability | technical | move mechanism SupraSet; scheduleChannelFlags values SupraTik |
| `src/features/featureFlagPorts.ts` | SupraSet (TekHub substrate) feature flags; flag values owning capability | technical | move mechanism SupraSet; scheduleChannelFlags values SupraTik |
| `src/features/inMemoryFeatureFlagAdapter.ts` | SupraSet (TekHub substrate) feature flags; flag values owning capability | technical | move mechanism SupraSet; scheduleChannelFlags values SupraTik |
| `src/features/scheduleChannelFlags.ts` | SupraSet (TekHub substrate) feature flags; flag values owning capability | technical | move mechanism SupraSet; scheduleChannelFlags values SupraTik |

### `src/gateway/` (7 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/gateway/cfGatewayExecutor.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/gateway/createGatewayPorts.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/gateway/directExecutor.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/gateway/gatewayConfig.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/gateway/gatewayModelCall.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/gateway/gatewayModelTurn.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/gateway/gatewayPorts.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |

### `src/generated/` (7 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/generated/openapi/platformV2.json` | generated home (stays) | generated | stay; regenerate from definitions, never hand-edit |
| `src/generated/openapi/platformV2.ts` | generated home (stays) | generated | stay; regenerate from definitions, never hand-edit |
| `src/generated/operation-contract-cases.generated.json` | generated home (stays) | generated | stay; regenerate from definitions, never hand-edit |
| `src/generated/operations/legacy-census.json` | generated home (stays) | generated | stay; regenerate from definitions, never hand-edit |
| `src/generated/qa/knip-report.txt` | generated home (stays) | generated | stay; regenerate from definitions, never hand-edit |
| `src/generated/qa/spectral-summary.json` | generated home (stays) | generated | stay; regenerate from definitions, never hand-edit |
| `src/generated/supraone-proof.generated.json` | generated home (stays) | generated | stay; regenerate from definitions, never hand-edit |

### `src/(root)/` (10 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/judge-routing.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/landing.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |

### `src/mcps/` (29 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/mcps/client/mcpClient.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/accountBindingCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/agentDbReadCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/bizCopilotAccountCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/bizCopilotChannelCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/brokerOrderCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/cancelOrderCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/catalog.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/cloudflareAgentCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/commands.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/etradeCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/executionStore.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/goalChainCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/handler.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/index.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/marketDataCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraTap (WisHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/meshDoorCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/publicCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/researchJobCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/tradingLimitCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/webFetchCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/webSearchCommands.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/openaimp/workerHandler.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/public/publicMcp.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/public/publicTradingMcp.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/scanner/cloudflareWalletsScanner.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/scanner/workerScannerHandler.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/v2/mcpHonoBridge.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/mcps/v2/server.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |

### `src/memory/` (1 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/memory/vector-memory.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |

### `src/messaging/` (15 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/messaging/cfQueueMessagingAdapter.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/createJobPipelineMessaging.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/createMessagingPorts.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/deadLetter.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/deadLetterPersist.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/deadLetterReplay.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/deadLetterStorePorts.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/dlqDepthAlert.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/inMemoryMessagingAdapter.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/jobPipelineEventsConsumer.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/messagingPorts.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/screenerEventEnvelope.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/screenerEventsConsumer.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/screenerQueueConsumer.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |
| `src/messaging/stageName.ts` | SupraQue (TekHub) queue/DLQ/event transport; screener event bodies SupraRes | technical | move; NOT SupraPub (publishing/delivery) |

### `src/mlsecops/` (2 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/mlsecops/evalGate.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/mlsecops/modelPromptRegistry.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ | technical | move to owning capability folder; consumers via generated gateway |

### `src/models/` (2 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/models/router.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/models/verifier.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ | technical | move to owning capability folder; consumers via generated gateway |

### `src/observability/` (30 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/observability/alertingList.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/aspects.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/cfAnalyticsEngineAdapter.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/createObservabilityPorts.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/inMemoryObservabilityAdapter.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/meshTrace.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/observabilityPorts.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelAlerting.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelArchive.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelBackend.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelIngestion.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelJobPipeline.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelJobPipelineMetrics.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelJobPipelineObservers.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelJobPipelineTraces.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelLogs.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelMessages.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelMetrics.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelMetricsProvider.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelMetricsRecorder.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelProvider.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelResource.ts` | SupraObs (NEW, technical/TekHub); resource-usage metering split to SupraSub (FinHub) — decision D3 | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelTraces.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/otelTracesProvider.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/provenanceTuple.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/resourceEventGuard.ts` | SupraObs (NEW, technical/TekHub); resource-usage metering split to SupraSub (FinHub) — decision D3 | technical | move; NOT SupraLin (business lineage) |
| `src/observability/scheduledJobOutcomes.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/serverMetrics.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/structuredLogger.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/observability/tenantObservabilityView.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |

### `src/(root)/` (10 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/orchestrate.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |

### `src/orchestrations/` (4 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/orchestrations/orchestrationStatus.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/orchestrations/rebalanceProposals.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/orchestrations/socialDigestFeed.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/orchestrations/swarmConsensus.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |

### `src/orm/` (2 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/orm/index.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/orm/schema.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |

### `src/outcomes/` (2 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/outcomes/outcomeAspects.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/outcomes/outcomeCatalog.json` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |

### `src/patterns/` (6 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/patterns/facade.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/patterns/interfaces.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/patterns/marketDataProviderPort.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/patterns/observer.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/patterns/optionsStrategyDoorSeams.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/patterns/paymentStrategies.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |

### `src/payments/` (3 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/payments/budget-guard.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/payments/draftOwners.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/payments/ledger.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |

### `src/(root)/` (10 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/pollingConfig.ts` | SupraSet (TekHub substrate) + owning capability config | technical | move to owning capability folder; consumers via generated gateway |

### `src/ports/` (1 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/ports/schemaMigration.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |

### `src/privacy/` (2 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/privacy/privacyDsar.ts` | SupraPri (NEW, business/GRCHub); enforcement SupraSec | business | move; DSAR/consent/preferences business capability |
| `src/privacy/privacyRoutes.ts` | SupraPri (NEW, business/GRCHub); enforcement SupraSec | business | move; DSAR/consent/preferences business capability |

### `src/retrieval/` (9 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/retrieval/createRetrievalPorts.ts` | SupraKno (WisHub) | technical | move |
| `src/retrieval/d1MarketGraphAdapter.ts` | SupraKno (WisHub) graph mechanism; market content SupraRes — decision D9 | technical | split mechanism/content |
| `src/retrieval/hybridRetrieval.ts` | SupraKno (WisHub) | technical | move |
| `src/retrieval/inMemoryMarketGraphAdapter.ts` | SupraKno (WisHub) graph mechanism; market content SupraRes — decision D9 | technical | split mechanism/content |
| `src/retrieval/inMemoryVectorSearchAdapter.ts` | SupraKno (WisHub) | technical | move |
| `src/retrieval/marketGraphPopulation.ts` | SupraKno (WisHub) graph mechanism; market content SupraRes — decision D9 | technical | split mechanism/content |
| `src/retrieval/populateMarketGraphRoute.ts` | SupraKno (WisHub) graph mechanism; market content SupraRes — decision D9 | technical | split mechanism/content |
| `src/retrieval/retrievalPorts.ts` | SupraKno (WisHub) | technical | move |
| `src/retrieval/vectorMemorySearchAdapter.ts` | SupraKno (WisHub) | technical | move |

### `src/rsi/` (1 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/rsi/trialLedger.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |

### `src/runtime/` (1 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/runtime/nodeServer.ts` | SupraSrv (OpsHub) | technical | move to owning capability folder; consumers via generated gateway |

### `src/(root)/` (10 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/schedule.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/sechubWorkerEntry.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/server.ts` | SupraSrv (OpsHub) | technical | move to owning capability folder; consumers via generated gateway |

### `src/server/` (116 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/server/exports.ts` | SupraVia (TekHub) one gateway; operation body: SupraSrv (OpsHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/apiRefusals.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/brokerOrdersWorkerApi.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/brokerScreenerWorkerApi.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/commercialWorkerApi.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/copilotSchedulesWorkerApi.ts` | SupraVia (TekHub) one gateway; operation body: SupraTik (OpsHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/core.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/enrichmentWorkerApi.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/accountBindings.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/adminTenantQueues.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/adsRevenueReferrals.ts` | SupraVia (TekHub) one gateway; operation body: FinHub: SupraPay/SupraRev/SupraSub | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/agenticPayments.ts` | SupraVia (TekHub) one gateway; operation body: FinHub: SupraPay/SupraRev/SupraSub | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/alpaca.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/audit.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/autopilot.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/brokerCodedError.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/brokerConnect.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/brokerEnvironment.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/brokerGate.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/brokerLimits.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/brokerOptions.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/brokerOrders.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/brokerReads.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/brokerRisk.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/brokerScreen.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/brokerWrites.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/copilotChannelProjection.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/copilotChannels.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/cronDispatchRecord.ts` | SupraVia (TekHub) one gateway; operation body: SupraTik (OpsHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/dataLifecycle.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/dataLifecycleStores.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/dataProviders.ts` | SupraVia (TekHub) one gateway; operation body: SupraTap (WisHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/dlq.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/enrichment.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeBroker.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeBrokerAutopilot.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeBrokerBundle.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeBrokerDiagnostics.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeBrokerLearning.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeBrokerModes.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeBrokerOrders.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeBrokerPortfolioRisk.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeBrokerPublish.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeBrokerScreen.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeOptions.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeOptionsDiscoveryReport.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeOptionsEvaluate.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeOptionsNoView.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeOptionsProfiles.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeOptionsRuns.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/etradeOptionsScreen.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/idResolve.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/jobDefinitions.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/jobStatus.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/knowledgeCorpus.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/kvWipe.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/maintenance.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/marketDataResearch.ts` | SupraVia (TekHub) one gateway; operation body: SupraTap (WisHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/mcpChatNlq.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/memoryReset.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/meshRegistryRoute.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/meter.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/opportunityHunt.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/optionsProviderGate.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/optionsRegenerate.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/orderExecutionTerms.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/orderPayloadHash.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/paidStockScreenSeam.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/paymentAssuranceLive.ts` | SupraVia (TekHub) one gateway; operation body: FinHub: SupraPay/SupraRev/SupraSub | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/payments.ts` | SupraVia (TekHub) one gateway; operation body: FinHub: SupraPay/SupraRev/SupraSub | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/platformAccounts.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/platformChannels.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/platformTenants.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/premium.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/productCatalogRoute.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/reports.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/restToolBridge.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/routeIdentity.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/sagaEntry.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/sagaJourney.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/sagaStatus.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/scheduledJobOutcome.ts` | SupraVia (TekHub) one gateway; operation body: SupraTik (OpsHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/schema.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/screenerResearch.ts` | SupraVia (TekHub) one gateway; operation body: SupraRes (InvHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/searchHub.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/stockCopilot.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/tradingIntegrations.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/watchlists.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/workerChatContext.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/workerInstanceDispatch.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/workflowRuns.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/handlers/workspace.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/ledgerGraphql.ts` | SupraVia (TekHub) one gateway; operation body: FinHub: SupraPay/SupraRev/SupraSub | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/messaging.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/nav.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/opsAuditWorkerApi.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/opsDataApi.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/otel.ts` | SupraVia (TekHub) one gateway; operation body: SupraObs (NEW, technical/TekHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/otelArchive.ts` | SupraVia (TekHub) one gateway; operation body: SupraObs (NEW, technical/TekHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/otelConfig.ts` | SupraVia (TekHub) one gateway; operation body: SupraObs (NEW, technical/TekHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/otelSlo.ts` | SupraVia (TekHub) one gateway; operation body: SupraObs (NEW, technical/TekHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/paymentsCopilotApi.ts` | SupraVia (TekHub) one gateway; operation body: FinHub: SupraPay/SupraRev/SupraSub | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/paymentsLedgerDispatch.ts` | SupraVia (TekHub) one gateway; operation body: FinHub: SupraPay/SupraRev/SupraSub | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/paymentsWorkerApi.ts` | SupraVia (TekHub) one gateway; operation body: FinHub: SupraPay/SupraRev/SupraSub | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/pipelinePolicyWorkerApi.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/platform.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/platformAdminApi.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/privacy.ts` | SupraVia (TekHub) one gateway; operation body: SupraPri (NEW, business/GRCHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/queue.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/quotaPolicyWorkerApi.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/searchCopilotWorkerApi.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/trading.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/tradingBrokerApi.ts` | SupraVia (TekHub) one gateway; operation body: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/workerApiDispatch.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/workerChannelContext.ts` | SupraVia (TekHub) one gateway; operation body: SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |
| `src/server/routes/workerSchedulesContext.ts` | SupraVia (TekHub) one gateway; operation body: SupraTik (OpsHub) | technical | register generated operation in SupraVia; body moves to owner; legacy route exits |

### `src/services/` (285 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/services/accountBindings.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/accountTenant.ts` | SupraSec/SupraWho (SecHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/actorGatewayPorts.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/adaptationAudit.ts` | SupraPre/SupraAud (GRCHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/adsTier.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/agentConfigRegistry.ts` | SupraSet (TekHub substrate) + owning capability config | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/agentConfigResolver.ts` | SupraSet (TekHub substrate) + owning capability config | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/agentScheduleCapability.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/agentScheduleTool.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/agentWorkspace.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/agenticPayments.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/aiSearch.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/aiSearchCache.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/analyzeJobs.ts` | SupraFlo (TekHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/asyncCapabilitySteps.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/asyncCapabilityVocabulary.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/autopilotMonthlyEvaluation.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/autopilotPolicy.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/autopilotVerdictTrend.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/betaService.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/billingCheckoutPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/billingPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/billingService.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/bindingFilter.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/bizCopilotAccounts.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/bizCopilotChannels.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/bizCopilotTenants.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/blobStorePorts.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/blobStoreR2Adapter.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/bracketLadder.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/brokerOrderCancel.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/brokerOrderCreate.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/brokerOrderPreview.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/brokerOrderReplace.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/browserAgent.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/browserRendererPorts.ts` | SupraDoc (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/calibrationReport.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/cancelPreviewStore.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/cfpayA2A.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/cfpayChannel.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/cfpayLedger.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/cfpayMonetization.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/championChallenger.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/checkoutDisplay.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/checkoutPortErrors.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/checkoutPortGuard.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/checkoutPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/cloudflareActorGateway.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/cloudflareBrowserRenderer.ts` | SupraDoc (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/comparisonHostDispatch.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/comparisonNlqRunner.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/comparisonRunId.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/comparisonRunner.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/comparisonTypes.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/completionTrigger.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/consolidatedCronEntries.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/consolidatedScheduling.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/copilotChannels.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/copilotRegistration.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/copilotVoiceBackend.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/corpusAiSearchIndex.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/correlationService.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/createBillingCheckoutPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/createBillingPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/createCheckoutPorts.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/cryptoUtils.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/cvarOptimizer.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/discoveryAlerts.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/discoveryService.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/durableFibers.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/enrichJobs.ts` | SupraFlo (TekHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/etrade.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/etradeAuthPreflight.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/etradeExecutionGate.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/etradeOAuth.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/etradeServicePort.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/eventCalendar.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/executionTreeIds.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/feedSnapshotJob.ts` | SupraTap (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/feedSnapshotProducer.ts` | SupraTap (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/feedSnapshotStore.ts` | SupraTap (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/fitDiscoveryRunner.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/frameworkQueueIndexes.ts` | SupraQue (TekHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/goalChainRunner.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/goalDrivenScreen.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/goalFiringClaims.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/goalGather.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/goalLegHostDispatch.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/goalScenarioEngine.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/goalScenarioStore.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/goalScreenPlanTypes.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/goalScreenWorkflowSubmission.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/heartbeatClock.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/heartbeatDueChecks.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/heartbeatWatchdog.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/hedgeProposals.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/idResolution.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/inMemoryBillingAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/inMemoryCheckoutAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/indexListConsumer.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/indexListJob.ts` | SupraFlo (TekHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/indexListProducer.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/journalPosting.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/journalRecognition.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/judgeScoreFeedback.ts` | SupraTap (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/kernelDiscoveryMapping.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/knowledgeCorpus.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/ladderStateStore.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/learnings.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/ledgerLinkage.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/marketDataResearch.ts` | SupraTap (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/marketDataService.ts` | SupraTap (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/marketStream.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/masRetentionIndexes.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/mcpToolDispatch.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/memoryConsolidation.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/meshDoorBudgets.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/meshGoldenTasks.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/meshProposalFiler.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/meshProposalPipeline.ts` | SupraFlo (TekHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/meshRegistryView.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/meteredPaymentGate.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/nativeMonetization.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/nativeWebhook.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/oasfRecords.ts` | SupraRec (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/opportunityHunt.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/opportunityHuntSummary.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/optionsAuthFreshness.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/optionsChainJobDefinition.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/optionsProviderContext.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/optionsRegenerate.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/optionsReportReplay.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/optionsRunRecordTypes.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/optionsServeRecord.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/orderCancellation.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/outcomeTracking.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/paidScreenCoverageProbe.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/paidScreenSubmission.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/panelComparisonDispatch.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/patternSignals.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/payments.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/platformDomainCommands.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/platformIdentity.ts` | SupraSec/SupraWho (SecHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/platformKnowledge.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/platformTurnTools.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/portfolioBook.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/portfolioConcentration.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/portfolioContextRanking.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/portfolioRisk.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/portfolioRiskTypes.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/positionSizing.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/premiumQuota.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/privacyReconcileService.ts` | SupraPri (NEW, business/GRCHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/productMixReview.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/projectionCarriers.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/proposalChallengerBridge.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/providerConnections.ts` | SupraTap (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/providerUxLinks.ts` | SupraTap (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/publicTrading.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/quoteCache.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/quoteSourceSetting.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/rankingCore.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/receiptSurface.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/recommendationBundle.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/recommendationKernel.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/recommendationPortfolios.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/referralAttribution.ts` | BizHub: SupraSoc/SupraMkt/SupraSku | business | move to owning capability folder; consumers via generated gateway |
| `src/services/referralCodes.ts` | BizHub: SupraSoc/SupraMkt/SupraSku | business | move to owning capability folder; consumers via generated gateway |
| `src/services/referralCredits.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/reflection.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/refundPaymentIntent.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/refundService.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/repairPolicies.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/repairProposals.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchBrowse.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchConfig.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchConfigTypes.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchDiscovery.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchDiscoveryTypes.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchEconomics.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchEnrichHandoff.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchEvaluationDatasets.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchExecutionView.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/researchFalsification.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchFeedHandoff.ts` | SupraTap (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchGates.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchPipeline.ts` | SupraFlo (TekHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchProviders.ts` | SupraTap (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchScheduleGuard.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/researchStructureOrdering.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/researchTaskLedger.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/researchTaskRecoverySweep.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchTrackRecord.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchTriggers.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchTypes.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchVenue.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/researchWorkflowStageServices.ts` | SupraFlo (TekHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/resilience.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/resolvedRunContext.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/riskPolicyEngine.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/runBrokerContext.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/runDetails.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/runIdBody.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/runInputCarrier.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/runLedgerKinds.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/runLedgerProjectionHooks.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/runLedgerProjectionPosting.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/runLedgerReads.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/runSummaries.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/runsPackActivation.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/sandboxAgent.ts` | SupraRSI (RSIHub); thin agent wrapper only in agents/ | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/scannerFitGateHandler.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/scenarioTypes.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/scheduleControls.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/scheduleDedupe.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/scheduleFrequencyFloor.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/scheduleKinds.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/scheduleRecordIds.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/scheduleSystems.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/scheduleWatchdog.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/scheduledBrokerGuard.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/scheduledEffectiveMode.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/scheduledReports.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/scheduledScreeningSteps.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/scheduledTasks.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/screenBacktest.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/screenInFlight.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/screenRunLock.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/screenerPresetResolution.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/screenerReportUrl.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/screenerStageServices.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/screenerTaskLedger.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/screenerTrace.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/screeningActivity.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/screeningFlags.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/screeningRuntime.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/shardExecutors.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/stockCopilot.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotAgenticLoop.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotCadence.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotConfiguration.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotCritic.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotEvaluation.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotExecutionMode.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotIntrospection.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotLearningPolicy.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotLedger.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotProposalFiling.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotRsiCapabilities.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotRsiMode.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotSessions.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotStore.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/stockCopilotStrategySandbox.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/strategyBankReselection.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/strategyComposition.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/strategyPolicyState.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/strategyReviews.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/strategyWeightsV2.ts` | SupraRes (InvHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/stripeBillingAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/stripeBillingCheckoutAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/stripeCheckoutAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/subscriptionActivation.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/sweepWatchdogSchedule.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/tenantProviders.ts` | SupraTap (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/thinkHarness.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/tickRiders.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/tradingRunOutcome.ts` | SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | business | move to owning capability folder; consumers via generated gateway |
| `src/services/trialSubscriptionActivation.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/unifiedLedger.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/unifiedScanHostDispatch.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/unifiedScheduleManagement.ts` | SupraTik (OpsHub) | business | move to owning capability folder; consumers via generated gateway |
| `src/services/upgradeOffers.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/usageBillingSurface.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/usageEventProjectionHooks.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/usageEventProjectionPosting.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/userProfile.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/vectorTurnMemory.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/versionMoves.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/webFetch.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |
| `src/services/webSearch.ts` | SupraKno (WisHub) | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/workerMcpResources.ts` | SupraVia (TekHub) gateway; NLQ exits to Copilot+MCP | technical | move to owning capability folder; consumers via generated gateway |
| `src/services/x402CheckoutAdapter.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/x402Networks.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/x402PaymentPath.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |
| `src/services/x402Verifier.ts` | FinHub: SupraPay/SupraRev/SupraSub | business | move to owning capability folder; consumers via generated gateway |

### `src/shared/` (5 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/shared/brokerToolNames.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/shared/downloadFile.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/shared/optionsEconomics.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/shared/riskMath.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |
| `src/shared/stockScreenProviders.ts` | SupraWay catalogue (pattern) / SupraFlo (orchestration) / owning capability; shared → nothing | technical | catalogue pattern once; implementation owner; delete shared home by archive |

### `src/telemetry/` (17 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/telemetry/calibratedPromptPlug.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/createResourceUsagePorts.ts` | SupraObs (NEW, technical/TekHub); resource-usage metering split to SupraSub (FinHub) — decision D3 | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/createTelemetryPorts.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/d1ResourceUsageAdapter.ts` | SupraObs (NEW, technical/TekHub); resource-usage metering split to SupraSub (FinHub) — decision D3 | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/d1TelemetryAdapter.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/fanOutResourceUsageAdapter.ts` | SupraObs (NEW, technical/TekHub); resource-usage metering split to SupraSub (FinHub) — decision D3 | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/inMemoryResourceUsageAdapter.ts` | SupraObs (NEW, technical/TekHub); resource-usage metering split to SupraSub (FinHub) — decision D3 | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/inMemoryTelemetryAdapter.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/resourceRollup.ts` | SupraObs (NEW, technical/TekHub); resource-usage metering split to SupraSub (FinHub) — decision D3 | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/resourceRollupStore.ts` | SupraObs (NEW, technical/TekHub); resource-usage metering split to SupraSub (FinHub) — decision D3 | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/resourceUsageObservabilityAdapter.ts` | SupraObs (NEW, technical/TekHub); resource-usage metering split to SupraSub (FinHub) — decision D3 | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/resourceUsagePorts.ts` | SupraObs (NEW, technical/TekHub); resource-usage metering split to SupraSub (FinHub) — decision D3 | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/retrievalStats.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/screenRunStats.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/telemetryPorts.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/telemetryProjection.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |
| `src/telemetry/telemetryRoute.ts` | SupraObs (NEW, technical/TekHub) | technical | move; NOT SupraLin (business lineage) |

### `src/theme/` (1 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/theme/serverPalette.ts` | SupraSrv (OpsHub) | technical | move to owning capability folder; consumers via generated gateway |

### `src/trading/` (118 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/trading/accountBindings.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/activityDetail.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/advancedOrders.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/agent.ts` | thin agent SupraRSI; channel SupraPub/SupraVia; logic SupraRes/SupraExe | technical | thin wrapper only; logic moves owner |
| `src/trading/alpaca/credentialResolution.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/alpaca/credentialStore.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/alpaca/credentials.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/alpaca/fillLots.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/alpaca/platform.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/alpaca/signIn.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/baseBreakout.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/bracketPercent.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/brokerCatalog.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/brokerPanels.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/brokerPresentation.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/cancelFilters.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/channelBroker.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/channels/approval.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/channels/intake.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/channels/signedLinks.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/client.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/dataProviders/adapters.ts` | SupraTap (WisHub) | technical | move provider adapter/registry |
| `src/trading/dataProviders/captureStore.ts` | SupraTap (WisHub) | technical | move provider adapter/registry |
| `src/trading/dataProviders/conformance.ts` | SupraTap (WisHub) | technical | move provider adapter/registry |
| `src/trading/dataProviders/contract.ts` | SupraTap (WisHub) | technical | move provider adapter/registry |
| `src/trading/dataProviders/fetchOutcome.ts` | SupraTap (WisHub) | technical | move provider adapter/registry |
| `src/trading/dataProviders/index.ts` | SupraTap (WisHub) | technical | move provider adapter/registry |
| `src/trading/dataProviders/lifecycle.ts` | SupraTap (WisHub) | technical | move provider adapter/registry |
| `src/trading/dataProviders/providerConfigStore.ts` | SupraTap (WisHub) | technical | move provider adapter/registry |
| `src/trading/dataProviders/providerHealth.ts` | SupraTap (WisHub) | technical | move provider adapter/registry |
| `src/trading/dataProviders/registry.ts` | SupraTap (WisHub) | technical | move provider adapter/registry |
| `src/trading/dataSources.ts` | SupraTap (WisHub) | technical | move provider adapter/registry |
| `src/trading/discoveryReportData.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/email/agent.ts` | thin agent SupraRSI; channel SupraPub/SupraVia; logic SupraRes/SupraExe | technical | thin wrapper only; logic moves owner |
| `src/trading/etrade/client.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/etrade/optionOrders.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/etrade/platform.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/factorGrades.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/gather.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/index.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/indexMembership.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/indexMembershipConfig.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/interfaces.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/limits.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/liveScreener.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/moneyV2.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/nasdaqUniverseDeps.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/neutralMarketScreener.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/optionChainSource.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/options/calibratedOptionChains.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/discoveryAlertStore.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/discoveryDelta.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/discoveryDerivation.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/discoveryExpression.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/discoveryInference.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/discoveryRunStore.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/discoverySetupStore.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/discoverySignalTypes.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/discoverySignals.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/flows/flowDisplay.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/flows/flowService.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/flows/index.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/flows/newsSentiment.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/flows/types.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/index.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/ivCollector.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/ivHistoryStore.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/llmComparison.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/llmIdeas.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/opportunityScanner.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/optionsDataAgent.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/panelFetchDteBands.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/panelPipeline.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/recommendationAgent.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/scanRunStore.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategies/catalogRuntime.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategies/directionTags.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategies/index.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategies/ledger.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategies/legs.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategies/pmccGates.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategies/registry.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategies/template.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategies/types.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategyChoice.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategyEngine.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategyProfile.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategyProfileStore.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategyRequest.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/strategyRiskAgent.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/syntheticChains.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/options/unifiedOptionsService.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/optionsReportMatrix.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/optionsReportScope.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/optionsScreener.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/platformHistory.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/portfolioRiskSource.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/public/platform.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/quotePolicies.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/registry.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/researchReportData.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/screener.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/screenerConfig.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/screenerPipeline.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/screeningDescriptors.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/screeningIndicators.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/screeningProvider.ts` | SupraTap (WisHub) | technical | move provider adapter/registry |
| `src/trading/screeningSchemas.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/sectorIds.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/slack/agent.ts` | thin agent SupraRSI; channel SupraPub/SupraVia; logic SupraRes/SupraExe | technical | thin wrapper only; logic moves owner |
| `src/trading/stockQuoteSource.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/tastytrade/credentials.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/tastytrade/platform.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/technicals.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/timeInForce.ts` | SupraExe (OpsHub) execution/broker; portfolio SupraCap (InvHub) — decision D7 | business | split execution vs portfolio vs presentation (SupraExp) |
| `src/trading/universes.ts` | SupraRes (InvHub) | business | move research/screening/strategy |
| `src/trading/voice/agent.ts` | thin agent SupraRSI; channel SupraPub/SupraVia; logic SupraRes/SupraExe | technical | thin wrapper only; logic moves owner |
| `src/trading/voice/stockCopilotVoiceActivation.ts` | thin agent SupraRSI; channel SupraPub/SupraVia; logic SupraRes/SupraExe | technical | thin wrapper only; logic moves owner |

### `src/(root)/` (10 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/types.ts` | DECISION: owner unnamed — settle on issue before moving (residency guideline rule 1) | unclassified | name owner first; do not place in neutral folder |

### `src/workflows/` (55 files)

| File | Proposed home | Kind | Action |
|---|---|---|---|
| `src/workflows/blocks/optionsBlocks.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/blocks/riskInventory.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/blocks/sagaBlocks.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/brokerChainSourceResidency.ts` | SupraFlo (TekHub); domain logic: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | job spec SupraFlo; body owner |
| `src/workflows/goalOptionsLeg.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/goalStockScreenSpec.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/journeyGateCapability.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/legalApplicability.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/manualOptionsRecordBuilder.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/manualOptionsResidency.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/manualOptionsScreen.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/manualPanelScreen.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/optionsArtifactKey.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/optionsCanonicalLeg.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/optionsScreenEngine.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/optionsScreenPortTypes.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/optionsScreenPorts.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/optionsScreenWorkflow.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/optionsStepPorts.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/paretoFrontier.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/paymentWorkflowFlow.ts` | SupraFlo (TekHub); domain logic: FinHub: SupraPay/SupraRev/SupraSub | technical | job spec SupraFlo; body owner |
| `src/workflows/reportReplay.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/researchCanonicalLeg.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/researchDataPorts.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/researchJobId.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/researchScreenEngine.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/researchSubtabDisposition.ts` | SupraFlo (TekHub); domain logic: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | job spec SupraFlo; body owner |
| `src/workflows/runGoalScreenViaEngine.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/runStockScreenViaEngine.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/sagaCompensation.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/sagaJourneyGate.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/sagaLegPort.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/sagaRiskStage.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/sagaTerminal.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/sagaTradeLeg.ts` | SupraFlo (TekHub); domain logic: SupraExe (OpsHub) execution / SupraCap (InvHub) portfolio — decision D7 | technical | job spec SupraFlo; body owner |
| `src/workflows/sagaTypes.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/sagaWorkflowFlow.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/screenCriteriaArtifact.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/screenDispatch.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/screenExecutionBroker.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/screenIntentInterpreter.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/screenRunAspects.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/screenRunFinalize.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/screenerCollation.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/screenerWorkflowRoutes.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/stockCleanupRegister.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/stockPatternCatalog.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/stockPresetCatalog.ts` | SupraFlo (TekHub); domain logic: SupraFlo (TekHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/stockScreenCapability.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/stockScreenEnginePort.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/stockScreenPlanner.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/stockScreenRunSpec.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/stockScreenSpecTypes.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/strategyScreenPorts.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
| `src/workflows/universeDepsResidency.ts` | SupraFlo (TekHub); domain logic: SupraRes (InvHub) | technical | job spec SupraFlo; body owner |
