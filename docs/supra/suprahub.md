# SupraHub — Platform Definition

## Platform statement

**SupraHub is an agentic (RSI/ASI) platform: a fleet of artificially super-intelligent agents, under full recursive self-improvement, operating over a deterministic core.** Every capability is both deterministic and agentic: a deterministic core, with a thin agent managing it over its doors — SupraPay's gate computes and authorizes deterministically in D1 while an agent manages catalogue, pricing, and operations through the same doors; arithmetic and authorization are never agent-decided. The deterministic model comes first — every capability is built as deterministic logic with deterministic API/MCP doors, data in D1, execution on SupraFlo, and records in SupraRec — and the agentic layer goes over that model after its doors exist. Agents are thin: they carry judgment and delegation only, with no logic, data, schema, or state of their own, and anything an agent can do is doable without the agent through its deterministic door. Dependence runs one way: agents depend on deterministic work, never the reverse — deterministic code never calls, waits on, or requires an agent. Recursive self-improvement is a governed loop: independent evaluation against criteria fixed before judging, promotion only on verified net benefit, and never judged by criteria the candidate itself changed. The fleet coordinates through the registry, ports, and structured handoffs, with one capability owned by one lane and no duplication. These are the cross-cutting ways suprahub-SW-15 (agent-independence), suprahub-SW-16 (deterministic-first), suprahub-SW-17 (thin-agent), suprahub-SW-18 (dependence-direction), suprahub-SW-19 (RSI governed loop), and suprahub-SW-20 (fleet coordination), defined in [`supraway.md`](supraway.md) §2.

