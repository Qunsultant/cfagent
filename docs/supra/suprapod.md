# SupraPod — the base SupraHub platform

SupraPod is the base platform a consumer can use as-is, with extensions
as add-ons the consumer can buy later. It is a layer and product
definition: not a new hub, and not a capability. Naming: capabilities
start with Supra, platforms end with Hub; SupraPod is the named base
platform product, ruled as the exception that names the base itself.
Catalogue: [`suprahub.md`](suprahub.md). Ways:
[`supraway.md`](supraway.md).

## 1. What SupraPod is — base membership

The base is exactly seventeen capabilities, in three groups. Nothing else
is in the base. The base is the consumer platform core every consumer
gets: substrate, platform-wide shared capabilities, and shared runtime.

**Shared substrate** (suprahub.md §2) — common capabilities every
platform needs, defined and built once:

| Capability | What the consumer gets |
|---|---|
| SupraSec | Identity, access, membership, policy enforcement, threat detection — who may do what, enforced at every door. |
| SupraReg | One registered identity, one validating reader, one resolution path for every platform-selectable thing. |
| SupraSet | One canonical definition per configurable value, one resolution path, operator-manageable settings instead of code edits. |
| SupraRec | The single run-ledger contract: what a run record is, what each stage records, where records live. |
| SupraWho | The validated execution context: who is executing, initiated or delegated by whom, for whom, under which tenant/workspace/account scope. |

**Platform-wide shared capabilities, consumed through ports**
(suprahub.md §2.2):

| Capability | What the consumer gets |
|---|---|
| SupraPub | The one delivery/publishing path for run outputs — every channel through one sender. |
| SupraPay | The one payment leg — coverage checked before work is served, charged through one path. |
| SupraVia | The one routing/ingress discipline — named doors for API, MCP, chat, schedule, and event entry. |
| SupraSku | The product catalogue — what can be bought, listed once, resolved by canonical id. |
| SupraDoc | The one report-generation path — every consumer needs its output rendered and none may build its own renderer; SupraPub delivers what SupraDoc generates. |
| SupraSub | Subscriptions and entitlements — the shared commercial core: what a consumer's plan includes, checked the same way for every capability. |
| SupraExp | The experience shell — every capability's surface renders through the one shell (GUI, chat, voice, notifications over the same doors). |

**Shared runtime** (TekHub):

| Capability | What the consumer gets |
|---|---|
| SupraFlo | Workflow execution — the one engine every job runs on. |
| SupraTik | Scheduling — cron, interval, and Run-now triggers fired into SupraFlo; it executes nothing itself. |
| SupraQue | Queues and events — signal carriage, stage events, retry and dead-letter handling. |
| SupraTap | Data providers and feeds — the data ingress every run stands on: providers, feeds, and universes normalized once for all consumers. |
| SupraRes | Research and screening — the research core: stock/options/goal/strategy screens every consumer runs on the shared runtime. |

## 2. Admission test

SupraPod is the consumer platform core: a capability is in the base
when it is part of what every consumer gets — substrate, shared
commercial/experience/reporting surface, data ingress, research core,
or shared runtime — and none may build its own. Anything else is an
extension. A second ledger, registry, config path, identity store,
delivery path, payment leg, routing discipline, catalogue,
report-generation path, subscription/entitlement path, experience
shell, data-provider/feed path, screening path, engine, scheduler, or
queue is drift, in the base and in every extension.

## 3. Extensions — buyable add-ons

The remaining fourteen ownable capabilities are extensions (base 17
of 31 total; SupraRSI is an extension, owner ruling 2026-12-13),
grouped by owning hub (suprahub.md §1). Each extension stands on the base and is
consumed through ports over portable contracts (HTTP, MCP, events,
resolved in SupraReg).

**Investment (InvHub)**
- SupraCap — capital and position allocation. Stands on SupraRec,
  SupraSet, SupraWho.
- SupraSim — strategy evaluation and simulation. Stands on SupraFlo,
  SupraRec.
- SupraBox — sandboxing for evaluation. Stands on SupraFlo, SupraSec.

**Data and knowledge (WisHub)**
- SupraKno — reports and memory. Stands on SupraRec, SupraReg.
- SupraLin — run lineage, audit, and observability over ledger records.
  Stands on SupraRec.

**Finance (FinHub)**
- SupraRev — revenue realization and benefits evidence. Stands on
  SupraPay, SupraRec.

**Business and commercial (BizHub)**
- SupraSoc — social presence and publishing surfaces. Stands on
  SupraPub, SupraVia.
- SupraMkt — marketing surfaces and campaigns. Stands on SupraPub,
  SupraSku.

**Operations (OpsHub)**
- SupraExe — broker order execution through the approvals door. Stands
  on SupraFlo, SupraSec, SupraRec.

**AI and improvement (RSIHub)**
- SupraRSI — the agentic capability: lifecycle, tools, skills,
  channels, runtime, MCP client over deterministic capabilities.
  Stands on SupraReg, SupraSec, SupraVia, SupraFlo.
