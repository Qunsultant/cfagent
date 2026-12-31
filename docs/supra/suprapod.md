# SupraPod — the base SupraHub platform

SupraPod is the base platform a consumer can use as-is, with extensions
as add-ons the consumer can buy later. It is a layer and product
definition: not a new hub, and not a capability. Naming: capabilities
start with Supra, platforms end with Hub; SupraPod is the named base
platform product, ruled as the exception that names the base itself.
Catalogue: [`suprahub.md`](suprahub.md). Ways:
[`supraway.md`](supraway.md). Operating model: [`supraone.md`](supraone.md)
— one implementation; tracked under the SupraPod programme #7697 as
programme #8287, effective 2026-12-23.

## 1. What SupraPod is — base membership

The base is exactly seventeen capabilities, in three groups. Nothing else
is in the base. The base is the consumer platform core every consumer
gets: substrate, platform-wide shared capabilities, and shared runtime.

**Shared substrate** (suprahub.md §2) — common capabilities every
platform needs, defined and built once:

| Capability | What the consumer gets |
|---|---|
| SupraSec | Identity, access, membership, policy enforcement, threat detection, and secrets — who may do what, enforced at every gateway; secrets stored, rotated, and issued only through SupraSec. |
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
| SupraVia | The one routing/ingress discipline — named gateway for API, MCP, chat, schedule, and event entry. |
| SupraSku | The product catalogue — what can be bought, listed once, resolved by canonical id. |
| SupraDoc | The one report-generation path — every consumer needs its output rendered and none may build its own renderer; SupraPub delivers what SupraDoc generates. |
| SupraSub | Subscriptions and entitlements — the shared commercial core: what a consumer's plan includes, checked the same way for every capability. |
| SupraExp | The experience shell — every capability's surface renders through the one shell (GUI, chat, voice, notifications over the same gateway). |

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

The remaining fifteen ownable capabilities are extensions (base 17
of 32 total; SupraRSI is an extension, owner ruling 2026-12-13),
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
- SupraExe — broker order execution through the approvals gateway. Stands
  on SupraFlo, SupraSec, SupraRec.

**AI and improvement (RSIHub)**
- SupraRSI — the agentic capability: lifecycle, tools, skills,
  channels, runtime, MCP client over deterministic capabilities.
  Stands on SupraReg, SupraSec, SupraVia, SupraFlo.
- SupraSyn — tool and code synthesis. Stands on SupraReg, SupraSec,
  SupraBox when the sandbox extension is present.

**Legal, risk, compliance, governance (GRCHub)**
- SupraPre — risk limits, circuit breakers, kill switches. Stands on
  SupraSec, SupraSet, SupraRec.
- SupraAud — performance and alpha-decay audit; the verdict over ledger
  evidence. Stands on SupraRec, SupraLin when present.