**Definition (owner, 2026-12-16; harvested from #7808).** SupraHub is:

- research/screening engines and strategies;
- the SupraReg catalogue and the one-context/one-resolver model —
  one stable `PlatformContext`, one shared resolver mechanism,
  registered definitions in SupraReg;
- deterministic financial, authorization, and execution rules —
  arithmetic, gates, and authorization are never agent-decided;
- a thin agentic layer over the generated API/MCP operations —
  agents carry judgment and delegation only, and anything an agent
  can do is doable without the agent;
- product workflows, reports, and user experience.

Generic platform plumbing is leveraged from open source behind
replaceable adapters; it is not SupraHub's differentiating core.

**Operating model: SupraOne** — one implementation, proven not asserted ([`supraone.md`](supraone.md), programme #8287 under SupraPod #7697, effective 2026-12-23). SupraOne is not a capability and changes no count in this document.

## Product, feature, and capability hierarchy (owner, 2026-12-28)

One hierarchy, defined here once. The daily sequence that executes
against it is the
[SupraHub Composable Platform Daily Optimization Plan](../plans/composable-platform-program.md);
other documents point here and do not restate it.

```text
SupraLab (company)
  -> SupraHub (composable platform product)
       -> hub platforms as products (OrgHub, BizHub, ExpHub, OpsHub,
          TekHub, WisHub, RSIHub, FinHub, GRCHub, InvHub, SecHub)
            -> products (PRD codes, e.g. PRD-STKSCR)
                 -> features (feature codes, e.g. FEAT-STKSCR-REPORTDELIVERY)
                      -> capabilities (reusable abilities, e.g. SupraFlo)
                           -> operations / jobs / journeys
```

- **Product = customer offering.** A product is what a customer
  can buy, use, and judge: it carries a `PRD-<CODE>` identity, an
  owning hub platform, and features. Hub platforms are themselves
  products of SupraHub; customer products compose under a hub
  platform.
- **Feature = customer-visible behavior of a product.** A feature
  carries a `FEAT-<PRDCODE>-<FEATURE>` identity and is delivered by
  one or more capabilities. Report delivery is a feature; it is
  not a capability.
- **Capability = reusable ability.** A capability (canonical
  `Supra*` name, owned by one hub, §1) is built once and reused by
  many products/features. A capability is not a product and carries
  no `PRD-` code of its own.
- **Operations, jobs, journeys** are the executable leaves:
  generated gateway operations (identical API+MCP), SupraFlo job
  specs, and Playwright/human journeys. Each resolves upward to
  exactly one owning capability.

Worked example — Stock Screener:

| Level | Identity | Delivered by / resolves to |
|---|---|---|
| Company | SupraLab | — |
| Platform product | SupraHub (`PLT-SUPRAHUB`) | hub platforms below |
| Hub platform product | InvHub (`PLT-INVHUB`) | investment products |
| Product | Stock Screener (`PRD-STKSCR`) | features below |
| Feature | Report delivery (`FEAT-STKSCR-REPORTDELIVERY`) | SupraDoc renders, SupraPub delivers, SupraExp presents |
| Feature | Paid screening run (`FEAT-STKSCR-PAIDRUN`) | SupraRes screens, SupraTap feeds, SupraPay gates/charges, SupraFlo executes |
| Capabilities | SupraRes, SupraTap, SupraFlo, SupraPay, SupraDoc, SupraPub, SupraExp | generated operations, screener job spec, screener journey |

**Tracking register vs catalogue — separate identities, one
generated mapping.** The tracking register (plan, GitHub issues
under #7665, census, proof verdicts, OrgHub dashboard trend) keys
work by `PLT-`/`PRD-`/`FEAT-` identities and answers what is
planned, done, and owed. The catalogue (SupraReg generated
catalogue) keys consumable surfaces by capability, generated
operation, job spec, and journey identities and answers what can
be called, run, or walked today. The mapping between them is
authored once in the owning definition home and generated by the
one CTO pipeline into SupraReg, both ways: forward
`PLT -> PRD -> FEAT -> capability -> operation/job/journey` and
reverse `operation/job/journey -> capability -> FEAT -> PRD ->
PLT`, plus hub -> products/capabilities and capability ->
features/products. No hand-maintained mapping or catalogue file.
Cycle 1 (2026-12-28) defines the mechanism and identities; the
code generation is the named remainder tracked under the Cycle 1
issue and is not claimed built by the definition.

**SupraSku boundary (owner, 2026-12-28): SupraSku is a listing
capability only.** It lists products for commercial display; it
does not own planning, delivery, tracking, the register, the
catalogue, or this hierarchy, and no SupraSku document, plan, or
product-listing surface is a planning mechanism. A listing may
carry a `PRD-` code; listing state never drives planning or
delivery.

## Verification note

- **Ownable capability count: 37.** SupraRSI (the agentic capability, RSIHub,
owner ruling 2026-12-11) is the 30th ownable capability — see
`docs/architecture/solution/suprarsi-solution.md`. SupraDoc (OpsHub; TekHub when added 2026-12-03)
was the 29th. SupraIVV (GRCHub; SecHub when added, owner direction 2026-12-15) is the 31st; SupraSrv (OpsHub, owner ruling 2026-12-15, issue #7779) is the 32nd.
SupraOps and SupraKit (both TekHub/CTO; scorecard collect/render
agree) reconcile the count from 32 to 34 — terminology README §20
records the total and names this document the count home requiring
reconciliation. SupraWay remains the catalogue of operating patterns, not an ownable
capability. Counted from `docs/supra/supralab.md` on main (naming
hierarchy §1 and layer matrix §2.1). SupraHub itself is not a capability.
- **Revision 2026-12-30 (owner direction, #7665):** SupraPri (GRCHub/CLO, privacy), SupraObs (TekHub/CTO, observability/monitoring), SupraBrk (TekHub/CTO, circuit breaker controlling SupraVia) created; count 34 → 37. No SupraGov/SupraTru created (future potential only).
- **Revision 2026-12-17 (owner ruling):** SupraAud and SupraIVV transferred SecHub → GRCHub; SupraDoc and SupraPub transferred TekHub → OpsHub, with TekHub retaining runtime stewardship (the SupraTik pattern); SupraPre remains GRCHub and SupraExe remains OpsHub, preserving separation of duties between GRC limits/verdicts and OpsHub execution. Ownership re-derived in §1, §3, and §6 (SecHub 2, GRCHub 4, OpsHub 5, TekHub 5 table assignments: 3 owned + SupraSet/SupraReg substrate stewardship). Rationale: GRCHub holds the independence triad (SupraPre limits before execution, SupraAud verdicts after, SupraIVV independent proof); OpsHub owns run-and-deliver end to end.
- **Revision 2026-12-15:** SupraWho ownership transferred TekHub (CTO substrate stewardship) → SecHub (CISO-bhdm) by owner ratification; ownership re-derived everywhere in this doc (TekHub 7, SecHub 3). SupraWho is identity-context only, consumed via port; who→allowed via SupraSec, audit via SupraAud — one security boundary, no duplicate logic.
- **Revision 2026-12-12 (#7634):** SupraSku ownership transferred ExpHub (CPO) → BizHub (CBO) on Ceos's direction; ownership re-derived everywhere in this doc (BizHub 3, ExpHub 1). ExpHub consumes SupraSku and renders its surfaces.
- **Per-capability roles read from each capability's own doc** in `docs/supra/` on main the same day (29 files, `supra*.md`); each role below is quoted or closely paraphrased from its doc, not recalled from memory.
- **Hub domains** from the hubs overview (`docs/supra/hubs/README.md`, consolidated from the former lane platform overview), re-fetched 2026-12-02.
- **Platform list and naming** from the user (recorded in `~/MEMORY.md`, 2026-12-02).
- **Repo layout** in §4 read from main the same day (GitHub contents API for `/` and `/src`, `wrangler.jsonc`).
- **Revision 2026-12-02:** no-dash naming rule applied to every identifier (directories, workers, bindings, routes); cloud-agnostic and technology-agnostic principle added (cloud-native, API-native, MCP-native, AI-native; composition over portable contracts — HTTP API, MCP, events — resolved through SupraReg; Cloudflare service bindings are a same-cloud optimization only, never the contract); `src/supra/` restructured to hold all 29 ownable capability implementations plus the SupraWay pattern catalogue (previously the five substrate capabilities only); new §6 Metrics (capabilities to hubs and hubs to capabilities, both directions), expanded §5 composition entry (thin router over portable contracts, client shell, orchestrator pattern), new §7 Planes (decided 2026-12-02: five planes, observability in the control plane), new §8 Considerations, new §9 World-class platforms (from the 2026-12-02 research report). **Addition 2026-12-02:** new §10 Requirements (13 requirements, REQ-1…REQ-13, synthesized from §9 only) and new §11 SupraWay catalogue (16 ways, SW-1…SW-16 — 11 per requirement area plus 5 per substrate capability, drafted 2026-12-02), with the REQ↔SW mapping in both directions. **SupraWay reclassified in this revision:** it is the pattern catalogue, not an ownable capability — removed from the ownership table, §3A/§3B, and the assigned count. **Ownership decisions ruled 2026-12-02:** SupraSim → InvHub (simulation is part of the investment strategy lifecycle; GRCHub's SupraAud keeps the verdict), SupraRec → WisHub (the ledger contract follows the data store, not the engine), SupraBox → InvHub (the sandbox's main use is evaluation in the investment pipeline; SupraBox is sandboxing, not research), SupraWay catalogue stewarded by OrgHub (operating-model design steward, not a capability owner). **29 of 29 ownable capabilities assigned; zero unassigned.** (SupraDoc,
TekHub, 2026-12-03 — the 29th.) **Addition 2026-12-02:** new §12 Extensibility, customization, enhancement, and plug-ins — the four terms defined distinctly with their mechanisms, plus the what-else-to-consider list; whether plug-ins are first party only or open to partners is left open (Open questions 3), as is plug-in ownership (Open questions 4). **Revision 2026-12-02:** SupraBox → InvHub (decided; ownership re-derived everywhere — TekHub 8, InvHub 4); observability now includes performance profiling (Pyroscope from Grafana as the example); public route shape decided — one subdomain per hub; five named SupraWays drafted, one per substrate capability (SW-12…SW-16); SupraHub's own Clean Core grading defined (levels A–D, §10). **Addition 2026-12-02:** new §13 Personas — CX/UX/DX classification per hub (a hub can serve more than one persona; ExpHub as the shell serves all three) plus six additional personas (end customers, tenant administrators, auditors and regulators, AI agents, support and customer success, service accounts and integrations). **Addition 2026-12-02:** new §14 Further considerations — a platform of platforms, especially an agentic one (14 considerations; 1 covered, 8 partially covered, 5 open). **Addition 2026-12-02:** new §15 System quality attributes — portability, interoperability, extensibility as first-class (§15.1); the common subsets recorded verbatim (RASUI, FURPS, Agility, RASR, ACID, RAMS, Dependability) with SupraHub landings (§15.2); 36 further attributes grounded one line each (§15.3); source https://en.wikipedia.org/wiki/List_of_system_quality_attributes. **Addition 2026-12-02:** new §15.4 Alignment with ISO/IEC 9126 and the non-functional requirement taxonomy — 6 characteristics + 27 sub-characteristics mapped (15 full, 10 partial, 2 gaps: maturity, attractiveness); 25010 succession noted (9126 replaced by ISO/IEC 25010:2011); NFR execution/evolution split, four common classifications, and the measurement rule mapped; sources https://en.wikipedia.org/wiki/ISO/IEC_9126 and https://en.wikipedia.org/wiki/Non-functional_requirement. **Addition 2026-12-02:** new §16 Self-service — platform engineering and the agentic equivalent (§16.1 maps the discipline to SupraHub: the IDP is SupraHub itself with TekHub as the platform team, SupraReg/SupraExp/SupraVia as the self-service surface, SupraSet/SupraFlo/SupraSec as the machinery, and the named SupraWays as the golden paths; §16.2 defines the agentic equivalent — an agent that discovers in SupraReg, is decided by SupraSec policy, carries a scoped SupraWho context, runs in SupraBox where untrusted, and delivers through SupraPub, with humans approving only the exceptions); source https://en.wikipedia.org/wiki/Platform_engineering. **Addition 2026-12-02:** new §17 Agentic goals and skills — S.M.A.R.T. agentic goals (§17.1, five letters each grounded in SupraHub, validated at registration and judged at completion) and skills used by PortThink agents (§17.2; "PortThink agent" is PROPOSED terminology, flagged for confirmation — the doc does not name PortThinkWorkflow anywhere else; skills are versioned artifacts recorded in SupraRec as provenance, distinct from SupraSyn tools; RSIHub stewards the skill catalogue, grounded in hubs/README.md §3 and §3A). **Addition 2026-12-02:** seven Mermaid diagrams (GitHub renders Mermaid natively): (1) hub ↔ capability ownership in §3; (2) multi-worker composition in §5 after §5.1; (3) a run's journey in §5 after §5.3; (4) the five planes in §7; (5) how a customer product is composed at the end of §5; (6) agent self-service in §16 after §16.2; (7) the agentic goal loop in §17 after §17.1. **Revision 2026-12-02:** directory change deferred — §4 states explicitly that the target structure is the target for the hub-by-hub migration, not the current state (no directory change now; build the capabilities, remove redundancies/duplications, build one of everything, make it work; platforming decisions later); Open question 2 records the hub-by-hub ruling with "which hub first" still open. **Addition 2026-12-04:** new §2.2 (four platform-wide shared capabilities beyond the five substrate capabilities: SupraPub, SupraPay, SupraVia, SupraSku — consumed through ports), new §3C (capability groups by function), new §4 Principle 6 (module resolution: one barrel per capability, one alias map, one registry in SupraReg, enforced by lint); five SupraWays in supraway.md (Isolate, Consume, Compose, Unify, Reside — unnumbered; SW-19+ numbering is a follow-up decision). Granularity ruled logical (user, 2026-12-04): a platform/capability is one logical unit that may deploy across one or many physical workers; "one Worker per hub" is the physical deployment shape, not a logical constraint.

## Naming convention

- **Capabilities start with Supra, platforms end with Hub.** A reader can tell at a glance: SupraSec is a capability, SecHub is a platform.
- **Platform stems are three letters** (Org, Biz, Exp, Ops, Tek, Wis, RSI, Fin, GRC, Inv, Sec), except where the stem is an established acronym (RSI, GRC).
- **No dashes in any name.** Every identifier is a single token with no dashes: directories (`src/platforms/orghub/`, `src/supra/suprasec/`), worker names (the lowercase hub name, e.g. `orghub`; the composition worker is `suprahub`), service-binding names where a same-cloud optimization is used (the uppercase hub name, e.g. `ORGHUB`), and subdomain labels and route segments (the lowercase hub name — the subdomain label, e.g. `orghub` in `orghub.agent.openaimp.com`, and the path segment, e.g. `/orghub`). The rule covers every new name. The one pre-existing exception is the current single Worker name `ai-search-agent`, which predates the rule.
- **Cloud-agnostic and technology-agnostic.** The platform is cloud-native, API-native, MCP-native, and AI-native. Hubs talk to each other over portable contracts — HTTP APIs, MCP, and events, resolved through SupraReg — so a hub can deploy on any cloud. Cloudflare service bindings are a same-cloud optimization only, never the contract, and are labeled as such wherever mentioned.
- **"Multi-worker" means one deployable worker per hub.** Not async background workers: each hub is a deployable unit with its own worker, and SupraHub is the composition of those eleven workers plus the `suprahub` composition worker.
- **Executives own the platforms.** Each platform deploys on its own worker with its own codebase directory (a subset of the codebase). SupraHub composes the platforms; each platform is a consumer/producer of the others.

## 1. Ownership — the 11 hubs

| Hub | Owner executive | Domain | Owns (capabilities) | Absorbed functions |
|---|---|---|---|---|
| [OrgHub](hubs/orghub.md) | CEO | Organization and strategy | None of the 37 (see note) | People/agents workforce |
| [BizHub](hubs/bizhub.md) | CBO | Business architecture and commercial | SupraSoc, SupraMkt, SupraSku | — |
| [ExpHub](hubs/exphub.md) | CPO | Product and experience | SupraExp | — |
| [OpsHub](hubs/opshub.md) | COO | Operations and service-delivery | SupraExe, SupraTik, SupraSrv (owner ruling 2026-12-15), SupraDoc, SupraPub (owner ruling 2026-12-17; TekHub stewards runtime) | — |
| [TekHub](hubs/tekhub.md) | CTO | Technology and engineering | SupraFlo, SupraQue, SupraVia, SupraOps, SupraKit, SupraObs, SupraBrk (+ substrate stewardship of SupraSet, SupraReg; runtime stewardship for the OpsHub scheduling/report/delivery runtimes — see notes) | — |
| [WisHub](hubs/wishub.md) | CDO | Data and knowledge | SupraTap, SupraKno, SupraLin, SupraRec | — |
| [RSIHub](hubs/rsihub.md) | CAIO | AI, agent, and improvement | SupraSyn, SupraRSI | — |
| [FinHub](hubs/finhub.md) | CFO | Finance and capital | SupraPay, SupraRev, SupraSub | — |
| [GRCHub](hubs/grchub.md) | CLO | Legal, risk, compliance, governance | SupraPre, SupraAud, SupraIVV, SupraPri (owner ruling 2026-12-17; SupraPri 2026-12-30) | Compliance, risk, gov |
| InvHub | CIO | Investment and portfolio | SupraCap, SupraRes, SupraSim, SupraBox | Research | [hubs/invhub.md](hubs/invhub.md) |
| SecHub | CISO | Security and trust | SupraSec (substrate steward), SupraWho (owner-ratified 2026-12-15) | — | [hubs/sechub.md](hubs/sechub.md) |

> **Hub documents:** each hub is defined once in its own document (`docs/supra/hubs/<hub>.md`) — hub, capabilities owned, generated gateway operations, deployment, ownership — indexed from this table. Capability detail stays in capability documents; nothing duplicated. First: [SecHub](hubs/sechub.md) (2026-12-13). Second: [InvHub](hubs/invhub.md) (2026-12-20, #7725). OrgHub, TekHub, OpsHub, and BizHub consolidated 2026-12-22 from the lane platform documents (documentation reorganization slice 2, #8051), with the hubs overview at [hubs/README.md](hubs/README.md); [GRCHub](hubs/grchub.md) and [OpsHub](hubs/opshub.md) indexed 2026-12-17 (hub reallocation); WisHub, RSIHub, and FinHub hub documents completed 2026-12-28 under #7665 (Cycle 1 corrected mapping); every hub now has its hub document.

Notes on ownership:

- **OrgHub owns none of the 37 counted ownable capabilities.** SupraRef (`docs/supra/supraref.md`) is a draft not yet landed: OrgHub/CEO owns it, with WisHub/CDO inputs, and it is not counted in the 37 until it lands — when it lands the count home and this mapping update in the same PR. Its domain is strategy, objectives, and the workforce — exercised through other capabilities (SupraKno for evidence, SupraRev for realized benefits, SupraAud for verdicts), not through a SupraHub capability of its own. This is a finding, not a gap: not every hub owns a capability; some hubs are pure consumers and orchestrators. (OrgHub stewards the SupraWay catalogue — see §2.1 — which is stewardship of the pattern list, not ownership of a capability.)
- **SupraTik, SupraDoc, SupraPub — OpsHub-owned, TekHub stewards the runtime** (SupraTik owner ruling 2026-12-12; SupraDoc/SupraPub owner ruling 2026-12-17). Ownership sits with the COO; TekHub operates the scheduler, report-generation, and delivery runtimes as part of the shared runtime.
- **GRCHub assurance triad** (owner ruling 2026-12-17): SupraPre sets limits before execution, SupraAud renders verdicts after, SupraIVV proves change correctness independently of the builder. SupraExe remains OpsHub-owned so the limit-setter and judge do not own the executor (separation of duties).
- **TekHub holds the shared runtime.** hubs/README.md §3: "CTO provides shared runtime and engineering infrastructure." That is why the execution, scheduling, transport, ingress, delivery, and substrate capabilities live there — they are the runtime every other hub runs on.
- **SupraRec — WisHub** (decided 2026-12-02: the ledger contract follows the data store, not the engine). All five substrate capabilities now have a named steward in §2.
- **SupraBox — InvHub** (decided 2026-12-02: the sandbox's main use is evaluation in the investment pipeline; SupraBox is sandboxing, not research).
- **All 37 ownable capabilities are assigned; none are open.** Assigned ownership covers 37 of 37 ownable capabilities. SupraOps and SupraKit are TekHub/CTO-owned, reconciling the count home to the terminology total of 37. (SupraRSI, RSIHub, owner ruling 2026-12-11 — the 30th. SupraIVV, GRCHub (SecHub when added, owner direction 2026-12-15; transferred 2026-12-17) — the 31st: independent verification & validation, selective capability suites; program #7770, design `docs/architecture/solution/supraivv-solution.md`. SupraSrv, OpsHub, owner ruling 2026-12-15, the 32nd: shared serve (pull) capability, one serve pull path for all hubs; issue #7779, record `docs/supra/suprasrv.md`.)

The base platform composed from §2, §2.2, and the TekHub shared runtime is **SupraPod** — defined in [`suprapod.md`](suprapod.md), with the remaining capabilities as buyable extensions.

The base platform composed from §2, §2.2, and the TekHub shared runtime is **SupraPod** — defined in [`suprapod.md`](suprapod.md), with the remaining capabilities as buyable extensions.

## 2. Common capabilities — the shared substrate

The five capabilities below are the shared substrate: common capabilities every platform needs. They are **defined and built once and only once**, with their **SupraWay** — the named operating pattern for how to build, maintain, and use each one — and **consumed by every hub**. They are stated once here and not repeated under every hub in §3.

| Capability | Stated role (from its doc) | Steward hub |
|---|---|---|
| SupraSec | "Security and trust: identity, access, membership, policy enforcement, threat detection, and secrets (storage, rotation, scoped issuance). It guards the platform." | **SecHub** — suprasec.md names the CISO boundary (hubs/README.md §2) |
| SupraReg | "Registry discipline: every platform-selectable thing has one registered identity, one validating reader, and one resolution path." | **TekHub** — platform infrastructure; the capability registry is the platform's identity system for things |
| SupraSet | "One canonical definition per configurable value, one resolution path per value, and operator-manageable settings instead of code edits." | **TekHub** — configuration resolution is shared runtime |
| SupraRec | "The platform's single run-ledger contract: what a run record is, what each stage must record about its own work, where those records live." | **WisHub** — decided 2026-12-02: the ledger contract follows the data store, not the engine |
| SupraWho | "The validated context that answers who is executing, by whom the work was initiated or delegated, whom the execution is for, and whose tenant/workspace/account scope it runs under." | **SecHub** — owner-ratified 2026-12-15 (transferred from TekHub substrate stewardship); the carrier contract (`src/security/executionContext.ts`); SupraSec decides the trust policy it carries, SupraAud audits it |

SupraWay for the substrate: SupraWay "owns the catalogue of ways of working in SupraHub: the named operating patterns by which SupraStack capabilities are combined for a run, a door, a schedule, a payment, a research loop, or a human approval." The substrate capabilities are built, maintained, and used under named patterns from that catalogue (determinism, dispatch, residency, exec-mode, attendance, agent-backed/HITL, paid/saga variations). The catalogue as read names patterns by combination (for example the paid way, and HITL as landed in specific payment/saga/trade flows). §11 now names one way per substrate capability (SW-12…SW-16, drafted 2026-12-02 — the names are a draft for the user to correct) alongside the ways per requirement area (SW-1…SW-11). SupraWay is the catalogue itself, not a capability: it has no implementation to own and no hub owns it as a capability; OrgHub stewards the list (§2.1).

Governing rule (supralab.md §1.1): every capability change is full-stack and platform-wide by default — defined once, implemented once and only once, reused without duplication across every surface it touches. A local copy, parallel implementation, or second registry/config/ledger/door/context path is drift even when it works.

### 2.1 SupraWay catalogue steward — OrgHub (decided 2026-12-02)

SupraWay is the catalogue of named operating patterns — not a capability, not ownable, with no implementation to own. **Decided 2026-12-02: OrgHub stewards the catalogue**, as the operating-model design steward — enterprise operating-model design is the CEO platform's framework. This is stewardship of the pattern list, not ownership of a capability: SupraWay remains reclassified as the catalogue, not an ownable capability. Each individual pattern is owned by the hub or hubs whose capabilities it combines — pattern ownership follows the capabilities, not the catalogue.

### 2.2 Platform-wide shared capabilities — consumed through ports

Beyond the five substrate capabilities (§2), eight more are consumed by
every platform through ports — no platform builds its own ledger, registry,
config, identity, delivery, payment leg, routing, product catalog,
report-generation path, subscription/entitlement path, or experience
shell:

| Capability | Shared role |
|---|---|
| SupraPub | The one delivery/publishing path for run outputs. |
| SupraPay | The one payment leg. |
| SupraVia | The one routing/ingress discipline: named doors. |
| SupraSku | The one product catalog. |
| SupraTap | The one data-ingestion path — providers, feeds, universes, stored copies. Shared, not substrate (owner ruling 2026-12-13): not every platform needs market data, but no platform builds its own ingestion. |
| SupraDoc | The one report-generation path: every consumer needs its output rendered and none may build its own renderer; SupraPub delivers what SupraDoc generates. |
| SupraSub | Subscriptions and entitlements: the shared commercial core — what a consumer's plan includes, checked the same way for every capability. |
| SupraExp | The experience shell: every capability's surface renders through the one shell over the same doors. |

Rule: a platform consumes these through their port contracts only. A local
copy, parallel implementation, or second ledger/registry/config/door/context/
report-generation/subscription/experience-shell path is drift even when
it works (supralab.md §1.1).

Portability: the same port-first shape governs all code, not just these
capabilities. ADR 0043 (portable core, thin platform shell, WASM as a
target) states it: a portable core over ports, thin platform adapters, a
thin composition root per platform, services interoperating over HTTP/JSON
and MCP/JSON-RPC. No DO use is permanent — a Durable Object is just code,
so anything it does can be done outside it. All new code is built in this
shape; existing code migrates gradually to it.

## 3. Hub ↔ capability mapping

Reading rules: **Owns** = the capability's home — the hub that defines, builds, and maintains it, once and only once. **Consumes** = the hub's domain work uses the capability; it does not own it. The owning hub is the steward; the implementation lives in `src/supra/<capability>/` (§4), never in a hub directory. **Record home vs actor, kept distinct:** SupraLin traces *over* SupraRec records and never owns the ledger; SupraPub publishes outputs while SupraRec records the delivery evidence; SupraExe places orders while SupraCap decides allocation; SupraRes runs screens while SupraRec records what ran; SupraKno stores reports while SupraRec records the runs that produced them.

**Platform-wide consumption**, stated once: **SupraFlo** (the only executor), **SupraVia** (every entry goes through a generated gateway operation), **SupraQue** (stage events and triggers), **SupraPub** (every completed run's outputs), **SupraDoc** (every run's report outputs are generated through it), and **SupraExp** (every capability's surface renders through it) are consumed by **all 11 hubs**. The five substrate capabilities (§2) are likewise consumed by all hubs. Only domain-specific consumption is listed per hub below.

### 3A. Per hub: owns vs consumes

#### OrgHub — CEO, organization and strategy (owns people/agents workforce)

- **Owns: none of the 37** (see §1 note).
- **Stewards:** the SupraWay pattern catalogue (§2.1) — stewardship of the pattern list, not ownership of a capability.
- **Consumes (domain-specific):** SupraKno (strategy evidence, searchable institutional record), SupraRev (realized benefits and revenue by channel), SupraAud (verdicts on outcomes and track records), SupraRes (research artifacts informing strategy).

#### BizHub — CBO, business architecture and commercial

- **Owns:** **SupraSoc** — "growth through people: the referral program and the social pipeline." A commercial growth motion (a user bringing the next user); ExpHub renders its surfaces. **SupraMkt** — "marketing: the demand side of the platform. Ads, the curated partner marketplace, developer sponsorships, and the deal feed." Demand generation is commercial; ExpHub renders the surfaces. **SupraSku** — product listing only (owner, 2026-12-28): listed products and listing codes for commercial display. It does not own planning, delivery, tracking, or the product/feature/capability mapping (hierarchy section above); ExpHub renders its listing surfaces.
- **Consumes (domain-specific):** SupraRev (revenue by channel for business cases), SupraSub (subscription and billing servicing for commercial plans), SupraPay (the payments leg behind commercial transactions), SupraKno (market and customer evidence).

#### ExpHub — CPO, product and experience

- **Owns:** **SupraExp** — "the UX platform — the human-facing surface of SupraHub… the place where a person sees, steers, and approves everything the other twenty-eight capabilities do." Programme: UX as a platform/product (#3695).
- **Consumes (domain-specific):** SupraSku (product listing rendered as product surfaces; listing only, never planning/delivery state), SupraReg (picker/vocabulary readers rendered as UX pickers), SupraSet (settings surfaces over SupraSet's key lists), SupraKno (reports and search rendered for the human), SupraAud (verdicts rendered), SupraLin (lineage rendered), SupraPub (delivery state rendered and gathered).

#### OpsHub — COO, operations and service-delivery

- **Owns:** **SupraTik** — "temporal scheduling: cron triggers, schedule ticks, cadence. It owns when work starts and nothing else." One scheduler (ADR 0042). COO-owned (Operations platform); TekHub stewards its runtime (owner ruling 2026-12-12). **SupraExe** — "broker order execution: orders and fills. It performs the broker-order side effect as an authorized step within a SupraFlo run — not as a second engine." hubs/README.md §4 assigns the execution-and-reconciliation stage lead to COO / trading operations. InvHub requests the orders (it owns the mandate); OpsHub performs them. SupraPre gates them; SupraCap sizes them. **SupraSrv** — "the one shared retrieval service by which a stored artifact is handed over on request" (pull; owner ruling 2026-12-15). **SupraDoc** — "one report-generation capability: a parameterized engine producing reports in different formats and types" (owner ruling 2026-12-17; TekHub stewards its runtime). **SupraPub** — "the one delivery/publishing path for run outputs: resolving whether a completed run output should be published, sending it through the configured channels, and recording the outcome as evidence" (owner ruling 2026-12-17; TekHub stewards its runtime). Record home for delivery evidence is SupraRec.
- **Consumes (domain-specific):** SupraPre (risk refusals on execution, by name), SupraCap (allocation decisions to execute), SupraRec (run/stage records for operational reconciliation).

#### TekHub — CTO, technology and engineering

- **Owns:** **SupraFlo** — "the entire workflow capability of SupraHub: durable, controllable execution of every job family as data — define once, run in a chosen residency, pause/resume/cancel/retry/replay with one ledger." hubs/README.md §3 names the one workflow engine "a shared Technology Platform product (owner: Technology Platform, the CTO shared runtime)." SupraFlo is the **only executor**. **SupraQue** — "event-driven transport: queues, events, and DLQs. Work signals travel through SupraQue… it never executes anything." **SupraVia** — "ingress: the gates through which work, requests, and signals enter SupraHub. A request enters through a named generated gateway operation." **SupraOps** — delivery automation and the one generation pipeline: CI/CD machinery, Policy Gate execution, SupraOps QA, and generation from capability definitions. **SupraKit** — toolkit capability: reusable kits/scaffolds generated from capability definitions. Both TekHub/CTO-owned (scorecard collect/render agree). **SupraDoc, SupraPub** — runtime stewardship only; owned by OpsHub (COO), owner ruling 2026-12-17. **SupraSet, SupraReg** — substrate stewardship (§2). SupraWho transferred to SecHub/CISO by owner ratification 2026-12-15. **SupraTik** — runtime stewardship only; owned by OpsHub (COO), owner ruling 2026-12-12.
- **Consumes (domain-specific):** SupraPre (the engine honors refusals), SupraSyn (synthesized tools land in engineering), SupraLin (observability of the engine over SupraRec records).

#### WisHub — CDO, data and knowledge

- **Owns:** **SupraTap** — "market-data ingestion and normalization: providers, feeds, universes/index lists, and feature inputs. It holds provider data and its stored copies." hubs/README.md §1 (CDO): "Ingest and classify data." **SupraKno** — "institutional memory: reports, search, and stored knowledge. It is the searchable record." hubs/README.md §1 (CDO): "curate knowledge." **SupraLin** — "lineage, observability, and audit trace over SupraRec records: the trace from decision to record. It observes and traces; it never executes and it does not own the run ledger. The ledger is SupraRec's — SupraLin walks it, it does not write it." **SupraRec** — "the platform's single run-ledger contract: what a run record is, what each stage must record about its own work, where those records live." Decided 2026-12-02: the ledger contract follows the data store, not the engine.
- **Consumes (domain-specific):** SupraFlo (ingestion and curation jobs run on it), SupraQue (ingest and change events). Data flow: SupraTap → SupraRes.

#### RSIHub — CAIO, AI agent and improvement

- **Owns:** **SupraSyn** — "tool and code synthesis: agents writing, testing, and registering new tools, parsers, and indicators." **Not available as a controlled capability today** (suprasyn.md). The synthesis loop is the improvement loop's tooling arm, hence CAIO. **SupraRSI** — "the agentic capability: owns the agentic lifecycle, architecture, capabilities, tools, runtime, channels, MCP client, and agent skills" (owner rulings 2026-12-11 and 2026-12-12; design record `docs/architecture/solution/suprarsi-solution.md`, ways suprarsi-SW-1…suprarsi-SW-3). Agent skills — skills about the platform and any skill an agent needs to acquire — belong to RSIHub under SupraRSI, owned, not stewardship-only (§17.2); recursive self-improvement creates skills through the sandbox agent, with governed, human-approved promotion, never automatic. Agents stay thin reasoning over deterministic capabilities; SupraRSI owns the agentic layer around them, consuming substrate and TekHub runtime through ports, never duplicating them.
- **Consumes (domain-specific):** SupraSim (evaluation results feed improvement), SupraAud (verdicts feed improvement), SupraKno (institutional memory feeds the loop), SupraRes (research artifacts feed the loop), SupraBox (isolated sandboxes for candidate evaluation).

#### FinHub — CFO, finance and capital

- **Owns:** **SupraPay** — "the one payments path: how a priced action is gated, charged or covered, verified, receipted, compensated when the paid work cannot start, and reconciled against the payments ledger." **SupraRev** — "revenue reporting: what the platform earned, from which channels, in which amounts." It reports revenue; it does not collect it (SupraPay), allocate it (SupraCap), or judge performance (SupraAud). **SupraSub** — "billing servicing: subscriptions, invoices, and refunds as a commercial surface." Invoices and refunds are financial records; BizHub consumes the commercial plans, SupraPay moves the money.
- **Consumes (domain-specific):** SupraCap (allocation context for finance), SupraExe (fills for reconciliation), SupraRec (financial evidence in the ledger), SupraSku (products billed).

#### GRCHub — CLO, legal, risk, compliance, governance (owns compliance, risk, gov)

- **Owns:** **SupraPre** — "deterministic pre-execution and real-time risk: limits, circuit breakers, kill switches. Its product is the refusal, by name." Risk limits and kill switches are the risk-governance function; hubs/README.md §2 (CRO): "monitor limits." The CLO hub owns risk per the consolidation ruling. **SupraWho** — "the validated execution-context carrier: who is executing, by whom initiated or delegated, for whom, under which tenant/workspace/account scope" (owner-ratified SecHub/CISO ownership 2026-12-15, program #7682; identity-context only, consumed via port — who→allowed via SupraSec, audit via GRCHub-owned SupraAud).
- **Consumes (domain-specific):** SupraAud (verdicts and audit records for security decisions), SupraIVV (independent verification evidence), SupraLin (observability for assurance), SupraRec (audit evidence), SupraVia (ingress gates under enforcement), SupraBox (isolated sandboxes for assurance work).

### 3B. Per capability: owner + consumers (reverse index)

"All hubs" means every hub consumes it (substrate §2, or platform-wide consumption stated at the top of §3). Only domain-specific consumers are listed otherwise.

| Capability | Layer | Owning hub | Consuming hubs | Role (one line, from its doc) |
|---|---|---|---|---|
| SupraFlo | Orchestration Core | TekHub | All hubs | The only executor: durable, controllable execution of every job family as data |
| SupraTik | Orchestration Core | OpsHub | All hubs that schedule work (primary: InvHub, RSIHub) | Temporal scheduling: owns when work starts and nothing else (TekHub stewards runtime, owner ruling 2026-12-12) |
| SupraQue | Orchestration Core | TekHub | All hubs | Event-driven transport: queues, events, DLQs; carries signals, executes nothing |
| SupraTap | Data & Features | WisHub | InvHub, RSIHub | Market-data ingestion and normalization; holds provider data and stored copies |
| SupraBox | Platform Core | InvHub | RSIHub, SecHub | Isolated sandbox compute for research, evaluation, and agent work |
| SupraSim | Research & R&D | InvHub | RSIHub, SecHub | Strategy evaluation and simulation before capital is risked |
| SupraKno | RSI & Evolution | WisHub | OrgHub, ExpHub, RSIHub, GRCHub, InvHub | Institutional memory: reports, search, stored knowledge |
| SupraAud | RSI & Evolution | GRCHub | OrgHub, InvHub, RSIHub, ExpHub, SecHub | Performance evaluation and alpha-decay auditing; judges with verdicts |
| SupraSyn | RSI & Evolution | RSIHub | TekHub | Tool and code synthesis (not a controlled capability today) |
| SupraRSI | RSI & Evolution | RSIHub | All hubs that start agentic tasks | Agentic lifecycle, tools, skills, channels, runtime, MCP client; model access by configuration |
| SupraExe | Live Execution | OpsHub | InvHub, FinHub, GRCHub | Broker order execution: orders and fills, as a step inside a SupraFlo run |
| SupraCap | Live Execution | InvHub | FinHub, OpsHub, GRCHub | Capital and position allocation; sizes, never places an order |
| SupraPre | Safety & Audit | GRCHub | InvHub, OpsHub, RSIHub | Deterministic pre-execution and real-time risk; its product is the refusal, by name |
| SupraRec | Safety & Audit | WisHub | All hubs except WisHub (owner) | The one ledger: run-record and stage-record contract, D1 home, D1→R2 linkage |
| SupraSet | Platform Core | TekHub | All hubs | One configuration: canonical values, one resolution path |
| SupraReg | Platform Core | TekHub | All hubs | One registry: registered identities, validating readers, canonical resolution |
| SupraPub | Orchestration Core | OpsHub | All hubs | One delivery/publishing path for run outputs |
| SupraDoc | Orchestration Core | OpsHub | All hubs | One report-generation capability: parameterized engine producing reports in different formats and types |
| SupraWho | Platform Core | SecHub | All hubs | One execution-context carrier (validated actor/tenant/task/run/trace context) |
| SupraPay | Live Execution | FinHub | BizHub, ExpHub, OpsHub | One payments path: gate, charge/cover, verify, receipt, compensate, reconcile |
| SupraVia | Platform Core | TekHub | All hubs | One ingress discipline: named generated gateway operations, explicit routes, fail-closed unmatched paths |
| SupraLin | Safety & Audit | WisHub | GRCHub, SecHub, RSIHub, ExpHub, TekHub | Lineage, observability, audit trace *over* SupraRec records; never owns the ledger |
| SupraSec | Safety & Audit | SecHub | All hubs | Security and trust: identity, access, membership, policy enforcement, threat detection |
| SupraExp | Experience | ExpHub | All hubs | The UX platform: the human-facing surface of SupraHub |
| SupraSku | Product Management | BizHub | ExpHub, FinHub | Product listing only: listed products and listing codes; no planning, delivery, or tracking |
| SupraRes | Research & R&D | InvHub | RSIHub, ExpHub | Screening and research: screens, hypotheses, research artifacts, discovery runs |
| SupraRev | Product Management | FinHub | BizHub, OrgHub, ExpHub | Revenue reporting: what the platform earned, from which channels, in which amounts |
| SupraSoc | Experience | BizHub | ExpHub | Referrals and social: the referral program and the social pipeline |
| SupraSub | Live Execution | FinHub | BizHub, ExpHub | Billing servicing: subscriptions, invoices, refunds |
| SupraMkt | Product Management | BizHub | ExpHub, OrgHub | Marketing: ads, curated partner marketplace, developer sponsorships, deal feed |
| SupraIVV | Safety & Audit | GRCHub | All hubs | Independent verification & validation: selective capability suites, pins, preflight, nightly verdicts |
| SupraSrv | Platform Core | OpsHub | All hubs | One serve (pull) path for all hubs: shared serve capability (owner ruling 2026-12-15, issue #7779); record `docs/supra/suprasrv.md` |
| SupraOps | Platform Core | TekHub | All hubs | Delivery automation and the one generation pipeline: CI/CD machinery, Policy Gate execution, SupraOps QA, generation from capability definitions |
| SupraKit | Platform Core | TekHub | All hubs | Toolkit capability: reusable kits/scaffolds generated from capability definitions |

Ownership count: 37 of 37 assigned; 0 open. Per hub: TekHub 9, WisHub 4, FinHub 3, ExpHub 1, BizHub 3, InvHub 4, SecHub 2, GRCHub 4, OpsHub 5, RSIHub 2, OrgHub 0 (OrgHub stewards the SupraWay catalogue, §2.1 — not a capability).

```mermaid
flowchart TD
  subgraph orghub["OrgHub — CEO"]
    orgnote["Stewards the SupraWay catalogue — owns no capability"]
  end
  subgraph bizhub["BizHub — CBO · 3 owned"]
    suprasoc["SupraSoc"]
    supramkt["SupraMkt"]
    suprasku["SupraSku"]
  end
  subgraph exphub["ExpHub — CPO · 1 owned"]
    supraexp["SupraExp"]
  end
  subgraph opshub["OpsHub — COO · 5 owned"]
    supraexe["SupraExe"]
    supratik["SupraTik"]
    suprasrv["SupraSrv"]
    supradoc["SupraDoc"]
    suprapub["SupraPub"]
  end
  subgraph tekhub["TekHub — CTO · 7 assigned"]
    supraflo["SupraFlo"]
    supraque["SupraQue"]
    supravia["SupraVia"]
    suprareg["SupraReg"]
    supraset["SupraSet"]
    supraops["SupraOps"]
    suprakit["SupraKit"]
  end
  subgraph wishub["WisHub — CDO · 4 owned"]
    supratap["SupraTap"]
    suprakno["SupraKno"]
    supralin["SupraLin"]
    suprarec["SupraRec"]
  end
  subgraph rsihub["RSIHub — CAIO · 2 owned"]
    suprasyn["SupraSyn"]
    suprarsi["SupraRSI"]
  end
  subgraph finhub["FinHub — CFO · 3 owned"]
    suprapay["SupraPay"]
    suprarev["SupraRev"]
    suprasub["SupraSub"]
  end
  subgraph grchub["GRCHub — CLO · 3 owned"]
    suprapre["SupraPre"]
    supraaud["SupraAud"]
    supraivv["SupraIVV"]
  end
  subgraph invhub["InvHub — CIO · 4 owned"]
    supracap["SupraCap"]
    suprares["SupraRes"]
    suprasim["SupraSim"]
    suprabox["SupraBox"]
  end
  subgraph sechub["SecHub — CISO · 2 owned"]
    suprasec["SupraSec"]
    suprawho["SupraWho"]
  end
```

*Figure: hub ↔ capability ownership.*

### 3C. Per function: capability groups

- Orchestration: SupraFlo, SupraTik, SupraQue
- Data: SupraTap
- Research: SupraBox, SupraSim, SupraRes
- RSI: SupraKno, SupraAud, SupraSyn (not available as a controlled
  capability today), SupraRSI
- Live: SupraExe, SupraCap
- Safety: SupraPre, SupraLin, SupraSec
- Platform: SupraExp, SupraRec, SupraSet, SupraReg, SupraPub, SupraWho,
  SupraPay, SupraVia, SupraSku, SupraDoc, SupraSrv, SupraOps, SupraKit
- Commercial: SupraRev, SupraSoc, SupraSub, SupraMkt

37 ownable capabilities. SupraWay is the pattern catalogue (§2.1), not a
capability, and is not counted here.

### 3.1 Generalization vs specialization

Every piece of work on a job is one of two kinds, and every issue says which:

- **Generalization** — work that improves a SupraHub capability. It lands in the
  capability (its `src/supra/<capability>/` home, or the capability's named store),
  and every job that uses the capability benefits from it. A generalization names
  the capability it improves.
- **Specialization** — work that is specific to one job: the job's own stage bodies,
  its definition, its shapes. It stays with the job and is never copied into another
  job; if a second job needs the same thing, the shared part is lifted into the
  capability as a generalization instead.

The rule, for every issue created: check the existing issues first — no duplicates.
The issue body names the split: which parts generalize into which named capability,
and which parts are job-specific specializations. An issue that is both names both
halves. The split is what keeps one of everything: the engine gains the mechanism
once, the job keeps only its stage bodies.

Example (OODA conformance plan): #6892's generic stage-port resolver and wiring
generalize into SupraFlo; the six research stage bodies are OODA specializations.
#6441's leaf minter generalizes into SupraFlo; the research id form is the
specialization. #6369's stage-evidence join generalizes into SupraRec; the research
evidence shape is the specialization.

## 4. Folder structure

### Current state (read from main, 2026-12-02)

- One Worker: `ai-search-agent` (`wrangler.jsonc`, `main: src/server.ts`, custom domain `agent.openaimp.com`, `workers_dev: false`).
- `src/` holds ~45 top-level directories, domain-mixed, not hub-partitioned (`agents`, `services`, `workflows`, `data`, `security`, `trading`, `payments`, `client`, `rsi`, `observability`, `ports`, `telemetry`, `gateway`, `mcps`, `a2a`, `actors`, `breakers`, `enrichment`, `events`, `features`, `memory`, `messaging`, `mlsecops`, `models`, `orchestrations`, `orm`, `outcomes`, `patterns`, `privacy`, `qa`, `retrieval`, `schedule`, `server`, `shared`, `theme`, …). `src/services` alone holds 368 entries. Nothing in the layout names a hub.
- Shared bindings the whole Worker carries today: D1 `AGENT_DB` (`agentdb` — "D1 is the system of record for durable application data", ADR 0040), R2 `REPORTS_BUCKET` (`iros`), Analytics Engine dataset, Durable Objects (`ORCHESTRATOR_AGENT`, `PaymentsAgent`, …), Workflows bindings (`JOB_PIPELINE_WORKFLOW`, `TRADE_WORKFLOW`, `PAYMENT_WORKFLOW`, `SAGA_WORKFLOW`, `DISCRETE_JOB_WORKFLOW`).

### Directory change — deferred (decided 2026-12-02)

**No directory change now.** The target structure below is the target for the hub-by-hub migration, not the current state. The current state remains the single Worker with domain-mixed `src/` (above). The work now is building the capabilities, removing redundancies and duplications, and building one of everything — make it work first. Multi-worker and directory change happen hub-by-hub later, after the capabilities are built once and deduped; platforming decisions come later. A hub's domain code moves into its directory and capability code into `src/supra/<capability>/` when that hub's worker is cut over — hub by hub, not all at once.

### Target structure

```text
src/
├── supra/                  # ALL 37 ownable capabilities — ONE implementation each, stewarded by the owning hub — plus the SupraWay pattern catalogue
│   ├── suprasec/           # SecHub (substrate)
│   ├── suprareg/           # TekHub (substrate)
│   ├── supraset/           # TekHub (substrate)
│   ├── suprarec/           # WisHub (substrate)
│   ├── suprawho/           # TekHub (substrate)
│   ├── supraflo/           # TekHub
│   ├── supratik/           # OpsHub (COO-owned; TekHub stewards runtime)
│   ├── supraque/           # TekHub
│   ├── suprabox/           # InvHub
│   ├── supravia/           # TekHub
│   ├── suprapub/           # TekHub
│   ├── supradoc/           # TekHub
│   ├── supratap/           # WisHub
│   ├── suprakno/           # WisHub
│   ├── supralin/           # WisHub
│   ├── suprasyn/           # RSIHub
│   ├── suprarsi/           # RSIHub
│   ├── suprapay/           # FinHub
│   ├── suprarev/           # FinHub
│   ├── suprasub/           # FinHub
│   ├── suprapre/           # GRCHub
│   ├── supracap/           # InvHub
│   ├── suprares/           # InvHub
│   ├── suprasim/           # InvHub
│   ├── supraexe/           # OpsHub
│   ├── supraexp/           # ExpHub
│   ├── suprasku/           # BizHub
│   ├── suprasoc/           # BizHub
│   ├── supramkt/           # BizHub
│   ├── supraaud/           # GRCHub
│   ├── supraops/           # TekHub
│   ├── suprakit/           # TekHub
│   └── supraway/           # pattern catalogue, not a capability implementation (stewarded by OrgHub, see §2.1)
├── platforms/
│   ├── orghub/             # OrgHub — CEO
│   ├── bizhub/             # BizHub — CBO
│   ├── exphub/             # ExpHub — CPO
│   ├── opshub/             # OpsHub — COO
│   ├── tekhub/             # TekHub — CTO
│   ├── wishub/             # WisHub — CDO
│   ├── rsihub/             # RSIHub — CAIO
│   ├── finhub/             # FinHub — CFO
│   ├── grchub/             # GRCHub — CLO
│   ├── invhub/             # InvHub — CIO
│   └── sechub/             # SecHub — CISO
├── shared/                 # today's cross-cutting helpers, emptied as code moves into its hub or capability home
│   └── …                   # (shrinks to nothing over time; nothing new is added here)
└── server.ts               # composition entry: thin router to hub workers over portable contracts (see §5)
```

### Standard capability layout (decided 2026-12-04)

Every capability directory uses one standard layout; capability-specific core directories are named for the capability's own semantics and map onto `core/`:

```text
src/supra/<capability>/
  config/      Capability configuration as data (SupraSet discipline):
               definitions, defaults, parameters — seeded to D1,
               UX-manageable; executable code holds logic only.
  core/        The capability's semantics (SupraFlo: engine/, stages/,
               residency/, records/ — see supraflo.md §11).
  ports/       Named interfaces the capability exposes and consumes.
  adapters/    Implementations of ports against platform services
               (D1, R2 bucket, Workflow runtime, providers).
  seeds/       Capability seed/reference/job-definition files (data,
               travels with capability, #7827). Registered in SupraReg
               generated seed index (id/owner/dependencies/version);
               unregistered = not seeded, CI pin fails. Seeding process
               is one engine/job in suprareg/seeding, SupraFlo R2.
  doors/       Ingress adapters (API, MCP, chat, schedule, webhook)
               that validate and route into core; doors execute nothing.
  index.ts     The capability surface other capabilities and hubs import.
```

Migration start (owner, 2026-12-04): SupraFlo configuration is the first occupant (`src/supra/supraflo/config/`), ahead of the hub-by-hub cutover; the deferred ruling above stands for domain code and worker cutovers.

Each `src/platforms/<hub>/` holds **only that hub's domain code**: its routes/doors, agents, UX surfaces, composition glue, and tests, plus its worker entry and config (`wrangler.jsonc`: worker name the lowercase hub name, e.g. `orghub`; `main` the hub's entry; route the hub's subdomain). Capability implementations live in `src/supra/<capability>/` and never in a hub directory; a hub that needs a capability imports it from `src/supra/<capability>/` or calls it through the explicit contract (§5). Shared platform resources are **bound by name, not duplicated**: every worker that needs them binds the same D1 `AGENT_DB`, the same R2 `REPORTS_BUCKET`, and the same Analytics Engine dataset.

### Principles

1. **One directory per hub, only that hub's domain code.** A hub's directory never contains a capability implementation. A hub that needs a capability imports it from `src/supra/<capability>/` or calls it through the explicit contract (§5), never by copying its code.
2. **All 37 ownable capabilities live in one home (`src/supra/<capability>/`), implemented once, stewarded by the owning hub.** The five substrate capabilities are the common capabilities (§2); the other 32 are platform-wide capabilities owned by their hubs. The SupraWay pattern catalogue lives at `src/supra/supraway/` as the catalogue, not a capability implementation (stewarded by OrgHub, §2.1). No hub carries its own copy of any capability — substrate or otherwise. Record home vs actor stays distinct: SupraLin's implementation lives in `src/supra/supralin/` and reads SupraRec records from `src/supra/suprarec/`; it never owns the ledger.
3. **Each hub directory carries its own worker config.** One hub = one deployable Worker.
4. **No duplication.** A second registry, config path, ledger, door, context carrier, or payment path is drift (supralab.md §1.1), even when it works.
5. **Migration is incremental.** The current `src/` is domain-mixed; a hub's domain code moves into its directory and capability code into `src/supra/<capability>/` when that hub's worker is cut over. The single Worker keeps serving until its last hub moves. Migration sequencing: hub-by-hub, after the capabilities are built once and deduped (decided 2026-12-02, see Open question 2); which hub is cut over first is still open.
6. **No code addresses a file by its path.** Code addresses a stable
   logical name; one registry maps names to files. Move or rename a file,
   and exactly one registry entry changes — zero consumer changes.
   - One public surface per capability: the `index.ts` barrel is the only
     importable entry (standard capability layout, above).
   - One alias map: `tsconfig` paths (`@supra/flo`, `@supra/tik`, …).
     All cross-boundary imports use aliases, never relative paths.
   - One registry: SupraReg holds the name → module binding, wired in a
     single composition root. The port (interface) is defined once; which
     file implements it is a registry entry, not something importers know.
   - Forbidden: deep relative imports (`../../../`), importing another
     capability's internals, hardcoding paths in routes or config.
     Enforced by lint, not by discipline.
   - Config for the map and the registry lives in SupraSet.

## 5. Multi-worker composition — how the hubs compose into SupraHub

Grounded in hubs/README.md §3, "One enterprise architecture, not ten isolated stacks": the platforms are **logical platforms with explicit contracts — not necessarily separate deployments** — and multi-worker is the **physical realization** of that logical shape. §3's common architecture gives every platform the same eight layers (domain interface, domain knowledge, agent reasoning, workflow execution, domain services, control plane, evidence plane, improvement plane); §3 also fixes the shared provision: "CTO provides shared runtime and engineering infrastructure. CDO provides shared data and knowledge services. CAIO provides shared agent lifecycle and evaluation infrastructure. Each executive owns domain outcomes, workflows, policies, and acceptance criteria. Control functions retain independent reporting and protected decision rights."

Composition rules:

1. **One worker per hub; SupraHub is the composition.** Each hub deploys, scales, and fails independently. A hub worker failing does not take down the others; SupraPre kill switches and SupraQue DLQs bound the blast radius.
2. **Hubs are consumers/producers of each other through explicit contracts.** A hub consumes another hub's capability through a named contract — an HTTP API, an MCP call, or a SupraQue event — resolved through SupraReg. No hub reaches into another hub's code or database directly. The contract names the producer, the consumer, the payload, and the failure mode.
3. **Every cross-hub call rides the shared substrate.** The call carries a validated SupraWho execution context; SupraSec enforces identity and policy at the boundary; SupraSet resolves the configuration for the call; the outcome is recorded in SupraRec. A call without context, or one that bypasses the policy check, is refused by name.
4. **The control plane and the evidence plane are what make composition safe.** The control plane (identity, tenant scope, budget, approval binding, tool permissions — hubs/README.md §3) decides what a hub may do to another hub. The evidence plane (provenance, versions, decisions, evaluation results — hubs/README.md §3) records what it did, so any cross-hub effect is reconstructable through SupraLin over SupraRec records. No hub trusts another hub's claim without the context and the record.
5. **One engine, no per-hub engines.** Every hub dispatches jobs to the one SupraFlo engine (TekHub): "Every domain platform consumes the same engine — there is no per-platform engine" (hubs/README.md §3). Likewise one scheduler (SupraTik), one ingress discipline (SupraVia), one ledger (SupraRec), one delivery path (SupraPub).
6. **SupraHub is the composed surface.** The composition entry is the thin router (§5.1); the public route shape is ONE subdomain, `suprahub.openaimp.com` (owner ruling 2026-12-12, superseding one-subdomain-per-hub). Hub workers are internal with no subdomain; the composition layer dispatches by path/contract; the control plane is still enforced once at the boundary. What is fixed: the composition is the set of hub workers plus the substrate, and the user meets it as one platform (ExpHub renders the composed surface, §5.2).

### 5.1 Composition entry: thin router

The composition worker is `suprahub`. Its `server.ts` is thin: it resolves the incoming request to the owning hub by path/contract — enforces the control plane once at the boundary (SupraSec identity and policy, SupraWho context validation, SupraSet config resolution), then dispatches to the owning hub's worker over a portable contract — an HTTP API call, an MCP call, or a SupraQue event — resolved through SupraReg. Each hub worker exposes its server over those standard contracts; the composition worker carries the routing table (route segment → hub endpoint) and no domain logic and no state of its own. Every call it forwards already carries a validated SupraWho context, and its outcome is recorded in SupraRec. Because the contract is portable, a hub can deploy on any cloud; nothing in the composition depends on the hubs sharing a provider.

Cloudflare service bindings are a same-cloud optimization only, never the contract: where two workers run on Cloudflare in the same account, a binding may replace the HTTP hop between them (binding named for the hub, e.g. `ORGHUB`) — but the call must work identically over HTTP if the hub moves. Any design that only works through a binding violates the cloud-agnostic rule.

Alternatives considered: (a) subdomain per hub with no central router — each hub worker on its own subdomain, clients call hubs directly; rejected as the primary model because the control plane would have to be enforced separately at every hub boundary and there would be no single entry to audit. That alternative is about having no central router at all, not about the public shape: the public shape is the one suprahub subdomain (owner ruling 2026-12-12, §5 rule 6). (b) path-based gateway worker that proxies over HTTP without enforcing the control plane — the same shape as the router minus the boundary enforcement; rejected as the primary model because it leaves the control plane to each hub. **Recommendation: the thin router over portable contracts (HTTP API, MCP, events via SupraReg), with service bindings as an optional same-cloud optimization** — single entry, control plane enforced once, substrate at the boundary; hub workers are internal with no subdomain; only the suprahub composition is public.

```mermaid
flowchart TD
  suprahub["suprahub — composition worker, thin router"]
  subgraph hubworkers["Hub workers — internal, no subdomain"]
    orghub["orghub — orghub.agent.openaimp.com"]
    bizhub["bizhub — bizhub.agent.openaimp.com"]
    exphub["exphub — exphub.agent.openaimp.com"]
    opshub["opshub — opshub.agent.openaimp.com"]
    tekhub["tekhub — tekhub.agent.openaimp.com"]
    wishub["wishub — wishub.agent.openaimp.com"]
    rsihub["rsihub — rsihub.agent.openaimp.com"]
    finhub["finhub — finhub.agent.openaimp.com"]
    grchub["grchub — grchub.agent.openaimp.com"]
    invhub["invhub — invhub.agent.openaimp.com"]
    sechub["sechub — sechub.agent.openaimp.com"]
  end
  subgraph stores["Shared stores — bound by name, never duplicated"]
    d1["D1 AGENT_DB"]
    r2["R2 REPORTS_BUCKET"]
    ae["Analytics Engine"]
    boundbyname["Every worker binds the same stores by name"]
  end
  bindings["Cloudflare service bindings — same-cloud optimization only, never the contract"]
  suprahub --> orghub
  suprahub --> bizhub
  suprahub --> exphub
  suprahub --> opshub
  suprahub --> tekhub
  suprahub --> wishub
  suprahub --> rsihub
  suprahub --> finhub
  suprahub --> grchub
  suprahub --> invhub
  suprahub --> sechub
```

*Figure: multi-worker composition.*

### 5.2 Client: thin shell

ExpHub renders the composed surface as a thin shell: one shell (navigation, identity, settings, the shared control plane UX) that lazy-loads per-hub UX modules on route over standard HTTP — each hub ships its own UX module with its hub worker, served over HTTP, and the shell loads the module for the hub the user opens. No Cloudflare-specific mechanism is involved in loading a hub's module. A hub's UX deploys with its hub worker; the shell never bundles another hub's UX.

Alternatives considered: (a) single SPA as today — one bundle carrying every hub's UX in one deploy; rejected as the target because every hub change redeploys the whole surface and the bundle grows with every hub. (b) per-hub bundles — each hub its own full application; rejected because the user would meet eleven separate applications instead of one platform. **Recommendation: shell plus lazy per-hub routes.**

### 5.3 What else follows the orchestrator pattern

All ingress routes through the composition layer — the same thin-routing pattern as §5.1, not only for HTTP routes: scheduled ticks (SupraTik ticks enter through the composition layer, which routes the tick to the owning hub's job handler), MCP doors (SupraVia doors are registered in SupraReg; the composition layer resolves the door to the owning hub), chat and mesh doors, A2A calls, and webhooks. The same pattern covers scheduled jobs, background jobs, and the API gateway: the composition worker holds the routing table and the control plane; hub workers hold the handlers. One deploy per hub worker; the composition worker carries the routing table and nothing else. A hub worker never accepts ingress directly from outside the composition layer.

```mermaid
flowchart LR
  http["HTTP route"]
  tick["Scheduled tick (SupraTik)"]
  mcp["MCP door"]
  chat["Chat / mesh door"]
  a2a["A2A call"]
  webhook["Webhook"]
  door["Named SupraVia door"]
  engine["SupraFlo — the one engine"]
  ledger["SupraRec — the one ledger (D1)"]
  deliver["SupraPub — the one delivery path"]
  http --> door
  tick --> door
  mcp --> door
  chat --> door
  a2a --> door
  webhook --> door
  door --> engine --> ledger --> deliver
```

*Figure: a run's journey through the platform.*

### 5.4 How a customer product is composed

No single hub hosts all customer products. BizHub hosts the product itself — the SupraSku product master and the product ↔ capability mapping — and ExpHub renders the composed surface (SupraExp). The work behind each product lives in its owning hub: screening and research in InvHub (SupraRes), allocation in InvHub (SupraCap), execution in OpsHub (SupraExe), market data in WisHub (SupraTap), and payments and billing in FinHub (SupraPay, SupraSub). The product is the composition; the hubs are where the work happens.

```mermaid
flowchart TD
  subgraph bizhub["BizHub — CBO"]
    product["Customer product — SupraSku product master, product ↔ capability mapping"]
  end
  subgraph exphub["ExpHub — CPO"]
    surface["Composed surface — SupraExp"]
  end
  subgraph invhub["InvHub — CIO"]
    screen["Screening / research — SupraRes"]
    alloc["Allocation — SupraCap"]
  end
  subgraph opshub["OpsHub — COO"]
    exec["Execution — SupraExe"]
  end
  subgraph wishub["WisHub — CDO"]
    marketdata["Market data — SupraTap"]
  end
  subgraph finhub["FinHub — CFO"]
    pay["Payments / billing — SupraPay, SupraSub"]
  end
  product -->|"presented through"| surface
  product --> screen
  product --> alloc
  product --> exec
  product --> marketdata
  product --> pay
```

*Figure: how a customer product is composed.*

## 6. Metrics — capabilities to hubs and hubs to capabilities

Metrics run in both directions. Values marked TBM (to be measured) have no measured value yet — they are not estimated here. Counts derived from the §3 mapping as written are stated; they are arithmetic on the mapping, not measurements.

Definitions:

- **Adoption (capability):** hubs running the capability (owning hub plus consuming hubs) / 11, counted from the §6D matrix (O plus C cells). A capability every hub runs scores 11/11.
- **Substrate coverage (hub):** substrate capabilities consumed / 5. Every hub consumes all five by definition (§2), so coverage is 5/5 for every hub today; the metric exists to catch a hub that stops consuming one.
- **Duplication count (platform-wide):** number of capability implementations beyond the one in `src/supra/<capability>/`. Must be 0; any value above 0 is drift (supralab.md §1.1).
- **Hubs with a live worker:** hubs deployed on their own worker / 11. Today 0/11 — the single Worker `ai-search-agent` serves all hubs (pre-existing name; see §4).

### 6A. Per capability

| Capability | Owning hub | Hubs running it | Adoption | Change frequency | Incidents |
|---|---|---|---|---|---|
| SupraFlo | TekHub | 11 | 11/11 | TBM | TBM |
| SupraTik | OpsHub | 4 known (TBD) | TBM | TBM | TBM |
| SupraQue | TekHub | 11 | 11/11 | TBM | TBM |
| SupraTap | WisHub | 3 | 3/11 | TBM | TBM |
| SupraBox | InvHub | 3 | 3/11 | TBM | TBM |
| SupraSim | InvHub | 3 | 3/11 | TBM | TBM |
| SupraKno | WisHub | 6 | 6/11 | TBM | TBM |
| SupraAud | GRCHub | 6 | 6/11 | TBM | TBM |
| SupraSyn | RSIHub | 2 | 2/11 | TBM | TBM |
| SupraRSI | RSIHub | TBD | TBM | TBM | TBM |
| SupraExe | OpsHub | 4 | 4/11 | TBM | TBM |
| SupraCap | InvHub | 4 | 4/11 | TBM | TBM |
| SupraPre | GRCHub | 4 | 4/11 | TBM | TBM |
| SupraRec | WisHub | 11 | 11/11 | TBM | TBM |
| SupraSet | TekHub | 11 | 11/11 | TBM | TBM |
| SupraReg | TekHub | 11 | 11/11 | TBM | TBM |
| SupraPub | OpsHub | 11 | 11/11 | TBM | TBM |
| SupraDoc | OpsHub | 11 | 11/11 | TBM | TBM |
| SupraWho | SecHub | 11 | 11/11 | TBM | TBM |
| SupraPay | FinHub | 4 | 4/11 | TBM | TBM |
| SupraVia | TekHub | 11 | 11/11 | TBM | TBM |
| SupraLin | WisHub | 6 | 6/11 | TBM | TBM |
| SupraSec | SecHub | 11 | 11/11 | TBM | TBM |
| SupraExp | ExpHub | 11 | 11/11 | TBM | TBM |
| SupraSku | BizHub | 3 | 3/11 | TBM | TBM |
| SupraRes | InvHub | 3 | 3/11 | TBM | TBM |
| SupraRev | FinHub | 4 | 4/11 | TBM | TBM |
| SupraSoc | BizHub | 2 | 2/11 | TBM | TBM |
| SupraSub | FinHub | 3 | 3/11 | TBM | TBM |
| SupraMkt | BizHub | 3 | 3/11 | TBM | TBM |
| SupraIVV | GRCHub | 11 | 11/11 | TBM | TBM |
| SupraSrv | OpsHub | 11 | 11/11 | TBM | TBM |
| SupraOps | TekHub | 11 | 11/11 | TBM | TBM |
| SupraKit | TekHub | 11 | 11/11 | TBM | TBM |

Change frequency and incidents are TBM for every capability (measured once the capability is implemented in `src/supra/` and emitting SupraRec records and SupraLin traces).

### 6B. Per hub

| Hub | Capabilities owned | Capabilities consumed | Total touched | Substrate coverage | Cross-hub calls out | Cross-hub calls in | Latency / error |
|---|---|---|---|---|---|---|---|
| OrgHub | 0 | 19 | 19 | 5/5 | TBM | TBM | TBM |
| BizHub | 3 | 18 | 21 | 5/5 | TBM | TBM | TBM |
| ExpHub | 1 | 24 | 25 | 5/5 | TBM | TBM | TBM |
| OpsHub | 5 | 15 | 20 | 5/5 | TBM | TBM | TBM |
| TekHub | 7 | 11 | 18 | 5/5 | TBM | TBM | TBM |
| WisHub | 4 | 14 | 18 | 5/5 | TBM | TBM | TBM |
| RSIHub | 2 | 24 | 26 | 5/5 | TBM | TBM | TBM |
| FinHub | 3 | 18 | 21 | 5/5 | TBM | TBM | TBM |
| GRCHub | 3 | 18 | 21 | 5/5 | TBM | TBM | TBM |
| InvHub | 4 | 21 | 25 | 5/5 | TBM | TBM | TBM |
| SecHub | 2 | 17 | 19 | 5/5 | TBM | TBM | TBM |

"Capabilities consumed" counts C cells in the §6D matrix (owner excluded); "Total touched" is owned plus consumed — the count that shows how much of the platform a hub actually runs (TekHub touches 18 despite consuming only 11, because it owns/stewards 7 assignments). The matrix (§6D, from §3B) governs the metrics. Reconciliation note: §3A's per-hub lists and §3B's per-capability lists disagree on a few cells — §3A lists four consumptions §3B does not (OrgHub–SupraRes, BizHub–SupraKno, TekHub–SupraPre, InvHub–SupraLin); conversely §3B lists consumptions §3A does not (notably ExpHub as a consumer of SupraRes, SupraSoc, SupraSub, SupraMkt, SupraRev, and SupraPay; InvHub and RSIHub as consumers of SupraTik; OrgHub as a consumer of SupraMkt). The InvHub–SupraBox cell is resolved by the 2026-12-02 decision (InvHub now owns SupraBox); RSIHub–SupraBox appears in both §3A and §3B and was never disputed. The disputed cells are not silently harmonized here — resolving each one is open work. Cross-hub calls, latency, and error are TBM — measured from SupraRec records and SupraLin traces once hub workers are live.

### 6C. Platform-wide

- Capabilities assigned: 34/34; open: 0.
- Duplication count: must be 0; TBM (measured by a census of capability implementations outside `src/supra/`).
- Hubs with a live worker: 0/11 today; target 11/11.
- Capabilities with a named SupraWay: the substrate five now have one named way each (SW-12…SW-16, §11) — drafted 2026-12-02, the names for the user to correct; the other 29 capabilities are covered by the requirement-area ways (SW-1…SW-11).

### 6D. Coverage matrix (capability × hub)

Rows are capabilities, columns are hubs (Org, Biz, Exp, Ops, Tek, Wis, RSI, Fin, GRC, Inv, Sec). Cell: `O` = owns, `C` = consumes, `·` = neither. Owner cells are `O`, never `C`. Derived from §3A/§3B as written; SupraTik's non-primary consumers are blank until measured.

| Capability | Org | Biz | Exp | Ops | Tek | Wis | RSI | Fin | GRC | Inv | Sec |
|---|---|---|---|---|---|---|---|---|---|---|---|
| SupraFlo | C | C | C | C | O | C | C | C | C | C | C |
| SupraTik | · | · | · | O | C | · | C | · | · | C | · |
| SupraQue | C | C | C | C | O | C | C | C | C | C | C |
| SupraTap | · | · | · | · | · | O | C | · | · | C | · |
| SupraBox | · | · | · | · | · | · | C | · | · | O | C |
| SupraSim | · | · | · | · | · | · | C | · | · | O | C |
| SupraKno | C | · | C | · | · | O | C | · | C | C | · |
| SupraAud | C | · | C | · | · | · | C | · | O | C | C |
| SupraSyn | · | · | · | · | C | · | O | · | · | · | · |
| SupraRSI | · | · | · | · | · | · | O | · | · | · | · |
| SupraExe | · | · | · | O | · | · | · | C | C | C | · |
| SupraCap | · | · | · | C | · | · | · | C | C | O | · |
| SupraPre | · | · | · | C | · | · | C | · | O | C | · |
| SupraRec | C | C | C | C | C | O | C | C | C | C | C |
| SupraSet | C | C | C | C | O | C | C | C | C | C | C |
| SupraReg | C | C | C | C | O | C | C | C | C | C | C |
| SupraPub | C | C | C | O | C | C | C | C | C | C | C |
| SupraDoc | C | C | C | O | C | C | C | C | C | C | C |
| SupraWho | C | C | C | C | C | C | C | C | C | C | O |
| SupraPay | · | C | C | C | · | · | · | O | · | · | · |
| SupraVia | C | C | C | C | O | C | C | C | C | C | C |
| SupraLin | · | · | C | · | C | O | C | · | C | · | C |
| SupraSec | C | C | C | C | C | C | C | C | C | C | O |
| SupraExp | C | C | O | C | C | C | C | C | C | C | C |
| SupraSku | · | O | C | · | · | · | · | C | · | · | · |
| SupraRes | · | · | C | · | · | · | C | · | · | O | · |
| SupraRev | C | C | C | · | · | · | · | O | · | · | · |
| SupraSoc | · | O | C | · | · | · | · | · | · | · | · |
| SupraSub | · | C | C | · | · | · | · | O | · | · | · |
| SupraMkt | C | O | C | · | · | · | · | · | · | · | · |
| SupraIVV | C | C | C | C | C | C | C | C | O | C | C |
| SupraSrv | C | C | C | O | C | C | C | C | C | C | C |
| SupraOps | C | C | C | C | O | C | C | C | C | C | C |
| SupraKit | C | C | C | C | O | C | C | C | C | C | C |

## 7. Planes — proposal

Decided 2026-12-02: five planes. Observability lives in the control plane — the live signals (traces, metrics, logs, profiling) the control plane decides on — not a sixth plane and not folded into the evidence plane.

| Plane | What it carries |
|---|---|
| Control plane | Identity, tenant scope, budget, approval binding, tool permissions (hubs/README.md §3). Decides what a hub may do to another hub; enforced once at the composition boundary (§5.1). Observability lives here: traces, metrics, logs, and profiling across workers — one trace per run — are the live signals the control plane decides on. |
| Data plane | The movement of data itself: ingestion (SupraTap), records (SupraRec), delivery (SupraPub), events and queues (SupraQue). Carries the work; carries no decisions about it. |
| Evidence plane | Provenance, versions, decisions, evaluation results (hubs/README.md §3). Records what happened; any cross-hub effect is reconstructable through SupraLin over SupraRec records. |
| Improvement plane | Candidate generation, sandboxing, independent tests, promotion (hubs/README.md §3). The RSI loop: what changes, how it is judged, and how it is promoted or reversed. |
| Management plane | Deployment, configuration, quotas, cost attribution, health, and rollback per hub. Operates the platform itself; the plane the operators live in. |
| Observability | In the control plane (decided 2026-12-02) — see the control plane row. Not a sixth plane; not folded into the evidence plane. |

```mermaid
flowchart TD
  control["Control plane — identity, tenant scope, budget, approval binding, tool permissions. Observability lives here: traces, metrics, logs, profiling — one trace per run"]
  data["Data plane — ingestion (SupraTap), records (SupraRec), delivery (SupraPub), events and queues (SupraQue). Carries the work; carries no decisions"]
  evidence["Evidence plane — provenance, versions, decisions, evaluation results. Any cross-hub effect reconstructable through SupraLin over SupraRec"]
  improve["Improvement plane — candidate generation, sandboxing, independent tests, promotion. The RSI loop"]
  manage["Management plane — deployment, configuration, quotas, cost attribution, health, rollback per hub"]
  planenote["Observability is in the control plane — not a sixth plane, not folded into the evidence plane"]
  control --- data --- evidence --- improve --- manage
```

*Figure: the five planes.*

Grounding: control, evidence, and improvement planes are hubs/README.md §3's own planes (its common architecture lists eight layers including control plane, evidence plane, improvement plane). Data plane and management plane are added here because §3's layers describe what platforms do, not the planes that carry, move, and operate that work — the data plane carries the work, the management plane operates the workers. Decided 2026-12-02: the set is five planes, observability in the control plane.

## 8. Considerations

Open considerations — one line each; none decided here.

- Versioning and compatibility contracts between hubs: a hub's contract carries a version; consumers pin a compatible range and a breaking change ships as a new version, never a silent edit.
- Contract testing: every hub pair with a contract gets a test that fails when the producer's payload or the consumer's expectation drifts.
- Cross-worker observability: one trace per run across every hub worker it touches (SupraWho traceId carried end to end), plus performance profiling of the run.
- Zero-trust security between workers: no hub trusts another hub's call on network position alone — every call carries a validated SupraWho context and passes a SupraSec policy check.
- Data residency: records live in the named D1/R2 homes (SupraRec); a hub worker in another jurisdiction must not copy them elsewhere.
- Migration sequencing: the order in which hubs are cut over from the single Worker, and what stays behind until last.
- Per-hub rollback: each hub worker rolls back independently without rolling back the composition worker or the other hubs.
- Cost attribution per hub: compute, storage, and egress metered per hub worker so each hub's cost is its own.
- Quotas and rate limits: per-hub and per-tenant quotas enforced at the composition boundary, not inside each hub.
- Error budgets: each hub carries its own error budget; breaching it freezes that hub's deploys, not the platform's.

## 9. World-class platforms — what to follow

Source: deep research report 2026-12-02 (`~/workspace/research_notes/world-class-platform-architecture-20261202-2318/report.md`, notes source-01 to source-05). The Salesforce architecture brief was read live; all other facts are from the web index as cited in the report. Nothing in this section adds an option, value, or link the report does not carry. One term differs from the report: the report treats "worker" as async/background workers; in SupraHub, "multi-worker" means one deployable worker per hub (see Naming convention) — the report's guidance on tenant-context propagation through workers still applies, with "worker" read as "hub worker".

### 9.1 The three models

**Salesforce — pooled metadata-driven multitenancy.** One shared database, one schema, every row tagged `OrgID`, objects/fields/code existing only as metadata in a Universal Data Dictionary (UDD) and materialised at runtime by a multitenant kernel. Isolation is physical partitioning by `OrgID` plus a tenant-aware query optimiser plus hard governor limits (per-transaction caps, e.g. 100 SOQL queries sync / 200 async, 150 DML statements, 10,000 ms CPU sync). Current infrastructure is Hyperforce (public-cloud, at least 3 availability zones per region, Zero Trust). Three major releases a year with sandbox preview. Source: Salesforce Architects, *Platform Multitenant Architecture* — https://architect.salesforce.com/docs/architect/fundamentals/guide/platform-multitenant-architecture.html

**Workday — single-codeline.** One codebase and one version for all customers; weekly service updates plus twice-yearly feature releases (typically March and September); tenants as separate logical instances (own URL, security, configuration) with Production, Sandbox, and Sandbox Preview, and a 5-week Sandbox Preview window before each release. Extend/Prism apps run inside the tenant and inherit its model and security — they do not get their own stack. Update-safe is the explicit contract: the platform commits to not breaking Extend apps across the bi-annual release cycle. Sources: Workday tenants datasheet — https://www.workday.com/content/dam/web/en-us/documents/datasheets/workday-tenants-datasheet.pdf ; Workday release best practices — https://forms.workday.com/content/dam/web/ca/documents/other/release-best-practices-guide-en-ca.pdf

**SAP BTP + CAP — composable.** CAP is model-first (CDS → OData/REST); multitenancy is an opt-in MTX layer, typically a separate HANA HDI container per tenant, with per-tenant CDS extensions merged at deploy; applications wait for tenants to subscribe before serving end-user requests. The core ERP is kept clean by pushing extensions side-by-side onto BTP and touching it only through released APIs/events. Clean Core grades extensions A–D: Level A (released interfaces only) is fully compliant, Level D is "not considered clean". Declarative authorisation in CDS (`@requires` / `@restrict`, instance-based `where`; a forbidden single-entity READ returns 404, not 403, so as not to disclose existence). Sources: SAP CAP multitenancy — https://cap.cloud.sap/docs/guides/multitenancy/ ; SAP CAP MTX services — https://cap.cloud.sap/docs/guides/multitenancy/mtxs

### 9.2 Synthesis — what all three converge on

1. One codebase, many tenants: per-tenant variation is data/metadata/config, never a code branch.
2. Metadata is the customisation API: objects, fields, workflows, security rules, UI pages, and integrations described as metadata and interpreted/generated by the platform — this is what makes upgrades safe.
3. Isolation is enforced by the platform, not by convention: enforce tenancy in the data-access layer/database (row-level security, per-tenant schema/container, or a mandatory tenant filter injected by the framework), never by asking every developer to remember a tenant filter.
4. A single security model governs UI, API, and analytics alike — and filters reads, not just writes (CAP's 404-not-403 is the bar: do not leak existence).
5. Update-safe, versioned contracts: versioned APIs with preview/sandbox before production mandatory.
6. Quotas are a feature, not a punishment: per-tenant budgets (CPU, queries, API calls, storage, concurrent workers) from day one.
7. Events plus bulk/async are first-class: long work never blocks a user transaction, and tenant context must survive the async hop (queue, cache, background job, worker).

Frameworks to adopt explicitly: **TOGAF ADM** as the governance cycle (Preliminary → A Architecture Vision → B Business Architecture → C Information Systems (Data + Application) → D Technology Architecture → E Opportunities & Solutions → F Migration Planning → G Implementation Governance → H Architecture Change Management, with Requirements Management at the centre) — a defensible, repeatable way to decide what is platform (reusable building block) vs application (organisation-specific). Source: The Open Group — https://www.opengroup.org/architecture/doc-review/protected-d3/htmlclean/chap02.html. **12-factor / 15-factor** as the baseline for cloud-native services — 15-factor adds API First, Telemetry, and Authentication & Authorisation as first-class design concerns (Hoffman, *Beyond the Twelve-Factor App*, O'Reilly 2016). Source: https://ayedo.de/en/15-factor-app/. **Zero Trust per NIST SP 800-207** (Aug 2020) — never trust, always verify; seven tenets; Policy Engine + Policy Administrator (together the Policy Decision Point) and Policy Enforcement Points, with the decision separated from the enforcement path. Source: OWASP Zero Trust Architecture Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Zero_Trust_Architecture_Cheat_Sheet.html. **API-first** — contract (OpenAPI 3.1 / AsyncAPI / SDL / .proto) before code; versioning from day one (URI `/v1`/`/v2`, semantic versioning, documented deprecation, 12-month coexistence as a working example); gateway at the edge; consumer-driven contract testing so a breaking change fails the build, not a customer integration. Sources: https://whitestoneinfotech.com/blog/api-first-architecture-for-saas-in-2026-building-for-composability ; https://www.brahim.io/blog/api-first-architecture ; https://www.xcapit.com/en/blog/api-first-design-microservices-best-practices.

### 9.3 Approaches to avoid

1. Tenant ID as a developer convention — a missing tenant filter leaks another customer's data, fails silently, and is usually discovered by a customer. Mitigations: RLS enforced by the database, a data-access layer that cannot issue unfiltered queries, tests that assert isolation. Per-tenant code paths are the same failure in another form.
2. Per-tenant code / forking the codebase — multiplies the testing surface and becomes unmaintainable at a few dozen customers.
3. Modifying the core (SAP Clean Core Level D; Salesforce's equivalent of fighting the platform) — every upgrade becomes a re-test/re-apply project.
4. Noisy-neighbour by design — pooling everything with no per-tenant quotas, bulkheads, or rate limits (top 10% of tenants drive ~80% of load). Monitoring alone does not fix it — limits do.
5. Treating the org/tenant as the source of truth; shared dev environments; direct-in-production changes — version control is the source of truth, environments are disposable and rebuilt from it.
6. Shared integration identities / over-broad OAuth scopes — give every integration its own identity with least-privilege scopes, and review them like human accounts.
7. Bolting on observability, security, or versioning later — retrofitting costs roughly a year of feature velocity, and for tenancy cannot be retrofitted at all without a migration.
8. Schema-per-tenant / DB-per-tenant without a provisioning/migration pipeline — at 3,500 schemas a single ALTER TABLE takes hours and connection pooling explodes.
9. Ignoring the async/worker boundary — tenant context lost in a queue, cache, or background worker is a leak waiting to happen; propagate tenant ID explicitly through every hop and re-enforce it at the worker.
10. Analytics that widen access — once a user can view a blended dataset, they can view all its fields/data regardless of origin; govern blended datasets with the same rigour as transactional domains.

### 9.4 Top 10 principles

1. One codebase; variation is metadata.
2. Isolation is a platform guarantee, enforced below the application.
3. A single security model for UI, API, events, and analytics.
4. API-first, versioned, event-driven.
5. Quotas and bulkheads per tenant, per worker.
6. Update-safe by construction, preview before production.
7. Observability from v1: logs + metrics + traces, per tenant.
8. Clean core / side-by-side extensibility.
9. Stateless, disposable, 12-/15-factor services.
10. Govern with TOGAF ADM, operate with a platform team.

### 9.5 Caveats (carried plainly from the report)

- Workday observability is the weakest public surface found: audit of every transaction and view, Integration Cloud monitoring, and Orchestrate logs deleted after 30 days; no public equivalent of Shield Event Monitoring / SAP Cloud Logging was found — verify in Workday Community (login-gated) before assuming parity.
- SAP's *Multitenant SaaS Reference Architecture* is archived — it describes a retired or obsolete approach and must not be relied on or cited as current. Use the current CAP MTX docs instead.
- Scale and region numbers the report flags as dated must be flagged the same way: Salesforce's "100,000+ organisations" is from a 2016-dated paper (treat as historical); Workday's "3,400+ customers updated at once" and "11,500+ organisations" (Sep 2026, secondary) and SAP BTP's folding into BAIP (May 2026, secondary) should be re-checked against current vendor pages before external use.
- No pricing, quota numbers (beyond Salesforce governor limits and SAP entitlement/quota concepts), or SLA percentages were verified in the report; do not quote them from it.

## 10. Requirements for building SupraHub

Synthesized from §9 only: the three models (§9.1), the synthesis (§9.2), the frameworks named there (TOGAF ADM, 12-/15-factor, Zero Trust per NIST SP 800-207, API-first), the approaches to avoid (§9.3), and the top 10 principles (§9.4). **13 requirements (REQ-1…REQ-13).** Each states what it demands of SupraHub concretely and cites its §9 source. Where §9 states a caveat (§9.5 — dated scale numbers, unverified pricing/quota/SLA numbers), no requirement is drawn from it. Where a requirement restates a rule this doc already decided (cloud-agnostic portable contracts, one engine, D1 as the one ledger), the doc section is cited alongside the §9 source.

### REQ-1 — One codebase; per-tenant variation is data, metadata, or config, never a code branch

SupraHub has one mainline. What differs between tenants is expressed as data, metadata, or configuration resolved at runtime — never as a per-tenant branch, fork, or code path. A per-tenant code path is the same failure as a fork: it multiplies the testing surface and becomes unmaintainable at a few dozen tenants. In SupraHub this is the governing rule of §2 (supralab.md §1.1: defined once, implemented once) restated for tenancy — SupraSet carries canonical values with one resolution path, SupraReg gives every platform-selectable thing one registered identity, and SupraFlo job definitions are data, not code.

Source: §9.2 item 1; §9.4 principle 1; §9.3 item 2; Salesforce single codebase and Workday single-codeline (§9.1). Doc: §2, §4.

### REQ-2 — Metadata is the customisation API

Objects, fields, workflows, security rules, UI pages, and integrations are described as metadata and interpreted or generated by the platform at runtime. This is what makes upgrades safe: customisation is data the platform reads, not code the platform runs, so a platform release does not re-apply it. In SupraHub, customisation lives in SupraReg's registered identities and validating readers, SupraSet's canonical values, SupraSku's product definitions, and SupraFlo's job definitions as data — never in a hub's code.

Source: §9.2 item 2; §9.4 principle 1; Salesforce Universal Data Dictionary (§9.1).

### REQ-3 — Tenancy is enforced by the platform below the application, never by developer convention

The tenant filter is injected by the framework or enforced by the database (row-level security, per-tenant schema/container, or a mandatory tenant filter the data-access layer cannot omit). A missing tenant filter leaks another tenant's data, fails silently, and is usually discovered by a customer — so tests assert isolation. If a per-tenant store is ever introduced, it needs a provisioning and migration pipeline; the current model is one ledger, not one database per tenant. In SupraHub, SupraWho carries the validated tenant scope, SupraSec enforces policy at the data-access layer, and SupraRec's D1 home is the one ledger, partitioned by tenant.

Source: §9.2 item 3; §9.4 principle 2; §9.3 items 1 and 8; Salesforce OrgID partitioning (§9.1). Doc: §3 (SupraRec), §4 (D1 `AGENT_DB`).

### REQ-4 — One security model governs UI, API, events, and analytics alike, and filters reads as well as writes

The same model decides what a caller may see and do on every surface. A read the caller is not entitled to is filtered, and a forbidden single-entity read does not disclose existence (404, not 403). Blended datasets are governed with the same rigour as transactional domains: once a user can view a blended dataset, they can view all of it unless the model says otherwise. In SupraHub, SupraSec is the one model; SupraLin traces over SupraRec records; SupraKno reports and SupraRes screens are read surfaces under the same model, not exceptions to it.

Source: §9.2 item 4; §9.4 principle 3; §9.3 item 10; SAP CAP 404-not-403 (§9.1).

### REQ-5 — API-first: the contract exists before the code, is versioned from day one, and is tested by consumers

Every interface starts as a contract (OpenAPI 3.1, AsyncAPI, SDL, or .proto) written before the implementation. Versioning is in place from the first version, with documented deprecation and coexistence — the 12-month coexistence in §9.2 is the report's working example, not a SupraHub rule. A gateway sits at the edge, and consumer-driven contract tests make a breaking change fail the build, not a customer integration. This restates the doc's already-decided cloud-agnostic rule: hub composition over portable contracts (HTTP API, MCP, events) resolved through SupraReg, so a hub can deploy on any cloud; the §8 contract-testing consideration becomes a requirement here.

Source: §9.2 API-first framework; §9.4 principle 4; §9.2 item 5. Doc: Naming convention, §5, §8.

### REQ-6 — Quotas and bulkheads per tenant, per worker, from day one

Every tenant carries budgets (CPU, queries, API calls, storage, concurrent workers) from the first version. Pooling everything with no per-tenant quotas, bulkheads, or rate limits lets a small share of tenants drive most of the load, and monitoring alone does not fix it — limits do. No quota numbers are set here: §9.5 states none were verified beyond the governor-limit and entitlement concepts, so numbers are a later decision, not part of this requirement. In SupraHub, per-hub and per-tenant quotas are enforced at the composition boundary (§8), SupraPre carries limits and kill switches, and SupraSet carries the quota configuration as data, not code.

Source: §9.2 item 6; §9.4 principle 5; §9.3 item 4; Salesforce governor limits (§9.1). Doc: §3 (SupraPre), §8.

### REQ-7 — Update-safe by construction: versioned contracts with preview before production

A release must not break extensions built on released interfaces, and preview or sandbox before production is mandatory, not optional. The model is Workday's update-safe contract with its Sandbox Preview window and Salesforce's three releases a year with sandbox preview; the 5-week window is Workday's practice, cited as the model — SupraHub's own preview window is not set here. In SupraHub, SupraBox provides the isolated sandbox for preview, SupraAud judges candidates, and SupraFlo runs are versioned by definition.

Source: §9.2 item 5; §9.4 principle 6; Workday update-safe contract and Sandbox Preview, Salesforce release preview (§9.1).

### REQ-8 — Observability from v1: logs, metrics, traces, and profiling, per tenant — including audit of reads

Observability is built in from the first version, per tenant, and covers logs, metrics, traces, and performance profiling (for example Pyroscope from Grafana — the profiling signal joins the trace, so a slow span points at the profile that explains it). Bolting it on later costs roughly a year of feature velocity, and for tenancy it cannot be retrofitted at all without a migration. Audit covers views as well as transactions. In SupraHub this is one trace per run across every hub worker it touches, the SupraWho traceId carried end to end (§8); SupraLin traces over SupraRec records (§3). Observability lives in the control plane (§7, decided 2026-12-02) — the live signals the control plane decides on — and it is built in from v1 either way.

Source: §9.4 principle 7; §9.3 item 7; 15-factor Telemetry (§9.2); Workday audit of every transaction and view (§9.5). Profiling added by user decision 2026-12-02 (Pyroscope from Grafana as the example). Doc: §7, §8.

### REQ-9 — Clean core: the core is touched only through released interfaces; extensions are side-by-side

The core is never modified to fit an extension. Extensions live side-by-side on the platform and reach the core only through released APIs or events, and per-tenant extensions are merged only into that tenant. Modifying the core turns every upgrade into a re-test and re-apply project. In SupraHub, the capability implementations in `src/supra/` are the core (§4); hub domain code and extensions live outside them, and no hub reaches into another hub's code or database (§5 rule 2). Clean Core levels A–D are SAP's grading, cited as the model — SupraHub's own grading is defined in the grading subsection below.

Source: §9.4 principle 8; §9.3 item 3; SAP Clean Core A–D (§9.1); Workday Extend inside the tenant (§9.1). Doc: §4, §5.

#### SupraHub Clean Core grading — levels A–D (decided 2026-12-02)

Modeled on SAP's Clean Core A–D shape (§9.1), with SupraHub's own criteria. A grade is assigned at promotion (SW-6 the preview way, SW-11 the governed way; SupraAud judges).

- **A — fully clean.** Touches the core only through released interfaces, side-by-side; per-tenant extensions merged only into that tenant. Promotes freely.
- **B — clean with a recorded dependency.** Uses released interfaces plus a registered extension point with a declared dependency. Promotes with the dependency recorded.
- **C — drift.** Reaches into another hub's code or database, or depends on an unreleased interface. Promotion blocked until remediated to B or A.
- **D — not clean.** Modifies the core directly. Refused.

### REQ-10 — Stateless, disposable services built to 12-/15-factor

Services are stateless and disposable; state lives only in named durable homes. 15-factor adds API First, Telemetry, and Authentication & Authorisation as first-class design concerns on top of 12-factor. Version control is the source of truth; environments are disposable and rebuilt from it — no shared dev environments, no direct-in-production changes. The 15-factor additions point at other requirements, not new ones: API First is REQ-5, Telemetry is REQ-8, Authentication & Authorisation is REQ-13. In SupraHub, hub workers are stateless; durable state lives in the named homes (D1 SupraRec, R2 — §4).

Source: §9.4 principle 9; 12-/15-factor framework (§9.2); §9.3 item 5. Doc: §4.

### REQ-11 — Events plus bulk/async are first-class; tenant context survives the async hop

Long work never blocks a user transaction — it runs async over queues and events. Tenant context is propagated explicitly through every hop (queue, cache, background job, worker) and re-enforced at the worker; a hop that drops the context is a leak waiting to happen. In SupraHub, SupraQue carries the signals, SupraFlo executes async, and the SupraWho context is carried end to end (§5 rule 3, §8). "Worker" here reads as hub worker (Naming convention) — the rule applies to hub workers and async jobs alike. This also restates the doc's one-engine rule: the async work runs on the one SupraFlo engine, not on per-hub engines (§5 rule 5).

Source: §9.2 item 7; §9.3 item 9; §9.4 principle 4 (event-driven). Doc: §5.

### REQ-12 — Governed with TOGAF ADM, operated by a standing platform team

The ADM cycle (Preliminary → A Architecture Vision → B Business Architecture → C Information Systems (Data + Application) → D Technology Architecture → E Opportunities & Solutions → F Migration Planning → G Implementation Governance → H Architecture Change Management, with Requirements Management at the centre) is the repeatable way to decide what is platform (a reusable building block) vs application (organisation-specific), and a standing platform team operates it. In SupraHub, OrgHub stewards the operating model and the SupraWay catalogue (§2.1); the platform-vs-application decision is the ADM decision applied to SupraHub's capabilities.

Source: TOGAF ADM framework (§9.2); §9.4 principle 10. Doc: §2.1.

### REQ-13 — Zero Trust: never trust, always verify; the policy decision is separated from its enforcement

No call is trusted on network position alone. Every call is verified at the time it is made, against a policy decision made separately from the enforcement path (Policy Engine + Policy Administrator as the Policy Decision Point; Policy Enforcement Points at the boundary). Every integration gets its own identity with least-privilege scopes, reviewed like a human account — no shared integration identities, no over-broad OAuth scopes. This restates the doc's §8 zero-trust consideration and §5 rule 3 as a requirement: every cross-hub call carries a validated SupraWho context and passes a SupraSec policy check; a call without context, or one bypassing the check, is refused by name.

Source: Zero Trust per NIST SP 800-207 (§9.2); §9.3 item 6; §9.4 principle 3. Doc: §5, §8.

## 11. SupraWay catalogue

**60 named operating patterns (SW-1…SW-60):** eleven per requirement area (SW-1…SW-11) — one per top-10 principle in §9.4, plus the event-driven way for the async/event point in §9.2 item 7 — five per substrate capability (SW-12…SW-16, drafted 2026-12-02; the names are a draft for the user to correct), one replacement way (SW-17, added 2026-12-03 by #6935 slice 4; the name is a draft for the user to correct), one service way (SW-18, added 2026-12-04 by #7167; the name is a draft for the user to correct), eighteen screen/loop ways (SW-19…SW-36, #7131), three read-back ways (SW-37…SW-39, #7146), three API ways (SW-40…SW-42, #7055/#7056/#1024), one singular responsibility way (SW-43, #7165), five composition ways (SW-44…SW-48, added 2026-12-04), and one conforming-surface way (SW-49, #3695/#3837, added 2026-12-06 by #7266), and one one-way building way (SW-50, added 2026-12-06 by #7266; its mechanism, the register, is not on main yet), and three off-DO ratification ways (SW-51…SW-53, #7378): the deterministic way (SW-51), the metered way (SW-52), and the agentic way (SW-53), and one coded-failure way (SW-54, #7402), and one data-layer way (SW-55, #7320), one resolution way (SW-56, #7320), one identity way (SW-57, #7320), one client-to-server communication way (SW-58, #3837), one delivery way (SW-59, #7579), and one channel way (SW-60, #7579), and two capability-scoped seeding ways (#7523): the seeding way (supratap-SW-1, in `supraways/supratap-supraway.md`) and the permanent-job way (supraflo-SW-10, in `supraways/supraflo-supraway.md`). The SW-19+ numbering follow-up — open since #7131 — is resolved by this issue; numbering is the catalogue slot. The metadata way merges §9.4 principle 1's two halves (one codebase; variation is metadata) with §9.2 item 2; the zero-trust way merges §9.4 principle 3 with the Zero Trust framework. Pattern ownership follows the capabilities a pattern combines (§2.1); OrgHub stewards the catalogue list.

### SW-1 — the metadata way

One codebase; everything that varies by tenant or by product is metadata the platform interprets at runtime — registered identities, canonical configuration values, product definitions, job definitions as data. No per-tenant branch, no per-tenant code path; customisation is data, so a platform release does not re-apply it. This is Salesforce's metadata-driven model (§9.1) applied to SupraHub's registry, configuration, and job definitions.

Implements: REQ-1, REQ-2.

Combines: SupraSet, SupraReg, SupraFlo, SupraSku.

Owned by: TekHub (SupraSet, SupraReg, SupraFlo), BizHub (SupraSku).

### SW-2 — the isolation way

Tenancy is enforced by the platform below the application: the framework injects the mandatory tenant filter or the database enforces row-level security; the data-access layer cannot issue an unfiltered query; tests assert isolation. The one D1 ledger is partitioned by tenant; no per-tenant database without a provisioning and migration pipeline.

Implements: REQ-3.

Combines: SupraSec, SupraWho, SupraRec, SupraTap.

Owned by: SecHub (SupraSec, SupraWho), WisHub (SupraRec, SupraTap).

### SW-3 — the zero-trust way

One security model governs UI, API, events, and analytics; every call is verified at the time it is made against a policy decision made separately from enforcement; reads are filtered as well as writes and a forbidden single-entity read does not disclose existence; every integration carries its own least-privilege identity, reviewed like a human account.

Implements: REQ-4, REQ-13.

Combines: SupraSec, SupraWho, SupraVia, SupraLin.

Owned by: SecHub (SupraSec, SupraWho), TekHub (SupraVia), WisHub (SupraLin).

### SW-4 — the api-first way

The contract is written before the code, versioned from day one, and consumer-tested; a gateway sits at the edge; a breaking change fails the build. Hub composition rides these portable contracts — HTTP API, MCP, events — resolved through SupraReg, so a hub can deploy on any cloud.

Implements: REQ-5.

Combines: SupraVia, SupraReg, SupraQue, SupraExp.

Owned by: TekHub (SupraVia, SupraReg, SupraQue), ExpHub (SupraExp).

### SW-5 — the quota way

Every tenant carries budgets from day one, enforced at the composition boundary; limits, not monitoring, hold noisy neighbours down. Quota values themselves are configuration (SupraSet), not code — and are not set by this way; the way demands that quotas exist and are enforced, per tenant and per worker.

Implements: REQ-6.

Combines: SupraPre, SupraTik, SupraFlo, SupraSet.

Owned by: GRCHub (SupraPre), OpsHub (SupraTik), TekHub (SupraFlo, SupraSet).

### SW-6 — the preview way

Nothing reaches production without preview: versioned contracts, a sandbox run, and a verdict on the candidate before promotion. Update-safe is the contract — a release does not break extensions built on released interfaces. Modelled on Workday's update-safe contract and sandbox preview and Salesforce's release preview (§9.1).

Implements: REQ-7.

Combines: SupraBox, SupraFlo, SupraAud, SupraSim.

Owned by: TekHub (SupraFlo), InvHub (SupraBox, SupraSim), SecHub (SupraAud).

### SW-7 — the one-trace way

Logs, metrics, traces, and performance profiling from the first version, per tenant; one trace per run across every hub worker it touches, the SupraWho traceId carried end to end; audit covers views as well as transactions. Profiling (for example Pyroscope from Grafana) is part of observability, not a separate signal: a slow span points at the profile that explains it. Observability is built in, never bolted on.

Implements: REQ-8.

Combines: SupraLin, SupraRec, SupraWho.

Owned by: WisHub (SupraLin, SupraRec), SecHub (SupraWho).

### SW-8 — the clean-core way

The core is touched only through released interfaces; extensions live side-by-side and per-tenant extensions merge only into that tenant. The capability implementations in `src/supra/` are the core; no hub reaches into another hub's code or database. This is SAP's Clean Core (§9.1) applied to SupraHub's one-implementation-per-capability rule, graded A–D under REQ-9's grading.

Implements: REQ-9.

Combines: SupraReg, SupraVia, SupraBox, SupraFlo.

Owned by: TekHub (SupraReg, SupraVia, SupraFlo), InvHub (SupraBox).

### SW-9 — the stateless way

Hub workers are stateless and disposable; state lives only in named durable homes; version control is the source of truth and environments are rebuilt from it. API First, Telemetry, and Authentication & Authorisation are first-class concerns — they point at the api-first way (SW-4), the one-trace way (SW-7), and the zero-trust way (SW-3) respectively.

Implements: REQ-10.

Combines: SupraFlo, SupraRec, SupraSet, SupraTik.

Owned by: TekHub (SupraFlo, SupraSet), OpsHub (SupraTik), WisHub (SupraRec).

### SW-10 — the event-driven way

Long work never blocks a user transaction; it runs async over queues and events, and tenant context is propagated explicitly through every hop and re-enforced at the worker. The async work runs on the one SupraFlo engine, not on per-hub engines.

Implements: REQ-11.

Combines: SupraQue, SupraFlo, SupraWho, SupraTik.

Owned by: TekHub.

### SW-11 — the governed way

The ADM cycle decides what is platform (a reusable building block) vs application (organisation-specific), with Requirements Management at the centre; a standing platform team operates the cycle. The catalogue itself is stewarded by OrgHub (§2.1); the pattern is owned by the hubs whose capabilities it combines.

Implements: REQ-12.

Combines: SupraAud, SupraKno, SupraRec.

Owned by: SecHub (SupraAud), WisHub (SupraKno, SupraRec).

### One way per substrate capability

Drafted 2026-12-02 at the user's request — the names are a draft for the user to correct. One named way per substrate capability, each grounded in that capability's §2 role.

#### SW-12 — the guarded way

SupraSec's way. Identity, access, membership, policy enforcement, and threat detection — SupraSec guards the platform (§2). The way: every caller is identified, every call is checked against policy at the boundary, threats are detected and refused by name; nothing runs unidentified and no policy is enforced by convention. One security model governs every surface (REQ-4); no call is trusted on network position alone (REQ-13).

Implements: REQ-4, REQ-13.

Combines: SupraSec, SupraWho, SupraVia.

Owned by: SecHub (SupraSec, SupraWho), TekHub (SupraVia).

#### SW-13 — the registered way

SupraReg's way. Registry discipline: every platform-selectable thing has one registered identity, one validating reader, and one resolution path (§2). The way: nothing is selectable until it is registered; the registry is the only place a thing's identity is defined; readers validate, they never guess. Customisation is registered metadata (REQ-2); every interface starts as a registered contract (REQ-5); extensions register rather than reach in (REQ-9).

Implements: REQ-2, REQ-5, REQ-9.

Combines: SupraReg, SupraSet, SupraVia.

Owned by: TekHub.

#### SW-14 — the configured way

SupraSet's way. One canonical definition per configurable value, one resolution path per value, and operator-manageable settings instead of code edits (§2). The way: variation is configuration, resolved at runtime from the one canonical definition — never a branch, never a code edit; per-tenant variation is data, metadata, or config (REQ-1); customisation is metadata and config (REQ-2); quota budgets are configuration data, not code (REQ-6).

Implements: REQ-1, REQ-2, REQ-6.

Combines: SupraSet, SupraReg, SupraFlo.

Owned by: TekHub.

#### SW-15 — the recorded way

SupraRec's way. The platform's single run-ledger contract: what a run record is, what each stage must record about its own work, where those records live (§2). The way: every run is recorded once, in the one ledger, partitioned by tenant (REQ-3); the record is the evidence observability traces over (REQ-8); a row that contradicts the run's terminal state is malformed and never papered over.

Implements: REQ-3, REQ-8.

Combines: SupraRec, SupraLin, SupraWho.

Owned by: WisHub (SupraRec, SupraLin), SecHub (SupraWho).

#### SW-16 — the attributed way

SupraWho's way. The validated context that answers who is executing, by whom the work was initiated or delegated, whom the execution is for, and whose tenant/workspace/account scope it runs under (§2). The way: every call carries a validated context, resolved server-side from server-side sources only; a call without context is refused by name; the context survives every async hop and is re-enforced at the worker (REQ-11); the traceId rides in the context, so one trace per run holds across workers (REQ-8); tenancy is carried, not assumed (REQ-3); nothing is trusted on network position alone (REQ-13). SecHub decides the trust policy the context carries (§2).

Implements: REQ-3, REQ-8, REQ-11, REQ-13.

Combines: SupraWho, SupraSec, SupraQue, SupraLin.

Owned by: TekHub (SupraQue), SecHub (SupraWho, SupraSec — decides the trust policy), WisHub (SupraLin).

### SW-17 — the replacement way

The one-home move for a deterministic call. When a deterministic call lives in a duplicate home, move it to its one registered home and delete the old path — never copy it. The move is pinned by the gate test that forbids the old call, and recorded in the slice's §15 note on the program issue. A site that cannot move is named in the gate test as an exception with its reason and owner — never silently. Grounded on main by #6935 slices 1–3 and the unidirectional gate test (`tests/unidirectional_do_boundary.test.ts`) plus the D1 ports: slice 4 (D18) moved the admin tenant-queues handler's membership and session reads from the SessionStore DO to the D1 ports, and the /clear forward stays as a named exception because the transcript and messages it clears have no D1 home. Added 2026-12-03 by #6935 slice 4; the name is a draft for the user to correct.

Implements: REQ-1, REQ-9.

Combines: SupraReg, SupraRec, SupraFlo.

Owned by: TekHub.

### SW-18 — the service way

The one-service move for logic and config in a Durable Object. When logic or config lives in a DO — any DO, including an agent's isolate — move it into a Worker service backed by D1, and put API and MCP layers over that service. The DO keeps only what cannot move: the agent object itself, a think wrapper that calls the service over MCP and holds no logic or config. The move is pinned by the gate test that forbids the old call, and recorded in the slice's §15 note on the program issue. A site that cannot move is named in the gate test as an exception with its reason and owner — never silently. Grounded on main by #7167 (the D7 synthesized-records source home: the DO KV stays authoritative while the D1 home is proven) and the #6935 slices. Added 2026-12-04 by #7167; the name is a draft for the user to correct.

Implements: REQ-1, REQ-5, REQ-9, REQ-10.

Combines: SupraReg, SupraRec, SupraFlo.

Owned by: TekHub.

### SW-19 — the residency-agnostic code way

Handlers depend on ports, not on the host: the same code deploys on a Durable
Object and/or a Worker without change, and residency is configuration, with R2
the preferred default. The engine's journal ports and the workflow port
factories are the mechanism; proven on R2 evidence only. Added 2026-12-06 by
#7266; the name is a draft for the user to correct.

Implements: REQ-1, REQ-9.

Combines: SupraFlo, SupraReg.

Owned by: TekHub.

### SW-20 — the full-deps, no `as never` way

A dispatcher passes the full handler deps, typed; a cast hiding missing deps
is forbidden. A missing dependency fails at build/review time, never as a live
`is not a function` — the #7007 fix pattern. Enforced by review at each
dispatch seam, not by a lint gate. Added 2026-12-06 by #7266; the name is
a draft for the user to correct.

Implements: REQ-9.

Combines: SupraFlo.

Owned by: TekHub.

### SW-21 — the failed-load-is-never-an-empty-state way

A failed load shows error + Retry, never an empty-state text. The user can
tell "nothing ran" from "the load failed". The error notice +
Refresh exist in `JobsPanel.tsx`; suppressing the empty state on failed load
does not. Added 2026-12-06 by #7266; the name is a draft for the user to
correct.

Implements: REQ-8.

Combines: SupraExp, SupraRec.

Owned by: ExpHub (SupraExp), WisHub (SupraRec).

### SW-22 — the one-implementation-irrespective-of-dispatch-mode way

Manual and scheduled dispatch run the same pipeline on the same residency:
one implementation, two doors. Dispatch mode changes when and who, never what
runs. Grounded by #6836 (manual) and #7131 (scheduled joins the same job).
Added 2026-12-06 by #7266; the name is a draft for the user to correct.

Implements: REQ-1, REQ-9.

Combines: SupraFlo, SupraTik, SupraVia.

Owned by: TekHub.

### SW-23 — the run-ledger-as-the-one-record way

The run record in SupraRec D1 is the one record of a run: one run, one row,
one place to look. The same-named DO table is frozen pre-cutover history,
read as history, never merged into the D1 ledger. Added 2026-12-06 by
#7266; the name is a draft for the user to correct.

Implements: REQ-3, REQ-8.

Combines: SupraRec, SupraLin.

Owned by: WisHub.

### SW-24 — the thin-agent way

An agent owns the turn and the improvement loop, and delegates logic, data,
and execution to the platform; it never executes domain logic itself.
Enforced by the #6699 guard — a workflow step must not call an agent unless
the stage itself is agent-backed. Added 2026-12-06 by #7266; the name is
a draft for the user to correct.

Implements: REQ-9.

Combines: SupraFlo, SupraVia, SupraSyn.

Owned by: TekHub (SupraFlo, SupraVia), RSIHub (SupraSyn).

### SW-25 — the copilot way

Human-in-the-loop, assisted: the agent proposes, the human approves each
consequential step or approves the plan; the loop pauses at decision points.
Landed as the assisted loop; the general per-step approval pause relies on
flow-specific waits — a general SupraFlo HITL stage type is #6844 (open).
Added 2026-12-06 by #7266; the name is a draft for the user to correct.

Implements: REQ-4, REQ-13.

Combines: SupraExp, SupraFlo, SupraWho.

Owned by: ExpHub (SupraExp), TekHub (SupraFlo), SecHub (SupraWho).

### SW-26 — the autopilot way

Fully autonomous: the agent runs the loop 24/7, decides within its mandate
and budget; humans approve only the exceptions — money movement, order
placement, anything irreversible. No named, resumable autonomous
loop entity on main: no mandate/budget record, no 24/7 loop runner. Added
2026-12-06 by #7266; the name is a draft for the user to correct.

Implements: REQ-4, REQ-13.

Combines: SupraFlo, SupraPre, SupraExp.

Owned by: TekHub (SupraFlo), GRCHub (SupraPre), ExpHub (SupraExp).

### SW-27 — the loop way

The loop is a named, resumable entity, not a one-shot run: state
running/paused/resumed, sessions, universe, strategy set in D1. "Resume the
loop" continues from recorded state, never restarts. No loop
entity exists on main. Added 2026-12-06 by #7266; the name is a draft for
the user to correct.

Implements: REQ-3, REQ-8.

Combines: SupraRec, SupraFlo.

Owned by: WisHub (SupraRec), TekHub (SupraFlo).

### SW-28 — the one-loop-two-modes way

Copilot and Autopilot are modes of the SAME loop, not two systems; mode is
configuration in SupraSet, switchable without changing logic or data.
Depends on the loop way. Added 2026-12-06 by #7266; the name
is a draft for the user to correct.

Implements: REQ-1, REQ-2.

Combines: SupraSet, SupraFlo.

Owned by: TekHub.

### SW-29 — the RSI self-learning way

The loop improves over agentic loops: outcomes recorded in SupraRec, judged
by SupraAud, evaluated by SupraSim; learning feeds back into strategy;
improvement is measured, not assumed; the loop never rewrites its own
evaluation criteria. No mechanism feeds judged outcomes back into
a loop's strategy yet. Added 2026-12-06 by #7266; the name is a draft for
the user to correct.

Implements: REQ-8, REQ-12.

Combines: SupraRec, SupraAud, SupraSim.

Owned by: WisHub (SupraRec), SecHub (SupraAud), InvHub (SupraSim).

### SW-30 — the engine-improvement way

A fix lands in SupraFlo so all jobs benefit, not in a job; the screener is
the first consumer, not the only one. Grounded by #6836, #6554, and #7131
(sync-await). Added 2026-12-06 by #7266; the name is a draft for the user
to correct.

Implements: REQ-1, REQ-9.

Combines: SupraFlo.

Owned by: TekHub.

### SW-31 — the definition-as-data way

A job is a registered definition in SupraReg; the engine executes it; the
pipeline is config, not code. Definitions are defined/stored through the
job-definition API into D1. Added 2026-12-06 by #7266; the name is a
draft for the user to correct.

Implements: REQ-1, REQ-2, REQ-5.

Combines: SupraReg, SupraFlo.

Owned by: TekHub.

### SW-32 — the idempotent-start way

The same run id returns the same run; safe to retry; a SupraFlo run contract
for every job. A repeat start returns the existing instance with the
`existing` flag. Added 2026-12-06 by #7266; the name is a draft for the
user to correct.

Implements: REQ-8, REQ-11.

Combines: SupraFlo, SupraRec.

Owned by: TekHub (SupraFlo), WisHub (SupraRec).

### SW-33 — the sync-await way

A manual door can await a workflow run synchronously and return its result,
as well as fire-and-forget for scheduled doors. The pattern exists
for discrete jobs; no sync-await exists for JobPipelineWorkflow pipeline
runs. Added 2026-12-06 by #7266; the name is a draft for the user to
correct.

Implements: REQ-11.

Combines: SupraVia, SupraFlo.

Owned by: TekHub.

### SW-34 — the one-workflow way

One host per job; all doors dispatch to it. Grounded by #6836
(ScreenerScreenWorkflow retired) and #7131 (DO runScreen path joins
job:screener). Added 2026-12-06 by #7266; the name is a draft for the user
to correct.

Implements: REQ-1, REQ-9.

Combines: SupraFlo, SupraReg.

Owned by: TekHub.

### SW-35 — the merge-into-the-engine way

Unifying implementations merges capabilities into the engine — lossless and
additive; the survivor is the host that carries the union. A capability with
no home in the survivor is a defect, not a dropped feature. Added 2026-12-06
by #7266; the name is a draft for the user to correct.

Implements: REQ-1, REQ-9.

Combines: SupraFlo, SupraReg.

Owned by: TekHub.

### SW-36 — the two-questions-plus-singularity way

The governance gate every change must pass: (1) right platform — the change
serves the §10 Requirements; (2) platform right — the change follows the
SupraWays, the §15 quality attributes, and conformance; (3) singularity —
exactly one of everything. If any answer is no, the change doesn't proceed.
Recorded in the §15 completion report. Added 2026-12-06 by #7266; the name
is a draft for the user to correct.

Implements: REQ-9, REQ-12.

Combines: SupraAud, SupraKno, SupraRec.

Owned by: SecHub (SupraAud), WisHub (SupraKno, SupraRec).

### SW-37 — the D1 read-back way

A completed run is visible through the one D1 read path: the read resolves
the stored body before parsing it, and a parent collation row's timestamp
comes from the row's createdAtMs with opportunities merged from its
childReportIds shard rows. The DO history stays frozen and unread. Added
2026-12-06 by #7266; the name is a draft for the user to correct.

Implements: REQ-3, REQ-8.

Combines: SupraRec, SupraTap.

Owned by: WisHub.

### SW-38 — the job-status way

Every advertised job-status URL resolves: the Worker serves GET /api/jobs and
GET /api/jobs/{jobId} from D1, with the same auth and tenant scoping as GET
/api/jobs/history. A route the MCP surface advertises but no Worker router
serves is a gap, not a client error. Added 2026-12-06 by #7266; the name
is a draft for the user to correct.

Implements: REQ-5, REQ-8.

Combines: SupraVia, SupraRec.

Owned by: TekHub (SupraVia), WisHub (SupraRec).

### SW-39 — the one-confirmation-store way

One store for report-confirmation holds, read and write agreeing: D1
mas_report_confirmations is the single store; the pending list, the
per-report list, and the confirm route all read and decide through it. The DO
table is the fallback only when AGENT_DB is unbound. Added 2026-12-06 by
#7266; the name is a draft for the user to correct.

Implements: REQ-3, REQ-9.

Combines: SupraRec.

Owned by: WisHub.

### SW-40 — the API and MCP generation way

The one way to build an API operation and an MCP tool: write the operation
once, as one zod schema. Everything after that is generated — the MCP
inputSchema, the OpenAPI document, request validation, and the docs. No
hand-written schema literal exists anywhere in the tool definitions; a pin
test fails the build if one appears. Added 2026-12-06 by #7266; the name
is a draft for the user to correct.

Implements: REQ-1, REQ-5.

Combines: SupraVia, SupraReg, SupraSyn.

Owned by: TekHub (SupraVia, SupraReg), RSIHub (SupraSyn).

### SW-41 — the route-building way

The one way to build an API route: the route is inventoried once in the API
endpoint catalog, its component schemas live once as zod schemas, and the
served spec is generated from those two sources by the one generator. The
explorer catalogue is a generated view of the same spec. Added 2026-12-06 by
#7266; the name is a draft for the user to correct.

Implements: REQ-1, REQ-5.

Combines: SupraVia, SupraReg.

Owned by: TekHub.

### SW-42 — the API adapter way

The one way to serve an API route: a framework-free contract handler plus one
definition in the contract route table, mounted by the one Hono adapter —
auth resolved once per request, bodies validated from zod, errors mapped to
the one coded shape. No handler imports the framework; no route runs behind
both the adapter and the old router. Added 2026-12-06 by #7266; the name
is a draft for the user to correct.

Implements: REQ-5, REQ-9, REQ-10.

Combines: SupraVia, SupraReg.

Owned by: TekHub.

### SW-43 — the singular responsibility and implementation way

A responsibility and its implementation must be singular, and a change must
be holistic, platform-wide, and full-stack: one responsibility has exactly
one owner and exactly one implementation; a change moves the whole
responsibility; a guard that suppresses a symptom is not a fix — when a
defect is found, the cause is fixed and the guard is removed. Added
2026-12-06 by #7266; the name is a draft for the user to correct.

Implements: REQ-1, REQ-9.

Combines: SupraReg, SupraFlo.

Owned by: TekHub.

### SW-44 — the isolate way

A capability is one logical unit — it works as a single logical unit, but may
be physically deployed across one or many workers. It scales, deploys, and
fails independently as a unit. Granularity is logical (user, 2026-12-04).
Added 2026-12-06 by #7266; the name is a draft for the user to
correct.

Implements: REQ-1, REQ-10.

Combines: SupraReg, SupraFlo.

Owned by: TekHub.

### SW-45 — the consume way

Platforms consume each other only through defined ports, never direct
imports: one barrel per capability, one alias map, one registry. Forbidden:
deep relative imports, importing another capability's internals, hardcoded
paths in routes or config. Enforced by lint. Added 2026-12-06 by
#7266; the name is a draft for the user to correct.

Implements: REQ-5, REQ-9.

Combines: SupraReg, SupraVia.

Owned by: TekHub.

### SW-46 — the compose way

Workflow-of-workflows on SupraFlo: one engine, one scheduler, one ledger; no
parallel orchestrators. Generalizes the landed one-workflow way (screener) to
every job family. Added 2026-12-06 by #7266; the name is a
draft for the user to correct.

Implements: REQ-1, REQ-9.

Combines: SupraFlo, SupraQue.

Owned by: TekHub.

### SW-47 — the unify way

One ledger, one registry, one config via SupraRec / SupraReg / SupraSet: one
source of truth across all platforms. A second ledger, registry, or config
path is drift. Added 2026-12-06 by #7266; the name is a draft
for the user to correct.

Implements: REQ-1, REQ-2, REQ-3.

Combines: SupraRec, SupraReg, SupraSet.

Owned by: WisHub (SupraRec), TekHub (SupraReg, SupraSet).

### SW-48 — the reside way

R2 workflow residency by default: deterministic work, no DOs. Sharpens the
landed residency ways with the no-DO rule — nothing executes in a DO except
agent code. Added 2026-12-06 by #7266; the name is a draft for
the user to correct.

Implements: REQ-10, REQ-11.

Combines: SupraFlo, SupraTik.

Owned by: TekHub.

### SW-49 — the conforming-surface way

Every surface a person sees renders conforming: one shell (PageTemplate), the released ui/ primitives only, token-only styling, every control named, every tab/sub-tab/menu/sub-menu on its own unique URL, step-up confirmation for consequential actions. A surface is done only when conforming on all axes. The way names the pattern; the §8 page-touch checklist proves it — the checklist's items each name their proof gate, and the #3837 gate automation runs the checklist on every UX change. Grounded on main by the #3695 programme and the #3830 audit baseline. Added 2026-12-06 by #7266; the name is a draft for the user to correct.

Implements: REQ-1, REQ-4, REQ-9.

Combines: SupraExp, SupraSec, SupraReg.Owned by: ExpHub (SupraExp), SecHub (SupraSec), TekHub (SupraReg).

### SW-50 — the one-way building way

Skills-based agentic SDLC for building modular, reliable, scalable, secure, and reusable systems with consistency and uniformity — Agentic DevOps, One-Way Building: the one way of building the system, enforced. One canonical implementation per slot, from issue to merged gitops §15, enforced by a failing build: the register (`tests/one_way_register.json`) names the one implementation per slot, the census test fails the build on a duplicate, and the gitops §15 completion report records the entry. The definition is written (supraway.md §2); the mechanism (the register, S2, and the workflow wiring, S3) is not on main yet. The mechanism lands when S2/S3 land. Added 2026-12-06 by #7266; the name is confirmed by the user.

Implements: REQ-1, REQ-9, REQ-12 (decided by Ceos 2026-12-07).

Combines: SupraReg, SupraRec.

Owned by: OrgHub.

### SW-51 — the deterministic way

D1 is authoritative for deterministic work; no DO-to-D1 migration or backfill, ever. Deterministic logic runs on Workers; deterministic data lives in D1; all sync and async deterministic work runs on SupraFlo R2 — sync and async are delivery modes over the one dispatch, never separate residencies. A write that cannot land in D1 refuses by name or queues to SupraQue for retry/DLQ; no DO fallback. D1 data is ACID through D1 transactions, batch writes, and versioned conditional writes. Added 2026-12-08 by #7378; defined by ADR 0044.

Implements: REQ-1, REQ-10, REQ-11.

Combines: SupraFlo, SupraRec, SupraTik.

Owned by: TekHub.

### SW-52 — the metered way

Metering is a real gate: pay-per-use and/or subscription coverage is checked in D1 before the work is served, and no payment or subscription means no usage. The D1 usage-events write must succeed before the work is served; a failed meter write refuses the operation or queues for retry/DLQ, never logs and continues, never falls through to a DO-only write. Added 2026-12-08 by #7378; defined by ADR 0045.

Implements: REQ-6, REQ-8.

Combines: SupraPay, SupraSub, SupraRec.

Owned by: FinHub (SupraPay, SupraSub), WisHub (SupraRec).

### SW-53 — the agentic way

Agent code is thin: only multi-modal, multi-model, multi-turn, and multi-agent concerns, using channels and tools. It owns no API, service, or MCP; those run on Workers and are reused, never hosted in DOs. All business/domain logic and data is non-DO. Added 2026-12-08 by #7378; defined by ADR 0044.

Implements: REQ-9, REQ-10.

Combines: SupraVia, SupraFlo.

Owned by: RSIHub (agent), TekHub (SupraFlo, SupraVia).

### SW-54 — the coded-failure way

Every failure in the platform is a coded outcome from the one catalog, never a raw string, never a silent log. A failure names its code, its surface, and its remedy. The business message goes to the user, the technical detail goes to the log, and the raw upstream body reaches neither. A failed write that matters refuses by name or queues to SupraQue for retry/DLQ, never logs and continues. A genuine empty is explicit and distinguishable from a failure, and no surface renders another broker's failure under its own name. Every client fetch of a broker read goes through the one routing rule, which serves the tenant's selected broker only. Added 2026-12-08 by #7402; defined by #7402.

Implements: REQ-8, REQ-5, REQ-4.

Combines: SupraAud, SupraRec, SupraLin.

Owned by: SecHub (SupraAud), WisHub (SupraRec, SupraLin).

### SW-55 — the data-layer way

D1 is the one data layer — one store, one schema, one migration discipline. A single 3NF schema (Drizzle, externalized SQL DDL) defines every table; every read and write goes through the data layer, data foundation, and Drizzle ORM layer; migrations reconcile rather than guess; nothing but framework / runtime / platform tables lives in a DO — SupraHub runs everything in D1; a DO table is frozen history, read as history, never merged into the D1 ledger. Added 2026-12-10 by #3837; defined by #7320.

Implements: REQ-1, REQ-9.

Combines: SupraRec.

Owned by: CDO lane (data layer).

### SW-56 — the resolution way

Env, exec mode, context, and selections all resolve through the one platform resolver — no second resolver, no direct env reads in business code, no hand-built context. The resolver runs once per session/request and yields platform → tenant → user → subscription/tier → role; missing config is a named refusal, never a silent default. Added 2026-12-10 by #3837; defined by #7320.

Implements: REQ-2, REQ-3.

Combines: SupraSet, SupraReg.

Owned by: CEO lane (env / exec / context / resolvers).

### SW-57 — the identity way

One identity model — authentication once, authorization enforced at the door, audit stamped on the record. Identity is resolved once per request (session first, service token second); no handler re-resolves auth; authorization is enforced where the door admits; every consequential action carries the actor on its run/audit record. Added 2026-12-10 by #3837; defined by #7320.

Implements: REQ-4.

Combines: SupraWho, SupraSec.

Owned by: SecHub (IAAA), CISO lane.

### SW-58 — the client-to-server communication way

The client reaches the server through exactly one transport per channel, chosen by what the surface needs. Request/response goes through the typed v2 client (`platformApiClient`); `apiFetch` is the legacy path, deprecated by #7390, retired family by family. Streaming conversation goes through the WebSocket to the OrchestratorAgent; MCP is agent→tool on the server, never browser→server; agent-to-agent traffic is A2A, server-side only. The wrapper validates the payload shape it hands to the panel — a list returns an array or the wrapper throws, so the panel renders its error state instead of crashing. Added 2026-12-10 by #3837; defined by #3837.

Implements: REQ-1, REQ-4.

Combines: SupraVia, SupraExp.

Owned by: CTO lane (API programme #6439).

### SW-59 — the delivery way

Every completed run's outputs are delivered through SupraPub and only SupraPub: one delivery invocation per run per channel, claimed through the one suppressor before sending, recorded as SupraRec delivery evidence after. No agent, pipeline, workflow, or service sends on any channel itself. Full definition: `docs/supra/supraways/suprapub-supraway.md`. Added 2026-12-11 by #7579; defined by #7579.

Implements: REQ-1, REQ-8.

Combines: SupraPub, SupraRec, SupraQue.

Owned by: TekHub, CTO lane.

### SW-60 — the channel way

A delivery channel is an adapter behind the one transport port, registered in the SupraPub channel registry. Slack, email, webhook, and social are channels, not capabilities: none owns a contract, a store, a config definition, or a door of its own. Full definition: `docs/supra/supraways/suprapub-supraway.md`. Added 2026-12-11 by #7579; defined by #7579.

Implements: REQ-1, REQ-9.

Combines: SupraPub, SupraReg, SupraSet.

Owned by: TekHub, CTO lane.

### Mapping: requirement ↔ SupraWay

Every requirement maps to at least one SupraWay; every SupraWay maps to at least one requirement.

| Requirement | SupraWay(s) |
|---|---|
| Requirement | SupraWay(s) |
|---|---|
| REQ-1 | SW-1 (the metadata way), SW-14 (the configured way), SW-17 (the replacement way), SW-18 (the service way), SW-19 (the residency-agnostic code way), SW-22 (the one-implementation-irrespective-of-dispatch-mode way), SW-28 (the one-loop-two-modes way), SW-30 (the engine-improvement way), SW-31 (the definition-as-data way), SW-34 (the one-workflow way), SW-35 (the merge-into-the-engine way), SW-40 (the API and MCP generation way), SW-41 (the route-building way), SW-43 (the singular responsibility and implementation way), SW-44 (the isolate way), SW-46 (the compose way), SW-47 (the unify way), SW-49 (the conforming-surface way), SW-50 (the one-way building way), SW-51 (the deterministic way), SW-55 (the data-layer way), SW-58 (the client-to-server communication way), SW-59 (the delivery way), SW-60 (the channel way) |
| REQ-2 | SW-1 (the metadata way), SW-13 (the registered way), SW-14 (the configured way), SW-28 (the one-loop-two-modes way), SW-31 (the definition-as-data way), SW-47 (the unify way), SW-56 (the resolution way) |
| REQ-3 | SW-2 (the isolation way), SW-15 (the recorded way), SW-16 (the attributed way), SW-23 (the run-ledger-as-the-one-record way), SW-27 (the loop way), SW-37 (the D1 read-back way), SW-39 (the one-confirmation-store way), SW-47 (the unify way), SW-56 (the resolution way) |
| REQ-4 | SW-3 (the zero-trust way), SW-12 (the guarded way), SW-25 (the copilot way), SW-26 (the autopilot way), SW-49 (the conforming-surface way), SW-54 (the coded-failure way), SW-57 (the identity way), SW-58 (the client-to-server communication way) |
| REQ-5 | SW-4 (the api-first way), SW-13 (the registered way), SW-18 (the service way), SW-31 (the definition-as-data way), SW-38 (the job-status way), SW-40 (the API and MCP generation way), SW-41 (the route-building way), SW-42 (the API adapter way), SW-45 (the consume way), SW-54 (the coded-failure way) |
| REQ-6 | SW-5 (the quota way), SW-14 (the configured way), SW-52 (the metered way) |
| REQ-7 | SW-6 (the preview way) |
| REQ-8 | SW-7 (the one-trace way), SW-15 (the recorded way), SW-16 (the attributed way), SW-21 (the failed-load-is-never-an-empty-state way), SW-23 (the run-ledger-as-the-one-record way), SW-27 (the loop way), SW-29 (the RSI self-learning way), SW-32 (the idempotent-start way), SW-37 (the D1 read-back way), SW-38 (the job-status way), SW-52 (the metered way), SW-54 (the coded-failure way), SW-59 (the delivery way) |
| REQ-9 | SW-8 (the clean-core way), SW-13 (the registered way), SW-17 (the replacement way), SW-18 (the service way), SW-19 (the residency-agnostic code way), SW-20 (the full-deps, no `as never` way), SW-22 (the one-implementation-irrespective-of-dispatch-mode way), SW-24 (the thin-agent way), SW-30 (the engine-improvement way), SW-34 (the one-workflow way), SW-35 (the merge-into-the-engine way), SW-36 (the two-questions-plus-singularity way), SW-39 (the one-confirmation-store way), SW-42 (the API adapter way), SW-43 (the singular responsibility and implementation way), SW-45 (the consume way), SW-46 (the compose way), SW-49 (the conforming-surface way), SW-50 (the one-way building way), SW-53 (the agentic way), SW-55 (the data-layer way), SW-60 (the channel way) |
| REQ-10 | SW-9 (the stateless way), SW-18 (the service way), SW-42 (the API adapter way), SW-44 (the isolate way), SW-48 (the reside way), SW-51 (the deterministic way), SW-53 (the agentic way) |
| REQ-11 | SW-10 (the event-driven way), SW-16 (the attributed way), SW-32 (the idempotent-start way), SW-33 (the sync-await way), SW-48 (the reside way), SW-51 (the deterministic way) |
| REQ-12 | SW-11 (the governed way), SW-29 (the RSI self-learning way), SW-36 (the two-questions-plus-singularity way), SW-50 (the one-way building way) |
| REQ-13 | SW-3 (the zero-trust way), SW-12 (the guarded way), SW-16 (the attributed way), SW-25 (the copilot way), SW-26 (the autopilot way) |

| SupraWay | Requirement(s) |
|---|---|
| SW-1 (the metadata way) | REQ-1, REQ-2 |
| SW-2 (the isolation way) | REQ-3 |
| SW-3 (the zero-trust way) | REQ-4, REQ-13 |
| SW-4 (the api-first way) | REQ-5 |
| SW-5 (the quota way) | REQ-6 |
| SW-6 (the preview way) | REQ-7 |
| SW-7 (the one-trace way) | REQ-8 |
| SW-8 (the clean-core way) | REQ-9 |
| SW-9 (the stateless way) | REQ-10 |
| SW-10 (the event-driven way) | REQ-11 |
| SW-11 (the governed way) | REQ-12 |
| SW-12 (the guarded way) | REQ-4, REQ-13 |
| SW-13 (the registered way) | REQ-2, REQ-5, REQ-9 |
| SW-14 (the configured way) | REQ-1, REQ-2, REQ-6 |
| SW-15 (the recorded way) | REQ-3, REQ-8 |
| SW-16 (the attributed way) | REQ-3, REQ-8, REQ-11, REQ-13 |
| SW-17 (the replacement way) | REQ-1, REQ-9 |
| SW-18 (the service way) | REQ-1, REQ-5, REQ-9, REQ-10 |
| SW-19 (the residency-agnostic code way) | REQ-1, REQ-9 |
| SW-20 (the full-deps, no `as never` way) | REQ-9 |
| SW-21 (the failed-load-is-never-an-empty-state way) | REQ-8 |
| SW-22 (the one-implementation-irrespective-of-dispatch-mode way) | REQ-1, REQ-9 |
| SW-23 (the run-ledger-as-the-one-record way) | REQ-3, REQ-8 |
| SW-24 (the thin-agent way) | REQ-9 |
| SW-25 (the copilot way) | REQ-4, REQ-13 |
| SW-26 (the autopilot way) | REQ-4, REQ-13 |
| SW-27 (the loop way) | REQ-3, REQ-8 |
| SW-28 (the one-loop-two-modes way) | REQ-1, REQ-2 |
| SW-29 (the RSI self-learning way) | REQ-8, REQ-12 |
| SW-30 (the engine-improvement way) | REQ-1, REQ-9 |
| SW-31 (the definition-as-data way) | REQ-1, REQ-2, REQ-5 |
| SW-32 (the idempotent-start way) | REQ-8, REQ-11 |
| SW-33 (the sync-await way) | REQ-11 |
| SW-34 (the one-workflow way) | REQ-1, REQ-9 |
| SW-35 (the merge-into-the-engine way) | REQ-1, REQ-9 |
| SW-36 (the two-questions-plus-singularity way) | REQ-9, REQ-12 |
| SW-37 (the D1 read-back way) | REQ-3, REQ-8 |
| SW-38 (the job-status way) | REQ-5, REQ-8 |
| SW-39 (the one-confirmation-store way) | REQ-3, REQ-9 |
| SW-40 (the API and MCP generation way) | REQ-1, REQ-5 |
| SW-41 (the route-building way) | REQ-1, REQ-5 |
| SW-42 (the API adapter way) | REQ-5, REQ-9, REQ-10 |
| SW-43 (the singular responsibility and implementation way) | REQ-1, REQ-9 |
| SW-44 (the isolate way) | REQ-1, REQ-10 |
| SW-45 (the consume way) | REQ-5, REQ-9 |
| SW-46 (the compose way) | REQ-1, REQ-9 |
| SW-47 (the unify way) | REQ-1, REQ-2, REQ-3 |
| SW-48 (the reside way) | REQ-10, REQ-11 |
| SW-49 (the conforming-surface way) | REQ-1, REQ-4, REQ-9 |
| SW-50 (the one-way building way) | REQ-1, REQ-9, REQ-12 |
| SW-51 (the deterministic way) | REQ-1, REQ-10, REQ-11 |
| SW-52 (the metered way) | REQ-6, REQ-8 |
| SW-53 (the agentic way) | REQ-9, REQ-10 |
| SW-54 (the coded-failure way) | REQ-8, REQ-5, REQ-4 |
| SW-55 (the data-layer way) | REQ-1, REQ-9 |
| SW-56 (the resolution way) | REQ-2, REQ-3 |
| SW-57 (the identity way) | REQ-4 |
| SW-58 (the client-to-server communication way) | REQ-1, REQ-4 |
| SW-59 (the delivery way) | REQ-1, REQ-8 |
| SW-60 (the channel way) | REQ-1, REQ-9 |

Coverage: 13 requirements, 13 rows in the requirement table, all 13 REQ ids referenced in §11 definitions; 60 SupraWays, 60 rows in the reverse table, all 60 SW ids defined above. No requirement is unmapped; no SupraWay is unmapped.

## 12. Extensibility, customization, enhancement, and plug-ins

The four terms answer four different questions, and they must not be used interchangeably: extensibility asks what new behavior the platform can gain; customization asks how existing behavior varies per tenant; enhancement asks how the core itself improves; plug-ins ask how new behavior ships. Each has its own mechanism; using one term's mechanism for another's question is how platforms end up with per-tenant code forks, core edits dressed as extensions, and ungoverned add-ons. The models are §9's: Salesforce's metadata-driven customization and AppExchange managed packages, Workday Extend's update-safe contract, and SAP's side-by-side extensions under Clean Core (§9.1).

| Term | What changes | Mechanism | Governed by |
|---|---|---|---|
| Extensibility | New behavior the platform did not have | Side-by-side modules on released interfaces | REQ-9, SW-8 (the clean-core way) |
| Customization | Existing behavior, varied per tenant | Metadata and config only | REQ-1, REQ-2, SW-1 (the metadata way) |
| Enhancement | An existing capability, made better | The improvement plane | SW-11 (the governed way), SW-6 (the preview way) |
| Plug-in | Nothing by itself — it is the shipping unit | A versioned, registered package | REQ-5, REQ-7, REQ-13; SW-4, SW-6, SW-3 |

### 12.1 Extensibility — new behavior without changing the core

Extensibility is the platform gaining new behavior — a new capability, a new hub, a new door, a new job family — without changing the core. The mechanism is side-by-side modules on released interfaces (REQ-9, SW-8 the clean-core way): the module is registered in SupraReg, executed on SupraFlo, and isolated in SupraBox where it is untrusted or under evaluation. The core is never edited to add behavior; an extension that needs a core change is not an extension, it is an enhancement (§12.3) and goes through the improvement plane. This is SAP's side-by-side model (§9.1: extensions on BTP, core touched only through released APIs/events) and Salesforce's AppExchange model (managed packages from ISVs, subject to security review — research report behind §9.1).

### 12.2 Customization — per-tenant variation of behavior that already exists

Customization is per-tenant variation of behavior that already exists — fields, workflows, pickers, settings, UX, security rules. The mechanism is metadata and config only (REQ-1, REQ-2, SW-1 the metadata way), merged per tenant, never a code fork. Customization is data the platform reads: SupraReg's registered identities and validating readers, SupraSet's canonical values, SupraSku's product definitions, SupraFlo's job definitions as data. A customization that needs code is not a customization — it is an extension (§12.1) or an enhancement (§12.3). This is Salesforce's metadata-driven model (§9.1: objects, fields, and code as metadata in the Universal Data Dictionary), Workday's tenants as separate logical instances with their own configuration (§9.1), and SAP's per-tenant CDS extensions merged only into that tenant (§9.1).

### 12.3 Enhancement — improving an existing capability itself

Enhancement is improving an existing capability itself — a better algorithm, a new stage, a faster path. The mechanism is the improvement plane (§7): proposed, built, sandboxed, judged by SupraAud, promoted or reversed (SW-11 the governed way, SW-6 the preview way), and carried through the capability lifecycle in SupraSku (propose → build → optimize → retire). Enhancements change the core and are therefore governed; extensions do not change the core and therefore are not. An enhancement that ships without a verdict is drift, not improvement. This is Workday's update-safe contract (§9.1: the platform commits to not breaking Extend apps across releases) applied to the platform's own capabilities: an enhancement must not break extensions built on released interfaces (REQ-7).

### 12.4 Plug-ins — the packaging and delivery unit for extensions

A plug-in is how an extension ships; an extension is what it does. A plug-in is a versioned, registered module — a tool, an MCP server, a door, a UX module, a job family, an event handler — that declares its contract, its permissions, and its tenant scope. It is discovered via SupraReg (REQ-5: the contract exists before the code, versioned from day one, consumer-tested — SW-4 the api-first way); it runs under SupraSec policy and SupraPre gates (REQ-13: its own least-privilege identity — SW-3 the zero-trust way); it is sandboxed in SupraBox for evaluation and promoted through the preview way (REQ-7, SW-6); and it is retired through the lifecycle (SupraSku). A plug-in that declares no contract, no permissions, or no tenant scope is not registered. This is Salesforce's AppExchange model (§9.1: managed packages as metadata from ISVs, subject to security review) applied to SupraHub's registry and sandbox.

### 12.5 What else to consider

**Extension points.** The platform's enumerated extension points are the places a plug-in can attach: doors (SupraVia — named doors, §3B), job families (SupraFlo — every job family as data, §3B), pickers and vocabulary (SupraReg — registered identities and validating readers, §3B), UX modules (SupraExp — per-hub modules lazy-loaded by the shell, §5.2), MCP tools (SupraVia doors and SupraSyn — tools written, tested, and registered, §3B), event handlers (SupraQue — queues, events, DLQs, §3B), scheduled jobs (SupraTik — cron triggers and schedule ticks, §3B), and payment and delivery hooks (SupraPay — the one payments path; SupraPub — the one delivery path, §3B). A plug-in attaches only at an enumerated extension point; there is no unlisted way in. (REQ-5, SW-4.)

**Plug-in lifecycle.** Propose → register → validate → sandbox → preview → promote → retire, with human approval at promotion (SW-6 the preview way, SW-11 the governed way; SupraSku lifecycle, §3B; SupraAud verdicts, §3B). Validation checks the declared contract, permissions, and tenant scope before the plug-in runs anywhere; the sandbox run (SupraBox) is where it earns its verdict; promotion is the human decision, not an automatic step. Retirement removes the registration, so the plug-in can no longer be discovered or run. (REQ-7, REQ-13.)

**Versioning and compatibility.** Every plug-in contract carries a version; consumers pin a compatible range, and a breaking change ships as a new version, never a silent edit (§8). Update-safe is the contract: a platform upgrade never breaks a tenant's plug-ins (REQ-7; Workday's update-safe contract, §9.1). A plug-in that depends on an unreleased interface is not update-safe and is not promoted. (REQ-5, SW-4, SW-6.)

**Isolation and security.** Every plug-in runs under its own least-privilege identity, reviewed like a human account (REQ-13, §9.3 item 6); untrusted plug-ins run in SupraBox, never in production (§3B); SupraPre gates every plug-in call by name (SW-5 the quota way, §3B); tenancy is enforced below the application, so a plug-in cannot read another tenant's data (REQ-3, SW-2). A plug-in that asks for broader scope than its declared contract is refused. (REQ-3, REQ-13, SW-2, SW-3.)

**Tenant scope.** A plug-in is platform-wide or per-tenant, declared at registration (SupraWho carries the tenant scope, §2). A per-tenant plug-in merges only into that tenant, the same way per-tenant extensions merge only into that tenant (REQ-9, SW-8; SAP per-tenant CDS extensions, §9.1). A platform-wide plug-in is available to every tenant that enables it; enabling is a tenant decision, not a platform default. (REQ-3, REQ-9.)

**Discovery and marketplace.** Plug-ins are discovered through SupraReg (§2: one registered identity, one validating reader, one resolution path). The curated partner marketplace is SupraMkt (§3B: the curated partner marketplace, developer sponsorships, and the deal feed) — the AppExchange model (§9.1) applied to SupraHub. Whether plug-ins are first party only or open to partners is open (Open questions 3); the marketplace exists either way as the discovery surface. (SupraReg, SupraMkt.)

**Monetization.** Paid plug-ins are charged through SupraPay (§3B: the one payments path — gate, charge or cover, verify, receipt, compensate, reconcile) and billed through SupraSub (§3B: subscriptions, invoices, refunds). A plug-in's price is metadata (SupraSet), not code; a plug-in that cannot start after payment is compensated (SupraPay). (SupraPay, SupraSub, REQ-5.)

**Ownership, support, and deprecation.** Who owns a plug-in — the hub whose capability it extends, or its author — is open (Open questions 4). What is fixed is that every plug-in names an owner and a support path at registration, and deprecation follows the SupraSku lifecycle (propose → build → optimize → retire, §3B) with a verdict from SupraAud. An ownerless plug-in is not promoted; a deprecated plug-in is retired, not left running. (SupraSku, SupraAud.)

**Assurance.** SupraAud judges plug-ins with verdicts (§3B: performance evaluation, drift detection — a verdict names whether a run performed, and by how much); contract tests (REQ-5, §8) fail the build when a plug-in's declared contract drifts from its implementation. A plug-in with no verdict does not promote. (SupraAud, REQ-5.)

**The boundary — what is customizable and what is fixed.** The ledger, the security model, and the substrate are not customizable per tenant: SupraRec is the one ledger (§3B; REQ-3), SupraSec is the one security model (REQ-4, SW-3), and the five substrate capabilities are defined once and consumed by every hub (§2). A tenant may customize fields, workflows, pickers, settings, UX, and security rules within the model; it may not customize the model itself, the ledger, or the registry. What a tenant may not change is itself a contract, enforced by SupraSec at the boundary (§5 rule 3). (REQ-3, REQ-4, §2, §5.)

## 13. Personas — who each hub serves

The classification is by surface and audience, not by hub: a hub can serve more than one persona, and most do. Three labels are used. **CX (customer experience)** is the customer-facing surface — the person or tenant who buys and uses the product. **UX (internal user experience)** is the people inside the organization who run, govern, and decide. **DX (developer experience)** is the people who build on the platform. Consuming SupraExp does not make a hub customer-facing — every hub's surface renders through SupraExp (§3) — the audience does.

### 13.1 Per hub: CX, UX, DX

| Hub | CX | UX | DX | Who they are |
|---|---|---|---|---|
| OrgHub | — | UX | — | Executives (CEO), strategy and workforce — SupraKno evidence, SupraRev realized benefits, SupraAud verdicts |
| BizHub | CX | UX | DX | Customers via referrals and the marketplace; commercial teams; partner developers via SupraMkt developer sponsorships |
| ExpHub | CX | UX | DX | The shell (§5.2) — serves all three personas through the composed surface: customers use the product, internal users work their hub's surface, developers use the platform surfaces |
| OpsHub | — | UX | — | Operators, trading operations — SupraExe execution, SupraTik schedules, SupraPre refusals |
| TekHub | — | — | DX | Platform engineers — the runtime, the engine, the registry, the doors |
| WisHub | — | UX | DX | Analysts, researchers, data stewards (UX); data engineers (DX) — SupraTap ingestion, SupraKno knowledge, SupraLin lineage, SupraRec ledger |
| RSIHub | — | — | DX | Agent and tool developers — synthesis (SupraSyn), evaluation (SupraBox, SupraAud) |
| FinHub | CX | UX | — | Customers via subscriptions and payments (CX); finance teams (UX) — SupraPay, SupraSub, SupraRev |
| GRCHub | — | UX | — | Legal, compliance, risk — SupraPre limits, SupraLin audit trace, SupraAud verdicts |
| InvHub | — | UX | — | Investment team, researchers — SupraRes screens, SupraSim simulations, SupraCap allocation, SupraBox sandboxes |
| SecHub | — | UX | — | Security, assurance — SupraSec policy, SupraAud verdicts |

Notes: FinHub is CX for the paying customer and UX for the finance team — the same hub, two audiences, two surfaces. BizHub is the only hub besides ExpHub that serves all three: CX through SupraSoc and SupraMkt, UX through its commercial teams, DX through partner developers. ExpHub is the shell, so it serves all three personas by construction — every persona meets the platform through the composed surface it renders (§5.2), even when the work itself belongs to another hub.

### 13.2 Additional personas

**End customers / platform users.** The people who use the product, NextGenTP, through the composed surface (ExpHub shell). They run screens and research (SupraRes), place and track orders (SupraExe, SupraCap), pay (SupraPay) and manage subscriptions (SupraSub), refer others (SupraSoc), and browse the marketplace (SupraMkt). Read-write within their own tenant scope, carried by SupraWho (§2); they never see another tenant's data (REQ-3). Hubs: ExpHub (the surface), BizHub, FinHub, InvHub, OpsHub.

**Tenant administrators.** Configure the tenant, manage membership and billing: SupraSet (configuration), SupraSec (identity, access, membership), SupraSub (billing), SupraReg (registered identities). Hubs: TekHub (SupraSet, SupraReg), SecHub (SupraSec), FinHub (SupraSub). Ambiguity, marked rather than guessed: a tenant administrator straddles CX and UX — an internal user of their own tenant, not a platform customer and not a platform operator. They administer the tenant; they do not operate the platform.

**Auditors and regulators.** Read-only evidence consumers: the SupraRec ledger (WisHub), the SupraLin trace (WisHub), SupraAud verdicts (SecHub), with GRCHub consuming the same evidence for obligations. They verify the platform; they do not use the product. Read-only by definition — a write from an auditor is not an audit; any auditor action that changes state goes through the same SupraWho context and SupraSec policy as any other call (§5 rule 3).

**AI agents as consumers.** A non-human persona: agents call doors, tools, and jobs via SupraVia and MCP (TekHub), run work on SupraFlo, and use synthesized tools (SupraSyn, RSIHub). They carry the same validated SupraWho context and the same SupraSec policy as humans (§5 rule 3, REQ-13) — an agent is a consumer, not a hub, and it acts only through a hub's doors with a validated context. An agent without context is refused by name, exactly as a human without context would be.

**Support and customer success.** Internal: resolve issues by reading institutional memory (SupraKno) and run records (SupraRec) — WisHub. Read-mostly; they investigate, they do not operate. They meet the customer through the composed surface (ExpHub shell) but their work is diagnosis, not the customer's work.

**Service accounts and integrations.** System identities, one per integration, with least-privilege scopes (REQ-13; §9.3 item 6 — one identity per integration, reviewed like a human account). They enter through SupraVia doors (TekHub), are registered in SupraReg (TekHub), and are governed by SupraSec policy (SecHub). A shared integration identity is not permitted; an integration that asks for broader scope than its declared contract is refused (REQ-13).

### 13.3 Summary

| Persona | Hubs serving it | Primary capabilities | Notes |
|---|---|---|---|
| End customers (CX) | ExpHub, BizHub, FinHub, InvHub, OpsHub | SupraExp, SupraSku, SupraRes, SupraExe, SupraPay, SupraSub, SupraSoc, SupraMkt | Read-write within their own tenant scope (SupraWho, REQ-3) |
| Internal users (UX) | OrgHub, OpsHub, FinHub, GRCHub, InvHub, SecHub, WisHub, BizHub | SupraKno, SupraRec, SupraAud, SupraPre, SupraCap, SupraExe | The largest group; split by role, not one persona |
| Developers (DX) | TekHub, RSIHub, WisHub, BizHub, ExpHub (shell) | SupraFlo, SupraReg, SupraVia, SupraSyn, SupraBox, SupraTap | Includes plug-in authors (§12) |
| Tenant administrators | TekHub, SecHub, FinHub | SupraSet, SupraSec, SupraSub, SupraReg | Straddles CX and UX — internal to the tenant, not the platform (see §13.2) |
| Auditors and regulators | WisHub, SecHub, GRCHub | SupraRec, SupraLin, SupraAud | Read-only by definition |
| AI agents | TekHub, RSIHub | SupraVia, SupraFlo, SupraSyn, SupraWho | Non-human; same context and policy as humans (§5 rule 3, REQ-13) |
| Support and customer success | WisHub, ExpHub (shell) | SupraKno, SupraRec | Read-mostly; investigate, do not operate |
| Service accounts and integrations | TekHub, SecHub | SupraVia, SupraReg, SupraSec | One identity per integration, least privilege (REQ-13) |

## 14. Further considerations — a platform of platforms, especially an agentic one

SupraHub is a platform of platforms (§5: eleven hubs composed into one platform) and it is agentic: agents are first-class consumers (§13.2) that call doors, tools, and jobs. The considerations below are what that combination adds beyond §§1–13. Each states what it is, why it matters for an agentic platform of platforms, what it touches, and whether the doc as written covers it, partially covers it, or leaves it open. Nothing here invents a capability or a hub. Status across the fourteen: 1 covered (§14.13), 8 partially covered, 5 open.

### 14.1 Agent identity and delegation

An agent is an actor with its own identity, distinct from the user it acts for. SupraWho carries the fields that make delegation legible: initiatingPrincipalId (who started the work), delegationId (the delegation the agent runs under), approvalReference (the approval it relies on), plus the tenant, workspace, and account scope (§2). A delegation chain records who delegated to whom, and revoking a delegation must stop the agent's work, not merely its next login. The difference between an agent acting for a user and acting autonomously is a difference in the context it carries, not in the code it runs: an agent acting for a user carries that user's initiating principal; an agent acting autonomously carries the platform or the tenant as its principal and a narrower permission set. Agents are consumers (§13), not hubs — no agent owns a capability. Why it matters: in a platform of platforms an agent crosses hub boundaries, so identity must survive every hop (§5 rule 3) and every hub must be able to answer "who acted, for whom, under what delegation". **Status: partially covered.** SupraWho carries the fields; the delegation-depth limit, the impersonation rules (when an agent may present as its principal and when it must present as itself), and the autonomous-acting permission set are open.

### 14.2 Human-in-the-loop and approvals

Approval is required where the action is irreversible, moves value, or speaks for the platform: money movement (SupraPay), order placement (SupraExe), external communication (SupraPub), and any action that cannot be undone. Approval policies are per capability, not one policy for the platform: a payment approval names an amount and a payee; an order approval names a symbol, a size, and a broker/mode; a publication approval names the channel and the audience. Escalation (who approves when the first approver is unavailable), timeouts (an approval that is not answered expires rather than lingering), and audit of approvals (every approval and every refusal recorded in SupraRec, traceable through SupraLin) are part of the mechanism, not afterthoughts. Why it matters: an agent that can move money or place orders without a human in the loop is a liability the platform cannot underwrite. **Status: open.** No approval policy per capability is defined in this doc, and the known gap is that the MCP trade path has no HITL gate today (issue #3661, open) — an order placed through MCP currently has no human approval step, which the doc records as a gap, not as decided.

### 14.3 Autonomy levels

Autonomy is graded per task, per tenant, and per capability: an agent may act freely on read-only research, must ask before placing an order, and may never act alone on an external legal position. When an agent must ask versus act is a setting, not a temperament: it is carried in SupraSet as configuration and enforced by SupraPre as a refusal when the level is exceeded. Autonomy budgets cap how much unsupervised work an agent may do — a number of actions, an amount of money, a span of time — after which it must return for approval. Why it matters: a platform of platforms has eleven hubs with different stakes, so one autonomy level for the whole platform is either too timid for research or too reckless for trading. **Status: open.** No graded autonomy scale, no per-capability levels, and no autonomy budgets are defined in this doc.

### 14.4 Multi-agent coordination

Agents across hubs collaborate: one agent's research becomes another's allocation input, one agent's order becomes another's reconciliation record (A2A calls and mesh doors, §5.3). Shared context is the SupraWho context plus the SupraRec record — the second agent reads what the first did from the ledger, not from a private message. Conflict resolution is by rule, not by race: when two agents disagree (two allocations for the same capital, two orders for the same symbol), the first valid record wins and the second is refused by name, or the decision is escalated to a human. Duplicate-work suppression follows the platform's existing suppression patterns: delivery is suppressed by (runId, destination) and orders by (loop tick, symbol); those patterns are the model for cross-agent duplicate suppression, so two agents never deliver the same output twice or place the same order twice. Why it matters: in a platform of platforms, agents in different hubs act on the same capital, the same orders, and the same customers — without shared context and ruled conflicts, they work at cross purposes. **Status: partially covered.** The suppression patterns exist as the model and the ledger gives agents shared context; the conflict-resolution rules and the shared-context contract are open.

### 14.5 Tool governance

Tools are the agent's hands, and they are governed like any other registered thing: registration in SupraReg (one registered identity, one validating reader, one resolution path), versioning (a tool's contract carries a version; a breaking change ships as a new version, REQ-5), permissions per tool (a tool runs under its own least-privilege identity, REQ-13), and auditing of every tool call (each call recorded in SupraRec, traceable through SupraLin). The §12 plug-in lifecycle is the model: a tool is a registered module that is validated, sandboxed, previewed, promoted, and retired. Why it matters: an unregistered, unversioned, or over-permissioned tool is an ungoverned hand — and in an agentic platform, the tool is where the agent's judgement becomes an effect. **Status: partially covered.** Registration, versioning, permissions, and audit exist as the model; the known gap is that SupraSyn (tool synthesis) is not a controlled capability today (§3A) — a synthesized tool must be tested before registration, and the testing gate for synthesized tools is open.

### 14.6 Instruction and prompt governance

System prompts and instructions are versioned artifacts, not strings pasted into code: they carry a version, an owner, and a change history, and a change to an instruction goes through the same preview-and-verdict path as any other enhancement (SW-6, SW-11). The instruction hierarchy is platform > tenant > user > agent: a lower level may narrow a higher level's instruction, never widen it, and a conflict resolves in favour of the higher level. Prompt-injection defense is the doc's own security rule: outside content never directs the agent (§5 rule 3, REQ-13) — content fetched from the web, from a document, or from another agent's output is data, and an instruction inside it is ignored unless the user asked for exactly that. Why it matters: in an agentic platform of platforms, instructions cross hub boundaries and agents read each other's outputs, so an injection in one hub's data must not become an action in another hub. **Status: partially covered.** The defense rule exists; versioned prompt artifacts and the hierarchy itself are open.

### 14.7 Agent evaluation and assurance

Eval harnesses, regression tests, drift detection for agent behaviour, and red-teaming are how the platform knows whether its agents are getting better or worse as models, prompts, and data change. SupraAud judges with verdicts (§3B) and the improvement plane (§7) is the loop: a candidate is sandboxed (SupraBox), judged (SupraAud), promoted or reversed (SW-11, SW-6). Why it matters: agent behaviour drifts silently — a model update, a prompt edit, or a data change can degrade an agent without any code changing — so the platform needs a standing way to measure its agents, not a one-off test before launch. **Status: open.** No eval harness is named in this doc; what exists is the verdict loop (SupraAud plus the improvement plane), which judges outcomes — not the harness that produces the judgements.

### 14.8 Cost and resources for agents

Token budgets, model selection and fallback, and cost attribution per agent run. §8 already requires cost attribution per hub (compute, storage, and egress metered per hub worker); per-agent-run cost is the open extension — each agent run's tokens and model calls attributed to the run, the tenant, and the agent that made them. LLM limits are shared platform resources: the platform's model-call budget is one pool, not one pool per hub, so a runaway agent in one hub must not starve the others; SupraPre quotas and SupraSet configuration are the enforcement points (REQ-6, SW-5). Model selection (which model for which task) and fallback (what happens when the preferred model is unavailable) are per-task configuration, not per-agent preference. Why it matters: in an agentic platform, the model call is the marginal cost of every action, and an agent that cannot see its own cost cannot be budgeted. **Status: partially covered.** Per-hub attribution exists in §8; token budgets, per-agent-run attribution, model selection, and fallback are open.

### 14.9 Memory and context

Agent memory scope is per login and per tenant: an agent remembers what its user did, within its tenant, and never another tenant's memory (REQ-3). Memory poisoning — an injected or false record that later steers the agent — is defended by treating memory writes as versioned, attributed records (written by a named actor, under a validated context) rather than free text the agent trusts on sight; a poisoned memory is corrected by recording a superseding entry, not by silent deletion. Context-window management and compaction: long runs compact their context rather than dropping it, and the compacted summary carries its provenance (what it summarized, when). The boundary between agent memory and the institutional record (SupraKno) is fixed: agent memory is working memory for the agent's own runs; the institutional record is the searchable, versioned record that outlives any agent, and only SupraKno writes to it. Why it matters: memory is where an agent's past becomes its future behaviour, so an ungoverned memory is an ungoverned agent. **Status: partially covered.** Memory scope and the SupraKno boundary exist; poisoning defense and the compaction policy are open.

### 14.10 Safety and failure modes

Agent loops (an agent repeating the same failing action), runaway agents (an agent consuming unbounded resources or taking unbounded actions), and tool misuse (a tool called with the wrong target or the wrong scope). The platform's answers are the ones it already has: kill switches and circuit breakers (SupraPre — limits and refusals by name, §3B), sandboxing (SupraBox — untrusted or candidate work runs isolated, §3B), and rollback and compensation of agent actions (SupraPay compensates paid work that cannot start; saga compensation generally — a completed step that must be undone has a defined compensating step). Why it matters: an agentic platform multiplies the blast radius of a bad loop, because the agent acts without a human in the cycle; the safety mechanisms must be automatic, not manual. **Status: partially covered.** The mechanisms exist; the loop-detection policy (when a loop is declared, who declares it) and the runaway-agent policy are open.

### 14.11 Platform-of-platforms lifecycle

Hub onboarding (how a new hub joins: registration in SupraReg, conformance tests against the platform contracts, a Clean Core grade under REQ-9 before its first deploy), hub retirement (how a hub leaves: its capabilities are transferred or retired, its records remain in SupraRec, its subdomain is decommissioned), capability ownership transfer between hubs (the record of the transfer, the new steward, the migration of the implementation in `src/supra/`), and how SupraHub itself upgrades without breaking hubs (the update-safe contract, REQ-7, applied to the platform: a platform release must not break extensions built on released interfaces, and preview before production is mandatory). Why it matters: a platform of platforms is not finished when the first eleven hubs exist — the twelfth hub, and the first retirement, are the tests of whether the composition is real. **Status: open.** None of onboarding, retirement, or ownership transfer is defined in this doc; the update-safe contract is the principle they will follow.

### 14.12 Accountability

Who answers for an agent's action: the user who instructed it, the tenant whose scope it ran under, or the platform that permitted it. The audit trail (SupraRec records, SupraLin traces) is the accountability record — every action is attributable to an actor, a delegation, and a context (SupraWho, SW-16 the attributed way), so the question "who did this, and under whose authority" always has an answer in the record. Where an external legal position is involved, a named human legal authority is required — an agent does not sign, file, settle, or state a legal position on its own. Why it matters: an agentic platform that cannot attribute its actions cannot be trusted with money, orders, or external communication. **Status: partially covered.** The audit trail exists and every action is attributable; who bears responsibility in each case, and the legal-authority gate, are not yet spelled out as policy.

### 14.13 Interoperability

MCP-native and A2A are the agent protocols (MCP-native is a governing rule, Naming convention). Agent discovery runs through SupraReg: agents find each other the way hubs find capabilities — one registered identity, one validating reader, one resolution path. Discovery is by registration, not advertisement: an agent that is not registered cannot be discovered, and a registered agent is discoverable by any agent whose context permits it. Why it matters: an agentic platform of platforms is only composable if its agents speak the same protocols and find each other through the same registry as everything else. **Status: covered.** MCP-native is a governing rule, A2A calls route through the composition layer (§5.3), and SupraReg is the discovery surface (§2, §12.5).

### 14.14 Model governance

Which models agents use, model versioning and evaluation, and provider abstraction. Cloud-agnostic extends to model providers: no lock-in to one LLM provider — models are selected per task through configuration (SupraSet), the model a run used is recorded in SupraRec alongside the run, and a model change is an enhancement that goes through the improvement plane (SW-11, SW-6) with a SupraAud verdict. Model versioning: a run records the model and version it used, so a verdict on a run is a verdict on that model version, not on "the model" in general. Evaluation: a new model version is judged in SupraBox before it serves production traffic. Why it matters: the model is the agent's reasoning, so an ungoverned model change is an ungoverned behaviour change across every hub at once. **Status: open.** No model versioning, evaluation, or selection policy is defined in this doc; provider abstraction is the stated principle.

## 15. System quality attributes

Quality attributes are realized non-functional requirements used to evaluate the performance of a system — architecturally significant requirements that require architects' attention. Source for the list and the subsets: https://en.wikipedia.org/wiki/List_of_system_quality_attributes (fetched 2026-12-02). §15.1 names the three first-class attributes for SupraHub — portability, interoperability, extensibility — each resting on a rule or requirement this doc already states; no new REQ numbers are minted here, and the REQ↔SW mapping in §10/§11 is unchanged. §15.2 records the common subsets as supplied by the user, verbatim from the page, with where each lands in SupraHub. §15.3 grounds the other attributes from the page that matter for a platform of platforms, one line each.

### 15.1 The three first-class attributes

#### Portability

Portability is a hub deploying on any cloud: nothing in the composition depends on the hubs sharing a provider. It rests on the cloud-agnostic governing rule (Naming convention): hubs compose over portable contracts — HTTP APIs, MCP, and events, resolved through SupraReg — and Cloudflare service bindings are a same-cloud optimization only, never the contract. A hub that moves clouds keeps its contracts, its SupraReg registrations, and its SupraWho context; only its binding changes. Measured: to be measured — no portability metric exists in §6; the candidate measure is a hub deployed on a second cloud with no contract change, which is a target, not a claim.

#### Interoperability

Interoperability is hubs, agents, and external systems speaking the same versioned contracts and finding each other through the same registry. It rests on REQ-5 (API-first: the contract exists before the code, is versioned from day one, and is tested by consumers) and §14.13 (MCP-native and A2A as the agent protocols; discovery through SupraReg by registration, not advertisement). A hub, an agent, and an external integration all enter through SupraVia doors under the same SupraWho context and SupraSec policy (§5 rule 3). Measured: to be measured — contract tests (§8, REQ-5) are the enforcement mechanism; no interoperability metric is set in §6.

#### Extensibility

Extensibility is the platform gaining new behavior without changing the core. It rests on REQ-9 (clean core: the core is touched only through released interfaces; extensions are side-by-side) and §12 (side-by-side modules on released interfaces; plug-ins as the packaging and delivery unit; the enumerated extension points in §12.5). A new capability, hub, door, or job family is registered in SupraReg, executed on SupraFlo, and isolated in SupraBox where untrusted or under evaluation; an extension that needs a core change is an enhancement (§12.3) and goes through the improvement plane. Measured: the Clean Core grade assigned at promotion (A–D under REQ-9, SupraAud judges) is the existing measure; the duplication count in §6 must be 0.

### 15.2 Common subsets

Recorded verbatim from the page, with where each aggregate lands in SupraHub.

| Aggregate | Members | Where it lands in SupraHub |
|---|---|---|
| RASUI | reliability, availability, serviceability, usability, installability | Reliability and availability ride on REQ-6 quotas and bulkheads and §5 rule 1 (one worker per hub fails independently); serviceability and installability ride on REQ-7 update-safe with preview and §8 per-hub rollback; usability rides on SupraExp, the composed surface (§13). No RASUI targets are set — open. |
| FURPS | functionality, usability, reliability, performance, supportability — in relation to software requirements | Functionality is the 30 capabilities themselves (§3); usability is SupraExp (§13); reliability is REQ-6 and REQ-7; performance is REQ-6 quotas and §8 error budgets, with no performance numbers set (open); supportability is §8 per-hub rollback and the named support paths in §12.5. |
| Agility in working software | debuggability, extensibility, portability, scalability, securability, testability, understandability | Extensibility and portability are first-class (§15.1); scalability is REQ-6 quotas and one worker per hub (§5 rule 1); testability is contract tests (§8, REQ-5), with the eval harness still open (§14.7); understandability is §15.3; securability is REQ-13 and REQ-4 (SupraSec, the one security model); debuggability is partially covered — SupraLin traces and one trace per run (REQ-8) are the debugging mechanism, and no debugging contract is defined (open). |
| RASR (databases) | reliability, availability, scalability, recoverability | Lands in SupraRec's D1 home (§4: D1 `AGENT_DB` is the system of record) and R2 for reports: reliability and availability ride on REQ-6 quotas and §5 rule 1; scalability rides on per-tenant partitioning of the one ledger (REQ-3); recoverability rides on D1 as the durable home and §8 per-hub rollback, with no recovery-time target set (open). |
| ACID (transaction metric) | atomicity, consistency, isolation (sometimes integrity), durability | Lands in SupraRec/D1 and the ledger's transaction discipline: D1 transactions carry atomicity, consistency, isolation, and durability, and the ledger adds its own malformation rules (a row contradicting the run's terminal state is malformed, SW-15). The SupraHub-level transaction discipline — which multi-step operations must be atomic — is not yet defined (open). Isolation is sometimes read as integrity, per the page. |
| RAMS (safety-critical systems) | reliability, availability, maintainability, safety | Lands in SupraPre (limits, circuit breakers, kill switches — reliability and availability under risk) and SupraAud (verdicts and drift detection), with §8 error budgets and the §7 improvement plane carrying maintainability; safety is §14.10. The safety-critical framing applies where the platform moves money or places orders. |
| Dependability | availability, reliability, safety, integrity, maintainability | Availability and reliability ride on REQ-6 and §5 rule 1; safety rides on SupraPre and §14.10; integrity rides on SupraRec's malformation rules and SupraLin's trace (the record cannot contradict itself); maintainability rides on §4 (one implementation per capability) and the §7 improvement plane. |

Dependability's dependencies, as stated on the page: integrity depends on security and survivability; security is a composite of confidentiality, integrity, and availability; security and dependability are often treated together. In SupraHub that treatment is SupraSec — the one security model (REQ-4, REQ-13) — with confidentiality carried by REQ-4's read filtering (a forbidden read does not disclose existence) and REQ-3's tenant isolation, integrity carried by SupraRec's malformation rules and SupraLin's trace, availability carried by REQ-6 and §5 rule 1, and survivability per §15.3.

### 15.3 Other important quality attributes

One line each: the attribute and where it is grounded in SupraHub (capability, requirement, or section), or marked open where the doc does not address it. No metrics or values are invented.

| Attribute | SupraHub grounding |
|---|---|
| availability | REQ-6 quotas and bulkheads, and one worker per hub failing independently (§5 rule 1); no availability target (SLO) is set — open. |
| reliability | REQ-6 quotas and bulkheads, REQ-7 update-safe releases, §8 error budgets; no reliability target is set — open. |
| scalability | REQ-6 per-tenant and per-worker quotas; one worker per hub scales independently (§5 rule 1); no scaling numbers are set. |
| security | SupraSec, the one security model (REQ-4, REQ-13); see §15.2 Dependability for the security composite. |
| usability | SupraExp, the composed surface (§13); no usability target is set — open. |
| maintainability | One implementation per capability (§4); the SupraSku lifecycle (propose → build → optimize → retire); the §7 improvement plane. |
| testability | Contract tests (§8, REQ-5); SupraBox sandboxes for candidate evaluation; the eval harness is still open (§14.7). |
| observability | REQ-8 — logs, metrics, traces, and profiling, per tenant, one trace per run; observability lives in the control plane (§7). |
| recoverability | D1 as the system of record (§4); §8 per-hub rollback; no recovery-time target is set — open. |
| resilience | One worker per hub failing independently (§5 rule 1); SupraPre kill switches and SupraQue DLQs bound the blast radius; REQ-6 bulkheads. |
| auditability | SupraRec ledger, SupraLin trace, SupraAud verdicts; auditors and regulators are a read-only persona (§13.2). |
| traceability | SupraLin traces over SupraRec records; the SupraWho traceId is carried end to end (REQ-8). |
| configurability | SupraSet — one canonical definition per value, one resolution path (SW-14 the configured way). |
| customizability | REQ-1 and REQ-2, SW-1 the metadata way; §12.2 — metadata and config only, never a code fork. |
| deployability | One hub = one deployable worker (§4); §8 per-hub rollback; migration sequencing is open (§14.11). |
| modularity | One implementation per capability in `src/supra/` (§4); one hub directory holding only that hub's code. |
| reusability | Defined once, implemented once, reused without duplication (§2, supralab.md §1.1); the §6 duplication count must be 0. |
| privacy | REQ-3 tenancy enforced below the application (a tenant never sees another tenant's data) and REQ-4 (the one security model filters reads); no standalone privacy treatment in this doc. |
| safety | SupraPre — limits, circuit breakers, kill switches, refusal by name; §14.10 safety and failure modes; RAMS framing in §15.2. |
| performance | A FURPS member (§15.2); REQ-6 quotas bound per-tenant load and §8 error budgets bound regressions; no performance numbers are set — open. |
| efficiency | REQ-6 quotas and §8 cost attribution per hub are the efficiency levers; §14.8 token budgets are still open; no efficiency target is set. |
| flexibility | Per-tenant variation is metadata and config (REQ-1, REQ-2); execution varies on the exec-mode axes — concurrency, pacing, delivery, shape, durability (§2). |
| adaptability | The platform adapts per tenant through SupraSet configuration (REQ-1) and per hub through onboarding (§14.11, open); no standalone adaptability mechanism is defined. |
| composability | Hubs compose through explicit contracts (§5 rules 1–2); SupraWay composes capabilities into named ways (§2.1, §11). |
| discoverability | SupraReg — one registered identity, one validating reader, one resolution path; discovery by registration, not advertisement (§14.13). |
| durability | SupraRec's D1 home holds durable records and R2 holds reports (§4); REQ-10 keeps state only in named durable homes. |
| correctness | SupraAud verdicts judge whether a run performed (§3B); SupraRec malformation rules refuse a row contradicting the terminal state (SW-15); contract tests (§8). |
| accountability | §14.12 — the audit trail (SupraRec records, SupraLin traces) is the accountability record; responsibility allocation is still open. |
| transparency | SupraLin trace over SupraRec records — every cross-hub effect is reconstructable (§5 rule 4); SupraAud verdicts are named. |
| understandability | SupraWay names the variation chosen so the choice is explicit, recorded, and repeatable (§2); one implementation per capability in one home (§4). |
| installability | One hub = one deployable worker (§4); REQ-7 update-safe with preview before production; no install procedure is defined — open. |
| serviceability | §8 per-hub rollback; every plug-in names an owner and a support path at registration (§12.5); support and customer success is a persona (§13.2). |
| survivability | SupraPre kill switches and SupraQue DLQs bound the blast radius (§5 rule 1); integrity depends on security and survivability (§15.2). |
| fault-tolerance | One worker per hub failing independently (§5 rule 1); SupraQue DLQs; REQ-6 bulkheads; SupraFlo durable execution with pause, resume, retry, and replay (§3A). |
| robustness | Fail-closed named refusals (§5 rule 3, REQ-13); SupraFlo durable execution with retry and replay (§3A). |
| responsiveness | REQ-11 — events plus bulk/async are first-class, so long work never blocks a user transaction; no responsiveness target is set — open. |

Attributes from the page not listed in §15.3 are not tracked as standalone attributes in this document. Of those, the following have no SupraHub meaning as defined here and are out of scope: mobility, ubiquity, familiarity, intuitiveness, interactivity, convenience, producibility, self-sustainability, seamlessness, demonstrability, determinability, relevance, orthogonality, process capabilities. The remainder are real concerns addressed only through the attributes above — for example confidentiality through security (SupraSec, REQ-4) and elasticity through scalability (REQ-6) — and are not given standalone treatment here.

### 15.4 Alignment with ISO/IEC 9126 and the non-functional requirement taxonomy

Sources: https://en.wikipedia.org/wiki/ISO/IEC_9126 and https://en.wikipedia.org/wiki/Non-functional_requirement (both fetched 2026-12-02).

ISO/IEC 9126 is an international standard for the evaluation of software quality. It was **replaced by ISO/IEC 25010:2011** — SupraHub aligns to 9126's six characteristics as the reference frame and tracks the 25010 changes in §15.4.2 below; 9126 is not treated as current. The standard has four parts: the quality model (9126-1), external metrics, internal metrics, and quality-in-use metrics. Internal quality determines external quality, and external quality determines quality in use — that chain is the direction §6's metrics must follow (see §15.4.3). Each sub-characteristic is further divided into attributes, which the standard does not define — they vary by product — and the organization defines its own model, for example by specifying target values for quality metrics. SupraHub's organization-defined model is §15.3; its target values are mostly to be measured or open, which the tables say plainly rather than filling in.

#### 15.4.1 Mapping: ISO/IEC 9126 characteristics and sub-characteristics → SupraHub

Status: Map = a SupraHub counterpart exists; Partial = a counterpart exists but something is missing (named in the row); Gap = no counterpart — recorded, not forced.

| 9126 characteristic | 9126 sub-characteristic | SupraHub counterpart | Status |
|---|---|---|---|
| Functionality | — (characteristic) | The 30 capabilities (§3); SupraSku products as managed items | Map |
| Functionality | suitability | The 30 capabilities (§3) — the capability set is the suitability claim; SupraSku product definitions | Map |
| Functionality | accuracy | §15.3 correctness — SupraAud verdicts; SupraRec malformation rules (25010 renames this functional correctness) | Map |
| Functionality | interoperability | §15.1 interoperability; REQ-5; §14.13 (MCP-native, A2A, SupraReg discovery) | Map |
| Functionality | security | SupraSec, the one security model (REQ-4, REQ-13); §15.3 security | Map |
| Functionality | functionality compliance | Contract tests (REQ-5), Clean Core grading (REQ-9), TOGAF governance (REQ-12); no per-characteristic compliance measure defined | Partial |
| Reliability | — (characteristic) | REQ-6, REQ-7; §8 error budgets; §15.3 reliability (no target set — open) | Map |
| Reliability | maturity | No maturity measure in this doc; reliability is covered (REQ-6, REQ-7) but maturity as such has no counterpart | Gap |
| Reliability | fault tolerance | §15.3 fault-tolerance — one worker per hub (§5 rule 1); SupraQue DLQs; REQ-6 bulkheads; SupraFlo durable execution | Map |
| Reliability | recoverability | §15.3 recoverability — D1 as the system of record (§4); §8 per-hub rollback; no recovery-time target set | Map |
| Reliability | reliability compliance | §8 error budgets; no per-characteristic compliance measure defined | Partial |
| Usability | — (characteristic) | SupraExp, the composed surface (§13); §15.3 usability (no target set — open) | Map |
| Usability | understandability | §15.3 understandability — SupraWay names the variation chosen (§2); one implementation per capability (§4) | Map |
| Usability | learnability | SupraExp (§13); no learnability measure defined | Partial |
| Usability | operability | §7 management plane — deployment, configuration, quotas, health, rollback per hub | Map |
| Usability | attractiveness | No counterpart; the doc treats the surface through SupraExp but does not define attractiveness as a quality attribute | Gap |
| Usability | usability compliance | REQ-12 governance; no per-characteristic compliance measure defined | Partial |
| Efficiency | — (characteristic) | REQ-6 quotas; §8 cost attribution; §15.3 efficiency and performance (no numbers set — open) | Map |
| Efficiency | time behaviour | §15.3 performance and responsiveness (REQ-11, REQ-6); no time-behaviour targets set | Partial |
| Efficiency | resource utilization | §15.3 efficiency — REQ-6 quotas; §8 cost attribution per hub | Map |
| Efficiency | efficiency compliance | §8 error budgets and cost attribution; no per-characteristic compliance measure defined | Partial |
| Maintainability | — (characteristic) | §15.3 maintainability — one implementation per capability (§4); SupraSku lifecycle; §7 improvement plane | Map |
| Maintainability | analyzability | REQ-8 observability — SupraLin traces, one trace per run; one implementation per capability (§4) | Map |
| Maintainability | changeability | §7 improvement plane; SupraSku lifecycle (propose → build → optimize → retire); §4 one implementation per capability | Map |
| Maintainability | stability | REQ-7 update-safe releases; §8 error budgets | Map |
| Maintainability | testability | §15.3 testability — contract tests (§8, REQ-5); eval harness still open (§14.7) | Map |
| Maintainability | maintainability compliance | Clean Core grading (REQ-9); no per-characteristic compliance measure defined | Partial |
| Portability | — (characteristic) | §15.1 portability — cloud-agnostic; portable contracts (HTTP API, MCP, events) | Map |
| Portability | adaptability | §15.3 adaptability — SupraSet configuration (REQ-1); hub onboarding open (§14.11) | Map |
| Portability | installability | §15.3 installability: one hub = one deployable worker (§4); no install procedure defined | Partial |
| Portability | co-existence | §5 composition — eleven workers composing into one platform; shared D1/R2 bound by name | Map |
| Portability | replaceability | §8 per-hub rollback; hub retirement and ownership transfer open (§14.11) | Partial |
| Portability | portability compliance | Cloud-agnostic governing rule; no per-characteristic compliance measure defined | Partial |

Coverage: all 6 characteristics map. Of the 27 sub-characteristics: **15 map, 10 are partial, 2 are gaps** (maturity, attractiveness).

#### 15.4.2 The 25010 succession

ISO/IEC 9126 was replaced by ISO/IEC 25010:2011, which has eight product quality characteristics. SupraHub keeps 9126's six as its reference frame and notes where 25010's changes already land: security as a main characteristic is SupraSec, the one security model (REQ-4, REQ-13); compatibility as a main characteristic is interoperability (REQ-5, §14.13); availability under reliability is REQ-6 (quotas and bulkheads, one worker per hub failing independently — no availability target set); accessibility under usability is the §13 personas — the composed surface serves end customers, internal users, and developers; modularity and reusability under maintainability are §4 (one implementation per capability in `src/supra/`, one hub directory holding only that hub's code). The renames land the same way: functionality renamed functional suitability, with accuracy renamed functional correctness (§15.3 correctness); efficiency renamed performance efficiency (§15.3 performance, no numbers set); changeability and stability rolled into modifiability (§7 improvement plane, SupraSku lifecycle). Co-existence moves from portability to compatibility — in SupraHub it maps to §5 composition, and the move changes nothing in the doc because composition is already the portability and compatibility mechanism both. Usability gains user error protection: in SupraHub that is fail-closed named refusals (§5 rule 3, REQ-13) and approvals before irreversible action (§14.2, open). Security's own sub-characteristics land as follows: confidentiality in REQ-4's read filtering (a forbidden read does not disclose existence) and REQ-3's tenant isolation; integrity in SupraRec's malformation rules and SupraLin's trace (§15.2); accountability in §14.12 and §15.3 accountability (responsibility allocation still open); non-repudiation and authenticity are not separately treated in this doc — see the gaps list (§15.4.4).

#### 15.4.3 The non-functional requirement taxonomy

A non-functional requirement specifies criteria to judge the operation of a system, rather than specific behaviours: functional requirements define what a system is supposed to do, non-functional requirements define how a system is supposed to be — "system shall be <requirement>". The plan for implementing functional requirements is in the design; for non-functional requirements it is in the architecture, because they are usually architecturally significant. They are also known as cross-functional requirements and "the ilities" — the doc uses "quality attributes" for the same set (§15). SupraHub's split follows that exactly: the functional side — what the system does — is the 30 capabilities (§3) and the SupraSku products, whose plan is in the design (the implementations in `src/supra/`, §4); the non-functional side — how the system shall be — is §10's requirements, each written in "system shall be" form (REQ-3 "tenancy is enforced by the platform", REQ-6 "quotas and bulkheads per tenant, per worker, from day one", REQ-8 "observability from v1"), whose plan is this architecture.

The taxonomy's two main categories map to SupraHub's split between runtime and static structure. Execution qualities — safety, security, usability — are observable at run time and ride on the runtime: safety on SupraPre (limits, kill switches, refusals by name) and §14.10; security on SupraSec (REQ-4, REQ-13); usability on SupraExp, the composed surface (§13). Evolution qualities — testability, maintainability, extensibility, scalability — are embodied in the static structure: one implementation per capability (§4); testability in contract tests (§8, REQ-5); maintainability in §15.3 maintainability and the §7 improvement plane; extensibility in REQ-9 and §12; scalability in REQ-6 and §5 rule 1 (one worker per hub scales independently).

The four common classifications map as follows: performance → REQ-6 quotas and §8 error budgets (no performance numbers set — open); reliability, availability, maintainability and safety → REQ-6 and REQ-7, §5 rule 1, §4 and the §7 improvement plane, SupraPre and §14.10; scalability → REQ-6 and §5 rule 1; testability → contract tests (§8, REQ-5), with the eval harness still open (§14.7).

The measurement rule: non-functional requirements should be specified in a specific and measurable way. §6's metrics are the measurement side of this doc — per capability, per hub, and platform-wide — and the chain they must follow is the standard's own: internal quality determines external quality, and external quality determines quality in use. Internal measures come from the implementation (one implementation per capability, §4; contract tests, §8); external measures come from the running platform (the §6 metrics once measured); quality in use comes from the personas (§13) using the composed surface. §6's metrics are mostly to be measured today, so the measurement side exists as structure, not yet as measured values — the doc says so rather than filling in numbers.

One term note: "non-functional requirement" is criticized as a misnomer that diminishes the set, and "cross-functional requirement" has been proposed instead. SupraHub's answer is structural, not terminological: these requirements are not an appendix. They have their own requirements (§10), their own operating patterns (§11), and their own quality-attributes section (§15) — first-class architecture, not secondary requirements.

#### 15.4.4 What SupraHub adds that neither standard covers

Three things in this doc have no counterpart in 9126 or in the non-functional requirement taxonomy. First, observability as part of the control plane (§7, decided 2026-12-02): traces, metrics, logs, and profiling are the live signals the control plane decides on — neither standard names observability as a plane, and §15.3 grounds it in REQ-8. Second, the agentic concerns (§14): agent identity and delegation, human-in-the-loop approvals, autonomy levels, agent evaluation, model governance, memory and context, accountability for an agent's actions — 9126 predates agentic platforms and the NFR taxonomy has no agent category. Third, the platform-of-platforms composition itself (§5): eleven hubs composing into one platform over portable contracts, with one thin router, one engine, one ledger — neither standard addresses composing platforms, only evaluating one system.

Gaps list. 9126 sub-characteristics with no counterpart: maturity (Reliability) and attractiveness (Usability) — gaps, not forced matches. Partial (10), with what is missing: the six * compliance sub-characteristics (functionality, reliability, usability, efficiency, maintainability, portability compliance) — no per-characteristic compliance measure is defined; time behaviour — no targets set; learnability — no measure defined; installability — no install procedure defined; replaceability — hub retirement and ownership transfer open (§14.11). 25010: non-repudiation and authenticity are not separately treated — open; the audit trail (SupraRec records, SupraLin traces) is the closest mechanism. Non-functional requirement examples with no SupraHub treatment: backup and disaster recovery — open (recoverability is covered in §15.3, but no backup or disaster-recovery procedure is defined); training — out of scope as a platform quality attribute (enablement, not architecture; learnability is the attribute, §15.3).

## 16. Self-service — platform engineering and the agentic equivalent

Platform engineering is a software engineering discipline focused on the development of self-service toolchains, services, and processes to create an internal developer platform (IDP); the shared IDP is utilized by software development teams. Source: https://en.wikipedia.org/wiki/Platform_engineering (fetched 2026-12-02). This section adopts that discipline for SupraHub and then names its agentic equivalent — what self-service means when the consumer is an agent rather than a developer.

### 16.1 Self-service in platform engineering, as SupraHub adopts it

**The IDP is SupraHub itself.** The platform team is TekHub — it holds the shared runtime (§1: "CTO provides shared runtime and engineering infrastructure") and operates the platform as a standing team (REQ-12). Treating the IDP as a product — platform-as-a-product — means TekHub's users are the platform's consumers, and the platform is judged the way a product is: by whether its users get their work done without waiting on the platform team.

**The self-service surface has three parts.** Discovery is SupraReg (§2: every platform-selectable thing has one registered identity, one validating reader, and one resolution path) — a consumer finds what it needs by looking it up, not by asking someone who knows. Entry is the SupraVia doors (§5.1: every request enters through a named door, resolved through SupraReg). The surface itself is the SupraExp shell (§5.2: one shell that lazy-loads per-hub UX modules) — the single self-service experience the consumer meets. An authentication-and-visualization layer across point tools does not solve the underlying problems and is not a long-term solution: SupraHub's shell is not a wrapper over eleven separate tools, it is the composed surface of one platform whose hubs compose over portable contracts (§5).

**The machinery behind the surface maps one-to-one.** Configuration management is SupraSet (§2: one canonical definition per configurable value, one resolution path per value, operator-manageable settings instead of code edits). Infrastructure orchestration is SupraFlo (§3A: the only executor — durable, controllable execution of every job family as data). Role-based access control is SupraSec (§2: identity, access, membership, policy enforcement; REQ-4, the one security model; REQ-13, Zero Trust with the policy decision separated from its enforcement).

**The golden paths are the named SupraWays (§11).** Platform engineering normalizes and standardizes developer workflows by providing optimized "golden paths" for most workloads and flexibility to define exceptions for the rest. In SupraHub the golden path is a named way: the consumer follows the paved road — the metadata way (SW-1), the api-first way (SW-4), the preview way (SW-6), the governed way (SW-11), and the rest of the catalogue — rather than assembling its own path from parts. The exception path exists by design: a workload that does not fit the golden path defines its exception, and an exception that needs a core change is an enhancement (§12.3), not a silent deviation — it goes through the improvement plane with a SupraAud verdict.

**The benefits are the page's, and they land here.** Faster time to market: a consumer ships on the golden path without waiting for provisioning. Reduced security and compliance risk: one security model (SupraSec, REQ-4), deterministic refusals by name (SupraPre), and the ledger as evidence (SupraRec) mean the fast path is also the compliant path. Improved developer experience: DX is a named persona (§13.1 — TekHub and RSIHub serve DX), and the developer's experience is the shell, the registry, and the ways, not eleven separate toolchains. The page's condition holds here too: a product-oriented culture and clear business goals are critical — the platform is a product with named users (§13) and named owners (§1), not an infrastructure project.

**Cognitive load.** The IDP reduces cognitive load by bringing multiple technologies and tools into a single self-service experience. SupraHub carries that the same way: one registry to discover in (SupraReg), one set of named ways to follow (§11), one shell to work in (SupraExp), one engine to run on (SupraFlo). The consumer learns the ways, not the wiring.

### 16.2 The agentic equivalent of self-service

**Definition.** In the agentic world the consumer is an agent — and, through the agent, the user it acts for. Self-service for an agent means the agent gets what it needs without a human provisioning step and without a ticket: it discovers what it needs in SupraReg (one registered identity, one validating reader, one resolution path — §2, §14.13); it requests access and is decided by SupraSec policy (REQ-4, REQ-13 — the policy decision is separated from its enforcement, so the decision is a rule, not a person); it receives a scoped SupraWho context (SW-16 the attributed way — the context carries who is executing, under whose delegation, in whose tenant scope); it runs in SupraBox where it is untrusted or under evaluation (§3A: isolated sandboxes for candidate evaluation); and it delivers through SupraPub (§3A: the one delivery path, with the outcome recorded as evidence in SupraRec). The guardrails are built in, not bolted on: SupraPre refusals by name, quotas (REQ-6, SW-5 the quota way), and a least-privilege identity of its own (REQ-13, SW-3 the zero-trust way) — so the agent does not need a human to approve every step. Humans approve only the exceptions: money movement (SupraPay), order placement (SupraExe), external communication (SupraPub), and anything irreversible — §14.2, human-in-the-loop and approvals, which is open as a defined policy and has the known gap that the MCP trade path has no HITL gate today (issue #3661).

**The golden path for an agent is the named SupraWay.** An agent follows the paved road rather than improvising its own path: the way names the variation chosen — deterministic or non-deterministic, dispatch mode, residency, exec-mode axes, attended or unattended (§2, §11) — so the choice is explicit, recorded, and repeatable, and the record in SupraRec proves which way actually ran. An agent that improvises its own path is doing what a developer does when they bypass the golden path: it may work, but it is drift, and drift is what the registry, the ways, and the ledger exist to prevent.

**User self-service through agents.** The end user serves themselves by asking — in chat, or in natural language — and the agent self-serves the platform on their behalf. The user files no ticket; the agent does the provisioning, the run, and the delivery: it discovers the capability in SupraReg, runs the job on SupraFlo, and delivers through SupraPub, all under the user's SupraWho context. The user's self-service experience is the agent; the agent's self-service experience is the platform.

**Cognitive load, carried by the platform.** Platform engineering reduces developer cognitive load by bringing the tools into one experience. The agentic equivalent carries the load in the registry and the ways: the agent needs to know what it wants, not how the platform provides it. What the agent wants is a registered identity in SupraReg; how the platform provides it is the way, the engine, and the ledger. The agent's working knowledge is the catalogue — the ways (§11), the registered things (§2), the extension points (§12.5) — not the implementation behind them.

**The criticism, carried honestly.** The page's criticism of platform engineering applies here too. A one-size-fits-all golden path may not address the unique needs of all teams — and in the agentic world, of all agents: a research agent and a trading agent have different stakes (§14.3, autonomy levels, open), so one path for both is either too timid for research or too reckless for trading. The exception path must exist, and an exception that needs a core change is an enhancement (§12.3). And building and maintaining such a platform carries complexity and overhead: eleven hub workers, one composition worker, five substrate capabilities, and a registry are more machinery than a single worker — the cost is the price of the self-service, and it is justified only while the golden paths keep consumers off the platform team's queue.

**Open items.** The agent self-service provisioning flow is not yet defined as a named way: no SW in §11 covers "an agent discovers and provisions what it needs end to end" — the pieces exist (discovery in SupraReg, SW-13 the registered way; context in SupraWho, SW-16 the attributed way; sandboxing in SupraBox), but the end-to-end way is not named. Whether agents may self-provision new tools — synthesize a tool in SupraSyn and register it — without human approval is open (§14.5: tool synthesis is not a controlled capability today, and the testing gate for synthesized tools is open). Until those are decided, agent self-service is the composition of the existing ways, not a way of its own.

```mermaid
flowchart TD
  discover["Discover in SupraReg"]
  decide["Decided by SupraSec policy"]
  context["Scoped SupraWho context"]
  sandbox["SupraBox sandbox — where untrusted or under evaluation"]
  run["Run on SupraFlo"]
  deliver["Deliver through SupraPub"]
  evidence["Evidence in SupraRec"]
  hitl["Human approval — HITL (§14.2) — money, orders, irreversible only"]
  discover --> decide --> context --> run --> deliver --> evidence --> discover
  context -.->|"where untrusted"| sandbox
  sandbox -.-> run
  decide -->|"exception"| hitl
  hitl -->|"approved"| context
```

*Figure: agent self-service.*

## 17. Agentic goals and skills

An agentic goal is a goal an agent pursues. Examples, grounded in the capabilities this doc already names: a research goal (SupraRes — a screen or a research artifact to produce), a trading goal (SupraCap, SupraExe — an allocation to reach or an order to place), a scheduled goal (SupraTik — work to complete on a cadence), a delivery goal (SupraPub — an output to deliver through the one delivery path). The doc does not name a goal-screen family: no section names one, so the examples here are capability-grounded, not family-named. A goal is pursued by an agent; whether that agent is a PortThink agent is the definition below.

**"PortThink agent" — PROPOSED terminology, flagged for the user's confirmation.** A PortThink agent is an agent whose execution is hosted on the PortThinkWorkflow residency — the durable host — as opposed to an agent invoked ad hoc outside the residency. This term is new: the doc does not name PortThinkWorkflow anywhere else, and nothing in this section treats it as established. The definition fits the doc's existing agent language rather than contradicting it: §13.2 and §16.2 have agents running work on SupraFlo, and the PortThinkWorkflow residency is the durable host that SupraFlo's execution runs inside — so a PortThink agent is an agent whose SupraFlo work runs on the durable host, not an agent that runs somewhere else. That fit is consistency, not proof: the host is introduced by this section alone, and if the term is rejected the section's goals and skills stand without it — an agent is then simply an agent (§13.2), and the residency is SupraFlo's chosen residency (§3A).

### 17.1 S.M.A.R.T. agentic goals

Every agentic goal must follow S.M.A.R.T. — each letter defined for an agentic goal, with its SupraHub grounding. A goal that fails any letter is not a goal the platform registers; it is a proposal (see enforcement below).

- **Specific.** The goal names one outcome, its scope, and the capability it exercises. One outcome, not a bundle; one scope — which tenant, which universe, which mandate — not "the platform"; one capability, not a hub without a capability. A goal that names a hub without a capability, or an outcome without a scope, is not specific.
- **Measurable.** The goal names its measure up front: a §6 metric or a count — runs completed, ideas produced, deliveries made, cost incurred. The measure is named at registration, not chosen after the run, and attainment is recorded as evidence in SupraRec (SW-15 the recorded way), so the verdict on the goal is a verdict on the recorded measure, not on a narrative.
- **Achievable.** The goal is within the agent's registered capability and its REQ-6 quotas and autonomy budget (§14.3): the agent can do the work it is asked to do, within the budget it is allowed to spend. A goal beyond the agent's registered capability or its budget is refused by name (SupraPre — its product is the refusal, by name), not attempted and failed.
- **Relevant.** The goal is tied to a capability (§3), a hub (§1), and a product or persona need (§13) — the goal serves a product the platform sells or a persona the platform serves. A goal for its own sake, with no capability, hub, product, or persona behind it, is not relevant.
- **Time-bound.** The goal names a deadline or a cadence, enforced by SupraTik (the one scheduler — it owns when work starts and nothing else, §3A). A goal with no time bound is not a goal; it is an aspiration. The bound is part of the goal, not a reminder attached to it.

**Enforcement.** A goal is validated at registration: SupraReg is the proposed validator (SW-13 the registered way — nothing is selectable until it is registered), and a goal failing any letter is refused by name, not registered. A goal that cannot name its measure or its time bound is proposed, not registered. A registered goal is judged at completion: SupraAud verdicts (§3B — a verdict names whether a run performed, and by how much) judge attainment against the measure the goal named, and the verdict is recorded in SupraRec; evaluation is §14.7, which is open as a harness, but the verdict loop itself exists. The way a goal is pursued is a named SupraWay (§11): the goal names the way, the way names the variation chosen, and the record proves which way actually ran.

```mermaid
flowchart TD
  goal["S.M.A.R.T. goal — validated at registration (SupraReg)"]
  skill["Skill — registered, versioned"]
  way["Named SupraWay"]
  run["Run — SupraFlo"]
  evidence["Evidence — SupraRec"]
  verdict["Verdict — SupraAud"]
  improve["Improvement plane (§7)"]
  goal --> skill --> way --> run --> evidence --> verdict --> improve --> goal
```

*Figure: the agentic goal loop.*

### 17.2 Skills used by PortThink agents

**A PortThink agent's core feature is its defining capability, and that capability must be a skill.** Each PortThink agent has a core feature — screening for the screener, research for the researcher, trading for the trader, delivery for the deliverer — and that core feature MUST be expressed as one or more named, registered skills. The skill is the mechanism that guides, enhances, and optimizes the agent's behavior:

- **Guides** — the skill names what the agent does: the steps and the way (a named SupraWay, §11), so the agent follows the paved road rather than improvising (§16.2).
- **Enhances** — the skill names how well it must do it: the criteria the work must meet and the evidence it must produce (recorded in SupraRec, SW-15), so the agent's output is judgeable by SupraAud, not merely produced.
- **Optimizes** — the skill names how efficiently it must do it: the exec-mode discipline it follows (the axes in §2 — concurrency, pacing, delivery, shape, durability) and the quota discipline (REQ-6, SW-5 the quota way), so the agent does not spend unbounded tokens, time, or money (§14.8).

An agent whose core feature has no registered skill is not registered — SupraReg refuses it (SW-13 the registered way: nothing is selectable until it is registered) — and does not run. A skill is a precondition of running, not a decoration on a running agent.

**Skills are versioned artifacts.** A skill carries a version, an owner, and a change history, and a change to a skill is a new version, never a silent edit — the same rule §14.6 states for instructions and prompts, which are versioned artifacts under the hierarchy platform > tenant > user > agent (a lower level may narrow a higher level's instruction, never widen it). A skill sits in that hierarchy: a platform skill may be narrowed by a tenant, never widened by an agent. The skill a run used is recorded in SupraRec as provenance, alongside the run record: the run's behavior is reconstructable from the skill version it ran under, so a verdict on a run is a verdict on that skill version, not on "the agent" in general — the same rule §14.14 states for models.

**Skills are distinct from tools.** SupraSyn synthesizes tools — the agent's hands (§14.5: registration, versioning, permissions per tool, auditing of every tool call). A tool does a step; a skill decides which steps, in which way, to which standard. A skill composes tools and ways into behavior: it names the tools the agent may call, the way it calls them, and the evidence it must leave. A tool without a skill is a hand without a habit; a skill without tools is a habit with nothing to do. Tool synthesis is not a controlled capability today (§3A, §14.5) — a synthesized tool must be tested before registration — and the same gate applies to a skill that names a synthesized tool: the skill does not register until its tools have passed the gate.

**Owner: SupraRSI (RSIHub).** The agent-skills capability belongs to RSIHub under SupraRSI (owner ruling 2026-12-12): skills about the platform and any skill an agent needs to acquire. This replaces the earlier stewardship-only framing of the skill catalogue — the catalogue is owned by SupraRSI, registered through SupraReg's registry discipline (never a second registry), and is part of SupraRSI rather than a separate ownable capability, so the ownable count stays 30. Recursive self-improvement creates skills: through the sandbox agent the agent improves itself, upgrades existing skills, and acquires new skills based on what it is learning, with promotion governed and human-approved, never automatic. Design record: `docs/architecture/solution/suprarsi-solution.md` (Agentic-Skills).

**Open items.** The "PortThink agent" term itself is proposed, awaiting confirmation — the doc does not name PortThinkWorkflow anywhere else, and this section introduces the host. The skill catalogue is owned by SupraRSI (owner ruling 2026-12-12, above); skills register as registered definitions under SW-13 through SupraReg's registry discipline — the catalogue is SupraRSI's, the registry is SupraReg's, and a second registry would be drift (§2). Who validates a goal's S.M.A.R.T. conformance at registration is undecided — SupraReg is proposed; the door (SupraVia) and SupraAud are the alternatives. Whether an agent may pursue a goal whose measure is to be measured is proposed as no: a goal with a TBM measure is proposed, not registered — a measure that does not exist yet cannot be named up front, and Measurable fails.

## Open questions

1. **OrgHub owns no capability.** Finding, not a question: confirmed. OrgHub stewards the SupraWay catalogue (§2.1); that does not change this — catalogue stewardship is not capability ownership.
2. **Migration sequencing — hub-by-hub, after one-of-everything (decided 2026-12-02).** Internal dispatch is decided (thin router over portable contracts, §5.1); public route shape is decided (one suprahub subdomain, workers internal, §5 rule 6; owner ruling 2026-12-12). The directory change is deferred (§4): no directory change now; the work now is building the capabilities, removing redundancies/duplications, building one of everything, and making it work. Multi-worker and directory change happen hub-by-hub later, after the capabilities are built once and deduped. Still open: which hub is cut over first — platforming decisions come later.
3. **Plug-ins — first party only or open to partners?** §12 leaves open whether plug-ins may come from partners (via the SupraMkt marketplace) or only from the platform's own hubs.
4. **Plug-in ownership.** Who owns a plug-in — the hub whose capability it extends, or its author? §12 requires every plug-in to name an owner and a support path at registration; which of the two the owner is, is open.

One gateway, one scheduler, one registry: Hono middleware gateway (doors deprecated, #8523), SupraTik scheduler, SupraReg registry.