- SupraSyn — tool and code synthesis. Stands on SupraReg, SupraSec,
  SupraBox when the sandbox extension is present.

**Legal and obligation (GRCHub)**
- SupraPre — risk limits, circuit breakers, kill switches. Stands on
  SupraSec, SupraSet, SupraRec.

**Security and trust (SecHub)**
- SupraAud — performance and alpha-decay audit; the verdict over ledger
  evidence. Stands on SupraRec, SupraLin when present.
- SupraIVV — independent verification & validation; selective capability
  suites, pins, preflight, nightly verdicts (program #7770, SecHub).
  Stands on SupraRec, SupraAud, SupraReg, SupraSet.

## 4. Contract

Extensions compose onto SupraPod through ports only — HTTP APIs, MCP,
and events, resolved through SupraReg. No extension imports base
internals; no base capability depends on an extension. The base is
versioned and update-safe: a base release must not break an extension
built on the released contract. Extension onboarding is conformance to
the base contracts: registration in SupraReg, identity and policy
through SupraSec/SupraWho, configuration through SupraSet, records in
SupraRec, execution on SupraFlo, report generation through SupraDoc,
delivery through SupraPub.

## 5. Stewardship

TekHub stewards the runtime (SupraFlo, SupraTik, SupraQue, SupraVia,
SupraPub, SupraDoc, and substrate stewardship of SupraSet, SupraReg,
SupraWho).
SecHub stewards trust (SupraSec). WisHub stewards the ledger
(SupraRec). SupraPod itself is stewarded as the composition definition
in this document and suprahub.md; it has no implementation of its own
beyond its member capabilities.

## 6. Commercial boundary

Pricing and commercial terms are not defined here. SupraSku owns the
catalogue listing and SupraPay owns the payment leg; what an extension
costs is catalogue data, resolved through those capabilities, never a
term of this definition.


## 7. Composition — platforms and capabilities

Owner-directed composition (2026-12-12; COO request #7631). SupraPod
base = 5 platforms (workers) + composition. This section documents
the composition; it builds no workers. TekHub entry/composition
scope is a Venus scope call (CTO flag, 2026-12-12) — the composition
below is the owner-directed target, sequenced by that call.

- **TekHub (tekhub)** — SupraFlo, SupraTik, SupraQue, SupraVia,
  SupraPub + stewardship of SupraReg, SupraSet. The shared
  runtime; first worker to split out.
- **SecHub (sechub)** — SupraSec, SupraAud, SupraWho (owner-ratified 2026-12-15), SupraIVV (extension, #7770).
- **WisHub (wishub)** — SupraRec.
- **FinHub (finhub)** — SupraPay.
- **ExpHub (exphub)** — SupraSku.
- **SupraHub (suprahub)** — composition worker, thin router over
  portable contracts.
- Remaining hubs (Org, Biz, Ops, RSI, GRC, Inv) are extension
  platforms, added as their capabilities land.

Base-17 reconciliation — the five owner-added base capabilities and
their platform placement, consistent with hub ownership:

| Capability | Platform placement | Basis |
|---|---|---|
| SupraExp | ExpHub (exphub) | Experience shell; ExpHub owns experience surfaces. |
| SupraTap | TekHub (tekhub) | Shared runtime data ingress, with SupraFlo/SupraTik/SupraQue. |
| SupraDoc | TekHub (tekhub), shared | Shared report-generation path; TekHub stewardship (§5), consumed by all through ports, delivered by SupraPub. |
| SupraSub | FinHub (finhub), shared | Shared commercial core (subscriptions/entitlements) beside SupraPay; checked the same way for every capability. |
| SupraRes | InvHub (invhub) | Research/screening core; InvHub owns SupraRes. InvHub is an extension platform whose first capability is already base — it joins the composition when SupraRes splits out, ahead of its extension capabilities. |

Rules of the composition:

- **One public subdomain:** `suprahub.openaimp.com`, served by the
  suprahub composition worker. Hub workers are internal — no public
  subdomain, no direct consumer ingress.
- **Inter-worker contracts are HTTP**, resolved through registry
  configuration (SupraReg): a capability is reached by its registered
  contract, never by a hardcoded worker address. The same contracts
  are the portable surface — MCP and events ride the same doors
  (SupraVia).
- **Capability ownership does not move with deployment:** a capability
  hosted in a hub worker is still consumed through its port; no
  consumer imports another worker's internals, and no hub worker
  reaches into another's store.
- **Extensions compose the same way:** an extension capability joins
  its owning hub's worker (or its own worker where its hub rules so)
  and registers its contracts in SupraReg; the composition worker
  picks it up by registry configuration, not by code change.
- **Dual-mode holds per capability:** deterministic core in the hub
  worker, thin agentic layer managing it over the same doors
  (suprahub-SW-15..18). The composition worker is a thin router: it
  routes and composes, and decides nothing about whether work runs.