- SupraIVV — independent verification & validation; selective capability
  suites, pins, preflight, nightly verdicts (program #7770).
  Stands on SupraRec, SupraAud, SupraReg, SupraSet.

**Security and trust (SecHub)** — no extensions: both SecHub
capabilities (SupraSec, SupraWho) are base substrate.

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

TekHub owns the shared runtime core (SupraFlo, SupraQue, SupraVia),
stewards the runtimes of the OpsHub-owned SupraTik, SupraDoc, and
SupraPub, and holds substrate stewardship of SupraSet and SupraReg.
OpsHub owns run-and-deliver operations (SupraExe, SupraTik, SupraSrv,
SupraDoc, SupraPub). GRCHub owns the assurance triad (SupraPre,
SupraAud, SupraIVV). SecHub stewards trust (SupraSec, SupraWho).
WisHub stewards the ledger (SupraRec). SupraPod itself is stewarded as the composition definition
in this document and suprahub.md; it has no implementation of its own
beyond its member capabilities.

## 6. Commercial boundary

Pricing and commercial terms are not defined here. SupraSku owns the
catalogue listing and SupraPay owns the payment leg; what an extension
costs is catalogue data, resolved through those capabilities, never a
term of this definition.

## 7. Composition — platforms and capabilities

Owner-directed composition (2026-12-12; COO request #7631). SupraPod
base = 6 platforms (workers) + composition. This section documents
the composition; it builds no workers. TekHub entry/composition
scope is a Venus scope call (CTO flag, 2026-12-12) — the composition
below is the owner-directed target, sequenced by that call.

- **TekHub (tekhub)** — SupraFlo, SupraQue, SupraVia + substrate
  stewardship of SupraReg, SupraSet; runtime stewardship of SupraTik,
  SupraDoc, SupraPub (OpsHub-owned). The shared runtime; first worker
  to split out.
- **OpsHub (opshub)** — SupraDoc, SupraPub (base; owner ruling
  2026-12-17), with SupraTik's runtime stewarded by TekHub. Run-and-
  deliver operations; joins the base composition with the reallocation.
- **SecHub (sechub)** — SupraSec, SupraWho (owner-ratified 2026-12-15).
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
| SupraDoc | OpsHub (opshub), shared | Shared report-generation path; OpsHub-owned (owner ruling 2026-12-17), TekHub stewards the runtime (§5), consumed by all through ports, delivered by SupraPub. |
| SupraSub | FinHub (finhub), shared | Shared commercial core (subscriptions/entitlements) beside SupraPay; checked the same way for every capability. |
| SupraRes | InvHub (invhub) | Research/screening core; InvHub owns SupraRes. InvHub is an extension platform whose first capability is already base — it joins the composition when SupraRes splits out, ahead of its extension capabilities. |

Rules of the composition:

- **One public subdomain:** `suprahub.openaimp.com`, served by the
  suprahub composition worker. Hub workers are internal — no public
  subdomain, no direct consumer ingress.
- **Inter-worker contracts are HTTP**, resolved through registry
  configuration (SupraReg): a capability is reached by its registered
  contract, never by a hardcoded worker address. The same contracts
  are the portable surface — MCP and events ride the same gateway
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
  worker, thin agentic layer managing it over the same gateway
  (suprahub-SW-15..18). The composition worker is a thin router: it
  routes and composes, and decides nothing about whether work runs.

## 8. Hub composition — adding, removing, and moving capabilities

A hub is a composition, not a codebase. Capability code lives in exactly
one home (`src/supra/<capability>/`, one barrel); a hub worker composes
capabilities, it never contains them. Moving a capability from one hub to
another is a composition change, never a code move.

**The three artifacts:**

1. **Capability manifest** — one per capability home, owned by the
   capability: slug, gateway (REST `/api/v2/<slug>/*`, MCP `<slug>_*`),
   dependency ports consumed, config families (SupraSet), records
   written (SupraRec), identity requirements (SupraSec/SupraWho). The
   capability declares itself; no other document describes it.
2. **Hub composition** — one list per hub naming the capability slugs it
   composes (e.g. TekHub = SupraFlo, SupraQue, SupraVia; stewards
   SupraReg, SupraSet; runtime-stewards SupraTik, SupraDoc, SupraPub).
   Adding or removing
   a capability is a one-line change to this list.
3. **Generated worker** — the hub's entry, route registration, OpenAPI,
   MCP surface, and lint boundaries are generated from manifests +
   composition. Hand-editing generated composition files is drift; it is
   also what makes parallel PRs conflict, so generation replaces it.

**Validation (SupraReg, at build and in CI):** every dependency port is
satisfied by a composed capability or a remote contract; no duplicate
gateway slug across the composition; every capability is composed exactly
once across all hubs; substrate capabilities are present in every
deployment (composed locally or resolved remotely, never reimplemented).

**Cross-hub consumption** goes through ports over portable contracts
(HTTP, MCP, events) resolved in SupraReg — a consumer never imports
another hub's internals and never knows which hub hosts a capability.
Configuration stays in SupraSet, records in SupraRec, identity in
SupraSec/SupraWho: none of it moves when composition changes.

**Deployment shape:** one public entry (suprahub); hub workers are
internal services (Docker service names locally, contract resolution in
SupraReg generally), no per-hub subdomain. SupraPod is the first
deployment composed this way — the base capabilities (§1) across their hubs — and
is the worked example every later platform follows: same manifest, same
composition list, same generator, same validation.

**Current state (honest):** `config/platform-workers.json` is the static
first cut of the registry and `src/platforms/tekhub/worker.ts` imports
gateway by hand. The manifest + generator step replaces both; until it
lands, add/remove = registry entry + worker import + OpenAPI regen.

Legacy batch #8142 (2026-12-23): canonical-home cutover of the final 20 deprecated-in-src files (import rewires only in this capability's surfaces; bodies unchanged, deprecated copies archived path-mirrored, pin 20 -> 0).

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 1 file(s) under `src/supra/suprapod/`
(seeds/index.ts). Seed definitions live in `src/supra/suprapod/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.
