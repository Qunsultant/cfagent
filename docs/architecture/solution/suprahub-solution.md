---
type: solution
hub: platform
owner: CTO-mbshr
status: active
version: 2.2.0
standards: [TOGAF-10, C4, DDD, EIP, OpenAPI-3.1, MCP, RFC-9110, AIP, OWASP-ASVS]
links:
  master-entry: ../../index.md
  platform: ../../supra/suprahub.md
  base-platform: ../../supra/suprapod.md
  operations: ../../supra/supraops.md
  standards: ../standards/standards.md
  adr: ../adr/platform/
---

# SupraHub Solution

## 1. Purpose, scope, and precedence

### 1.1 Amended fleet goal and the per-unit operational gate (Venus, 2026-12-31)

#### 1.1.1 The goal, verbatim

> Build, optimize, and continuously improve SupraHub — maximum benefit
> delivered, in the least time, with the least risk and least resources.
> Every unit of work cascades from stakeholder need to enterprise goal to
> alignment goal to owned objective (COBIT), conforms to the target
> architecture or carries a time-boxed dispensation (TOGAF), and delivers
> utility with warranty through a measured value stream (ITIL). Every unit
> must conform, converge, generate, optimize, and mature the platform,
> proven live end-to-end. Merged is not live. No work that increases
> duplication, hand-authored surfaces, census debt, or escape paths.

This section is the one home of the fleet goal and its operational gate.
SupraOne (`docs/supra/supraone.md`), SupraOps (`docs/supra/supraops.md`),
the process index, roles and review, SupraKit, and the ADD point here and
do not restate it. There is no third baseline: this solution defines, SupraOps
executes and enforces (section 12), the ADD section 5 owns the target
architecture the gate conforms to.

#### 1.1.2 Goal cascade — every unit of work (COBIT)

No unit starts, merges, or closes without its cascade recorded in its issue
and carried into its completion report:

| Level | Recorded per unit | Fail-closed rule |
| --- | --- | --- |
| Stakeholder need | Named stakeholder and need, in business terms, with the evidence it is real | No named need, no unit |
| Enterprise goal | The SupraHub enterprise goal served (benefit, time, risk, resource) | Unmapped work is not authorized work |
| Alignment goal | The alignment goal connecting enterprise goal to delivery | A broken link stops the unit at section 16 stage 0 |
| Owned objective | One objective, one owning lane, named builders/collaborators (roles-and-review) | Ownership does not move to the builder; unowned objectives do not start |

#### 1.1.3 Target-architecture conformance or dispensation (TOGAF)

Every unit either conforms to the target architecture (ADD section 5 and
this baseline) or carries a time-boxed dispensation recorded in its issue:
deviation, reason, owner, expiry date, and the convergence slice that removes
it. An expired dispensation is a defect, not a grandfathered state; renewal
is a new recorded decision, never silence. Dispensations are counted in the
census (section 15) and trend to zero.

#### 1.1.4 Utility with warranty, measured value stream (ITIL)

Every unit delivers both, measured before and after in its completion report:

| Term | Meaning here | Measured by |
| --- | --- | --- |
| Utility | Fit for purpose: the stakeholder outcome works end-to-end | Live journey proof; conversion, retention, ARPU where commercial |
| Warranty | Fit for use: available, reliable, secure, supportable | Reliability of runs/delivery, error and escape rates, recovery proof |
| Value stream | Need → definition → generation → merge → live proof → measured benefit | Lead time, cost and quota per unit, generated coverage, defect/reopen rate |

Benefit claimed without its metric, or a metric without a before/after
delta, is not evidence. Revenue and live proof are reported only when
evidenced; merged generation is neither.

#### 1.1.5 Five verbs and the no-increase rule

Every unit names its evidence for each verb; "not applicable" requires a
recorded reason, never silence:

| Verb | Evidence |
| --- | --- |
| Conform | Target-architecture conformance, or dispensation per 1.1.3 |
| Converge | Duplication removed or joined to the one home/mechanism, census delta |
| Generate | Surfaces generated from the one definition, drift-checked in CI (sections 5, 8) |
| Optimize | Benefit/time/risk/resource delta measured per 1.1.4 |
| Mature | Mechanism, census, or proof stronger than before; manual steps retired |

Hard rule, no exceptions by label: a unit must not increase duplication,
hand-authored surfaces, census debt, or escape paths. Before/after counts
come from the generated censuses (section 15); an increase fails the unit
until fixed in the same change. Grandfathered counts are deferred debt with
owner and successor, never progress.

#### 1.1.6 Live end-to-end proof

Merged is not live. A unit is done only when its user path is exercised live
end-to-end, or live proof owed is named in the same sentence as any done
claim, with owner and vehicle. Deploys paused/Docker-only states are named
as such; Docker proof, CI green, and merge are each distinct from live.

#### 1.1.7 Completeness mapping

| Goal element | Home |
| --- | --- |
| Verbatim goal, cascade, dispensation, utility/warranty, value stream, five verbs, no-increase, live proof | This section 1.1 |
| Sequence enforcing the gate per change | Section 16 stages 0 and 10 |
| Optimization loop feeding measured deltas back | Section 19 |
| Target architecture conformed to | ADD section 5 (pointer) |
| Operating model, one implementation | `supraone.md` (pointer) |
| Execution, gates, census, Docker/live proof | `supraops.md`, section 12 (pointer) |
| Owner/builder/collaborator for owned objectives | `roles-and-review.md` (pointer) |
| Foundation success criteria | `suprakit.md` section 9 (pointer) |
| Process index entry | `process-index.md` (pointer) |

Unmapped elements: 0.

#### 1.1.8 Open items

| ID | Item | Owner | Evidence to close |
| --- | --- | --- | --- |
| FG-1 | Mechanical Policy Gate check of cascade/dispensation fields in issue+PR bodies | CEO-aimp (single pre-merge gate builder/owner; CTO input/collaborator) | Planted-invalid body fails named in CI; clean unit passes with no manual step |
| FG-2 | Generated dispensation census with expiry, trending to zero | CTO/CDO | Census in section 15 counts, expired dispensation fails named |
| FG-3 | Value-stream metrics generated per unit (lead time, cost, quota, reopen rate) | CTO/CFO/COO | Generated report consumed in completion reports, no hand-stated metrics |

Consumer and live-proof plan: every lane consumes this gate on its next
unit (cascade in the issue, evidence in the completion report); CTO owns
first-consumer evidence on the next CTO unit after merge. Until FG-1 to
FG-3 land, adoption is documentation-complete only — mechanism and live
proof are owed, and merged is not live.

#### 1.1.9 Changelog

| Version | Date | Change |
| --- | --- | --- |
| 2.2.0 | 2026-12-31 | Amended fleet goal adopted verbatim; section 1.1 gate, mapping, open items FG-1 to FG-3 (#9177) |
| 2.1.0 | 2026-12-30 | Prior baseline (see git history) |

### Business capability and monetization

This is a capability factory: one definition launches and operates paid
financial-research capabilities — Unified Goal, Stock, and Options screeners,
reports and delivery, alerts and schedules, Copilot/API/MCP access —
consistently across every surface, lowering marginal cost, time, and risk per
new capability. Continuity is part of the outcome: named core leads and
daily-duty co-leads keep delivery moving when any one lane is away or out of
quota.

Monetization paths, tied to the existing product: subscriptions and tiers;
paid screener runs and reports; premium strategies and data; API/MCP usage
credits; team and enterprise seats. Paid screener-to-trade only with human
approval per order, and only after live and commercial proof — neither is
claimed here. Proof metrics: time and cost to launch a capability, generated
coverage per surface, reliability of runs and delivery, conversion,
retention, and ARPU. Revenue and live proof are reported only when evidenced;
merged generation is not revenue and not live.

This is the single solution document for SupraHub as a whole: how every
capability composes into one full-stack, fully generated product platform,
and the one development baseline every change follows. It is a solution
document, not a standard and not a capability document. Capability
documents keep their own homes and owners; this document specifies how
they compose, generate, integrate, deliver, and prove themselves as one
system.

The real document pair is this solution baseline
(`docs/architecture/solution/suprahub-solution.md`) and the SupraOps
operations document (`docs/supra/supraops.md`, section 12). This document
defines the fully generative lifecycle; SupraOps executes and enforces it.
The former blueprint-consumption-proof lifecycle substance is absorbed in
sections 12.5, 15, and 16 of this document. It is not a third baseline:
its live references sweep to this document, and the source archives
path-mirrored in this change only after that absorption and zero live
references are proven in the diff (section 17).

This document is executable instructions, not background reading. An
agent starting any change follows section 16 stage by stage; each stage
names its input, output, owner and collaborator, command or proof, and
fail-closed rule. Detail that truly lives in a governing document is
pointed to, never restated; everything an agent needs to sequence the
work is here.

Generation is CTO-owned and partially exists. This CFO-created solution is
the existing starting baseline, not assumed complete, accurate, holistic, or
covering everything: every section is audited against the whole platform in
`docs/plans/supraops/fully-generative-ai-sdlc-plan.md` §5A, and missing,
inaccurate, duplicate, or unenforced parts are extended/enhanced/optimized
in this one document in the same PRs as their mechanism changes, with
collaborator review. Current state, never blended with target: one
validator-shaped capability definition, `gen:all`/`gen:check` six generators
(drift mechanism merged #8705; planted-drift CI proof owed, section 12.1),
two gateway-registrar consumers, generated contract tests, and Policy Gate
manual-surface checks are on main; the platform is not fully generative yet. Collaborators build and optimize by completing the
named gaps in section 15 — nobody rebuilds the mechanism, and nobody
waits for the CTO to build alone. The CTO owns the solution, states
exactly what must be done, helps collaborators build it right, and
reviews conformance; ownership does not move to the builder.

Manual work is only: authoring intent, custom business logic, custom
presentation where section 10 earns it, and owner decisions. Everything
else is generated, derived, or mechanically checked.

Scope:

- Composition of all hubs and capabilities on the SupraPod base platform.
- The one capability and operation definition, and every surface generated
  from it: API, MCP, catalogue, client, user interface, data, security,
  tests, documentation, and operations.
- The one Hono middleware gateway through which generated API and MCP
  surfaces are consumed.
- SupraOps delivery automation: generation pipeline, quality assurance,
  gates, merge queue, Docker live proof, and conformance tooling.
- Migration, deprecation, and archive of manual and legacy surfaces.
- Ownership, evidence, and the optimization loop that keeps the system
  singular.

Precedence, without exception:

1. A governing document wins its own domain. Where this solution and a
   governing document disagree, the governing document prevails and this
   solution is corrected in the same change that proves the disagreement.
2. The machine-readable definition is normative for an operation. No
   document is a second definition of a definition.
3. Standards govern their aspect and are linked, never restated here.
   Naming standards remain separate standards; this solution consumes
   them as generation inputs.
4. Decisions are recorded as Architecture Decision Records and linked from
   the reference section of this document. A decision that exists only in
   conversation does not exist.
5. Current state is stated as current state; target state is stated as
   target state with its named gap and owner. The two are never blended,
   and unfinished work is never presented as done.

## 2. Principles

- **One of everything.** One definition, one generator, one gateway, one
  catalogue, one scheduler, one workflow executor, one record ledger, one
  delivery path, one solution baseline. Reuse is proven before creation;
  a parallel, similar, or duplicate capability, mechanism, registry, or
  document is a defect even when it works.
- **SupraOne.** Create only on reuse proof; choose the survivor on
  evidence; deprecate only on proof of a better-or-equivalent successor;
  archive only on evidence. A label is a claim, never proof.
- **Mechanisms and processes first.** The gate alone only rejects. Each
  change conforms when the right path is easier than the wrong path:
  scaffolding, generation, and derived censuses make conformance the
  default, and every change shrinks a named manual census or does not
  merge.
- **Generation over hand maintenance.** A human authors one definition,
  the business service, and the capability data adapters. Every other
  surface is generated and mechanically checked. Generated artifacts are
  never hand-edited; drift fails closed.
- **Vendor-, cloud-, and technology-agnostic; cloud-, API-, AI-, MCP-,
  service-, and observability-native.** No capability depends on a named
  vendor, cloud, framework, model, or runtime: vendor SDKs live only
  behind ports/adapters seams, replaceable without touching capability
  logic. Every capability is cloud-native (stateless, containerized,
  horizontally scalable, twelve-factor configuration), API-native and
  MCP-native (generated API + MCP surfaces from the one definition,
  protocol only, never in-process), AI-native (thin agent over the same
  generated surfaces, deterministic core owns logic/data), service-native
  (one owner, one implementation, contract-first, independently
  deployable), and observability-native (structured logs, metrics,
  traces, health, and exact coded errors generated with the surface, not
  bolted on). Modern architecture throughout: event-driven where async,
  expand-contract data evolution, security/privacy by design, resilience
  (timeouts, retries, idempotency, backpressure), and accessibility.
  Enforced mechanically: ast-grep `no-vendor-sdk-outside-adapter` and
  dependency-cruiser `vendor-sdk-only-in-adapters` reject vendor SDK
  imports outside adapter seams; drift fails closed.
- **No old surfaces, no bridges.** No old handler, route, endpoint, schema,
  fallback, alias, bridge, command layer, or dual path. Old surfaces
  exit by the deprecation lifecycle in section 17, with consumers
  migrated in the same change.
- **Fully off Durable Objects.** No Durable Object binding, class, alarm,
  storage, or caller anywhere in the solution. Deterministic work never
  runs in an agent or a Durable Object. Timing arms in the database and
  fires from the Worker; execution runs as workflow runs.
- **Deterministic first, thin agent.** Every capability is a deterministic
  core behind generated surfaces. An agent is a thin think wrapper that
  manages a capability over the same surfaces and owns no data, logic,
  configuration, or operation surfaces. Anything an agent can do is doable without
  the agent.
- **Hubs own and compose only.** No hub sits in a call path. Capability
  code lives in its capability home behind one barrel; consumers outside
  the home use generated API or MCP through the gateway, never deep
  imports and never another capability's tables.
- **Broker and provider neutrality.** Broker identity and data-provider
  identity are independent. No provider is assumed, and no silent
  fallback to another broker or provider exists.
- **Externalized configuration.** Every default, constant, and setting is
  externalized and configurable; nothing operational is hard-coded.
- **Merged is not live.** Merged, deployed, and live-proven are three
  separate states, reported separately.

Design patterns are applied deliberately, not decoratively: Facade for
the capability barrel and definition, Adapter for generated surfaces and
external seams, Strategy for permission and service variants, Decorator
and Chain of Responsibility for gateway middleware, Observer for events,
State for lifecycles. SOLID: the definition owns declaration only, surfaces
extend by generation, consumers depend on generated contracts. GRASP: the
capability is the information expert for its definition, the pipeline is
the creator of surfaces, and coupling stays low because no capability
reaches into another's internals.

## 3. Composition

Every responsibility in a solution belongs to exactly one capability. A
solution composes the capabilities its manifest names; a responsibility it
needs is always the owning capability's, never a local copy. Ownership,
hub allocation, and placement are governed by the platform definition
([`../../supra/suprahub.md`](../../supra/suprahub.md)); counts live there
and are never restated from memory. SupraOps is allocated to TekHub under
the CTO as the delivery-automation capability; where platform tables and
the SupraOps allocation record differ on the total, the allocation record
governs SupraOps and the platform tables are reconciled by their owning
update, not by a second allocation statement here. SupraWay is the
catalogue of operating patterns, stewarded as a catalogue, not an ownable
capability. SupraPod is the base platform every capability builds on.

### 3.1 Substrate — every solution consumes all five; none rebuilds them

| Capability | Responsibility                                                                                                                                                               |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SupraSec   | Identity resolution, membership, policy decision, audit boundary, secrets. Who may do what is decided here.                                                                  |
| SupraReg   | Registration and canonical pickers: every operation, universe, broker, route, product, and manifest has one registered identity, one validating reader, one resolution path. |
| SupraSet   | Configuration: one canonical definition per configurable value, one resolution path, one effective-value view, and the platform-context resolver.                            |
| SupraRec   | Records: the single run-ledger contract — run records, stage records, results, delivery and payment evidence, latest and history reads.                                      |
| SupraWho   | Identity context only, through a port: who is executing, initiated or delegated by whom, for whom, under which tenant, workspace, and account scope.                         |

### 3.2 Shared — consumed through generated surfaces by every solution

| Capability | Responsibility                                                                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SupraPub   | The one delivery and publishing path for completed outputs, with delivery evidence recorded.                                                               |
| SupraPay   | The one payments path: gate, charge or cover, verify, receipt, compensate, reconcile. Arithmetic and authorization are deterministic, never agent-decided. |
| SupraVia   | Integration: the one definition model, generated API and MCP surfaces, and the Hono middleware gateway.                                                    |
| SupraSku   | Product master: products as managed items, product codes, lifecycle, and product-to-capability mapping.                                                    |
| SupraDoc   | The one report-generation path for every run's outputs in every format; SupraPub delivers what SupraDoc generates.                                         |
| SupraSub   | Subscriptions and entitlements: what a plan includes, checked the same way for every capability; money moves through SupraPay.                             |
| SupraExp   | Experience: the one shell every surface renders through; persona-composed, schema-generated user interface.                                                |
| SupraSrv   | The one serve path: documents and artifacts are pulled through serve surfaces by every hub.                                                                |

### 3.3 Runtime and delivery — execution, timing, transport, automation

| Capability | Responsibility                                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SupraFlo   | Execution — the only executor. Work runs as durable workflow runs with pause, resume, cancel, retry, and replay; one ledger in SupraRec.                            |
| SupraTik   | Timing: schedules, triggers, and cadence — when work starts and nothing else. Arms in the database, fires into SupraFlo, executes nothing itself.                   |
| SupraQue   | Event-driven transport: queues, stage events, triggers, delivery events, retry, and dead-letter handling. Carries signals; executes nothing.                        |
| SupraOps   | Delivery automation: the one generation pipeline, quality-assurance runner, gates, merge-queue enrollment, Docker live proof, and conformance tooling (section 12). |

### 3.4 Domain — the work itself, composed per solution

| Capability | Responsibility                                                                                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SupraTap   | Data ingestion and normalization: providers, feeds, universes, and stored copies. The one data-ingestion path; no capability calls a provider directly.                                                       |
| SupraRes   | Research and screening definitions: universe, criteria, signals, hypotheses, discovery runs. Defines; SupraFlo executes; SupraRec records.                                                                    |
| SupraCap   | Capital and position allocation within mandate. Sizes; never places an order.                                                                                                                                 |
| SupraSim   | Strategy evaluation and simulation before capital is risked.                                                                                                                                                  |
| SupraBox   | Isolated sandbox compute, bounded and separate from production runs.                                                                                                                                          |
| SupraKno   | Institutional memory: reports, search, and stored knowledge over recorded runs.                                                                                                                               |
| SupraLin   | Lineage, observability, and audit trace over records. Traces and observes; never owns the ledger.                                                                                                             |
| SupraAud   | Judgement: performance evaluation, decay auditing, coded failures, and verdicts over ledger evidence.                                                                                                         |
| SupraIVV   | Independent verification and validation: the verdict on whether a change is proven correct. Verifies; it is not a second generator. Verdict owner pending reconciliation — no verdict owner is asserted here. |
| SupraPre   | Deterministic pre-execution and real-time risk: limits, circuit breakers, kill switches. Its product is the refusal, by name.                                                                                 |
| SupraExe   | Broker order execution as an authorized step inside a workflow run, never a second engine.                                                                                                                    |
| SupraSyn   | Tool and code synthesis through the same generated surfaces and registry.                                                                                                                                     |
| SupraRSI   | The agentic capability: agent lifecycle, tools, runtime, channels, MCP client, and agent skills over the deterministic capabilities.                                                                          |
| SupraRev   | Revenue reporting: what was earned, from which channels, in which amounts. Reports; does not collect, allocate, or judge.                                                                                     |
| SupraSoc   | Referrals and social pipeline; experience surfaces render through SupraExp.                                                                                                                                   |
| SupraMkt   | Marketing, partner marketplace, and deal feed; experience surfaces render through SupraExp.                                                                                                                   |

Financial capabilities — SupraPay, SupraRev, and SupraSub — are owned by
the finance hub. SupraTik is owned by the operations hub and optimized by
contributors under its owner's direction; ownership and optimization are
never conflated.

## 4. Composition manifest

A solution is declared as data, registered in SupraReg and configured
through SupraSet. The manifest is the composition contract; it references
definitions, it never re-declares them.

| Field          | Content                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | Stable solution identity, registered in SupraReg.                                                                                                 |
| `version`      | Manifest version; a composition change increments it; the deployed version is recorded with every run record.                                     |
| `hub`          | Owning hub that composes the solution. Composition only; the hub is never in a call path.                                                         |
| `capabilities` | Capabilities composed, each with its role; every responsibility maps to exactly one entry.                                                        |
| `operations`   | Operation references the solution exposes, each with its audience. The definition lives once in the capability home.                              |
| `surfaces`     | User-interface surfaces: distinct route per view, audience, navigation placement, and section list.                                               |
| `sections`     | Ordered sections per surface, each classified generated or custom and by audience, each naming the operations it renders.                         |
| `schedules`    | Timing declarations: operation reference, cadence, timezone, principal, enabled state.                                                            |
| `workflows`    | Workflow definitions submitted to the executor: stages, retry, and cancel policy.                                                                 |
| `records`      | Record kinds written and read.                                                                                                                    |
| `reports`      | Report declarations: formats, source record kind, serve path, delivery channels.                                                                  |
| `payment`      | Priced operations with product reference and entitlement; unpriced operations declare free explicitly. Every operation declares one or the other. |
| `data`         | Tables owned, each by exactly one capability; non-owners use generated surfaces only.                                                             |
| `migration`    | Legacy surfaces replaced, with retirement proof reference, where applicable.                                                                      |

## 5. The one definition

Every capability is authored once, in its capability home behind its
barrel, as one definition. Nothing else re-declares any part of it. The
definition declares:

- **Identity** — capability slug and name, owning hub, owner lane,
  product, and SupraOne identification. Identity is registered in
  SupraReg, never restated: generated surfaces carry it by derivation,
  and consumers bind by immutable operation identity, so renaming a
  surface has no consumer effect.
- **Operations** — one `defineOperation` per operation, evolved from the
  legacy `defineDoor` definition, named as legacy; there is no second definition shape. Each
  operation declares: immutable identity; slug, entity, and operation
  naming; method and resource path; field-level input and output schemas
  with parameter, query, and body direction explicit; permission, scope,
  audience, and human-approval requirement; the named service that
  executes it, never an anonymous handler; execution mode, synchronous or
  workflow-submitted; audit, limits, rate limit, input-size, idempotency,
  pagination, versioning, and error semantics; tenant and broker
  requirements; payment or explicit free declaration; record kind written
  or explicit none; and source traceability to its capability home.
  Public operations state their reason. Generation never widens a
  definition: retired spellings and caller-supplied operation identity
  are refused at load.
- **Data** — tables owned by the capability, adapters, and ports in the
  capability folder (section 7).
- **User-interface surfaces** — audience and persona, route and deep
  link, Ctrl+K entry, and generated-versus-custom classification,
  explicit in the definition so navigation, Ctrl+K, routes, and forms
  generate instead of surviving as hand lists (section 10).
- **Test invariants** — authored invariants only; contract and property
  tests generate from the definition, mutation testing verifies their
  strength, and the independent verdict is SupraIVV's function with its
  owner pending reconciliation (section 12).
- **Configuration** — externalized settings, defaults, and effective-value
  view declaration, or explicit none.
- **Schedules** — SupraTik registrations with broker/mode/version, or
  explicit none.
- **Events** — webhook, notification, and delivery declarations with
  schema-validated payloads, or explicit none.
- **Security** — permission, scope, audience, human approval, and audit
  declaration joining operation and surface sections.
- **Documentation** — capability document, SupraWay, plan, and solution
  pointers; stubs and indexes generate, content is authored.
- **Operations runbook** — ownership, proof journeys, and live-verification
  duties.

Every section is declared or explicit `none`; silence never means not
applicable. The definition is compositional declarative data with Zod
contracts — normalized flat sections referenced by immutable IDs, ownership
hierarchy hub > capability > operation/surface only. No OOP inheritance
hierarchy and no capability subclasses for API/MCP/UI/test variants: surfaces
are generated projections/adapters behind one Generator/Consumer interface,
polymorphism at the adapter boundary through discriminated unions and schema
composition, custom service behind its declared port. No god object, no
inheritance coupling, no language-specific class model.

Normative requirements:

1. One field-level schema per operation is the single definition; the API
   and MCP surfaces carry the exact same operation string after their
   prefix and bind consumers by immutable identity.
2. Consumption across boundaries is through generated surfaces only:
   versioned API paths, the parallel MCP surface over shared services,
   generated client and catalogue by operation identity. No deep imports,
   no reading another capability's tables, no intermediary aliases.
3. Auth scope, errors, pagination, idempotency, versioning, audit, quota,
   and tool annotations are part of the definition, not hand-written per
   surface.
4. Mutating receivers are idempotent; retries use bounded backoff with
   jitter; circuit breakers and rate limits protect every external
   connector.
5. Events are structured, correlation-identified, and schema-validated;
   consumers tolerate additive change and reject unknown critical fields
   by name.
6. Advertised surfaces are implemented surfaces: a documented operation
   that does not answer at runtime is a defect, pinned by runtime tests.

Adopted integration disciplines: domain-driven design (bounded contexts,
aggregates, entities, value objects, domain events), hexagonal
architecture (core logic decoupled through ports and adapters), enterprise
integration patterns (content-based routing, idempotent receiver, circuit
breaker, rate limiting), OpenAPI for the generated machine-readable API
description, the Model Context Protocol for the tool surface parallel to
the API over shared services, and resource-oriented HTTP semantics with
methods carrying verbs and consistent error meaning.

Until a surface's generator lands, that surface is named residue with its
owner — never claimed generated, and never filled by a new manual file.

The CTO ensures a definition exists for every solution and capability;
collaborators conform to it. Conformance is mechanical, not manual
review alone: `npm run validate:definitions`
(`scripts/ci/validate-definitions.mjs`, vocabulary externalized in
`config/definition-validator.json`) validates every authored definition
fail-closed with coded errors — identity, audience/personas, routes,
monetization, operations with field-level schemas, sections, Ctrl+K —
and zero discovered definitions is a failure, never a silent pass. It
runs in SupraOps QA continuous integration before generation; an
invalid or missing definition blocks generation, consumption, and merge
by name. Extending the validator is completing the existing mechanism
in place, never a second validator. The exact validator gaps being
completed are sections denominator, generated-versus-custom per section,
Ctrl+K entries, persona/audience, and monetization, each with planted
invalid-definition tests failing closed by coded error, extending
`scripts/ci/validate-definitions.mjs` in place.

## 6. Naming

Until the #8772 disposition lands, the naming home for generated
surfaces is
[`supravia-solution.md`](supravia-solution.md) (#7949);
[`../standards/standards.md`](../standards/standards.md) is a
pointer/index, not a second home. When #8772 lands, this line updates to
the surviving home in the same PR that retires the other — never two
homes. The generation contract is:

- Operation identity is immutable once generated from the definition.
  Canonical generated names are `api_<slug>_<operation>` and
  `mcp_<slug>_<operation>`, identical remainder, underscores, short slug
  registered in SupraReg from the capability definition; an unregistered
  slug fails the definition validator. Resource paths follow
  `/api/v2/<slug>/...` with the method carrying the verb. Resource paths
  carry no verb segment duplicating the operation name; the operation
  remainder in `api_<slug>_<operation>` is the identity, the path is its
  generated projection.
- Grandfathered live names are recorded once in the one definition,
  counted by the generated census, and retired family-by-family to zero
  under #7949; a grandfathered name is deferred work with an owner, never
  a permanent exception, and no manual grandfather list or ratchet is
  kept. Renaming a grandfathered live surface is the retirement slice
  that replaces it, with successor listing and consumer migration in the
  same change, no alias.
- Survivor framework names are `defineOperation`,
  `registerApiOperations`, and `registerMcpOperations`, in the gateway
  home under SupraVia. Legacy `defineDoor`/`registerDoors` vocabulary, named as legacy, does not appear in touched
  framework code after migration, and no alias preserves it.
- The SupraReg catalogue is derived from the one definition, never a
  parallel declaration.
- Capability, hub, table, column, operation, file, folder, document,
  configuration, permission, role, endpoint, service, job, schedule,
  workflow, queue, topic, event, exception, error, message, metric, log,
  trace, cache, environment, setting, seed, catalogue, report, export,
  deployment, and infrastructure names all derive from the registered
  identity through the naming standards, so what can be generated is
  exactly what can be named.
- A naming conflict is recorded for ruling in the naming standard home;
  it is never resolved by a parallel naming home or a silent local
  exception.
- Naming conformance is mechanical: the definition validator and Policy
  Gate reject a generated name that does not derive from the registered
  identity, fail-closed in CI; acceptance is generated census delta (old
  names down, no new manual names), never a hand count.
- Delivery naming — branch, PR, and issue grammars — is governed by
  gitops (`issue-<N>-<slug>` branch, SupraHub title grammar); this
  section does not permit `feat/` branches or `feat(slug):` PR titles.

## 7. Data

- Each capability owns its tables, data adapters, and ports inside its
  folder. Cross-capability access is generated API or MCP through the
  gateway only. One owner per table; no projections owned by non-owners.
- Tables are normalized to at least third normal form with zero
  exception. A generated read projection is not a table and not a source
  of truth, so it is not an exception to that rule: it is a derived
  artifact with a named source table, a regeneration path in the one
  pipeline, no independent writes, and drift failure in CI. If a
  projection cannot be regenerated from its named source, it is a table,
  the third-normal-form rule applies in full, and it needs its own
  definition. No
  hand-written DDL outside generated migrations; data manipulation lives
  only in capability adapters behind ports, generated where the
  definition covers it.
- The table definition is authored once in the capability home as the
  data field of the one definition (#8695); migrations and zod shapes
  are generated from it (drizzle-kit / drizzle-zod) and generated
  migrations are never hand-edited. Full drizzle-zod derivation is the
  directed target: insert and select shapes derive from the table
  definition for every table, and an operation schema picks, omits, or
  extends that derivation inside the one definition — never the raw
  stored row, never hand validation duplicating the table. Where
  derivation for a table is not yet CI-proven it is named residue in
  section 15 with its completing owner; enabled direction is never
  claimed as proven without the gate.
- Existing rows are not copied into new tables by a schema change; data
  cutover is a separate, explicitly decided slice.
- Every table is user/tenant-scoped where the capability serves users or
  tenants, with the scope carried in the definition permission; fallback
  or derived data is labelled as such wherever it surfaces, never
  presented as live.
- Batch writes are the norm. Inline data access lives only in adapters
  behind ports.

## 8. Generation pipeline and generated surfaces

One pipeline generates every surface from the one definition. The CTO is
the single accountable owner of generation platform-wide; the pipeline
collaborator builds registry inputs and data-schema derivation, the
security collaborator builds security proof, and SupraOps CI executes the
pipeline (section 12). No lane runs a private generator; a second
generator is drift even when it works.

The pipeline, end to end:

1. **Author** — the definition, business service, and data adapters are
   written once in the capability home.
2. **Validate** — definition conformance, naming, residency, and
   manual-surface gates reject non-conforming input by name.
3. **Generate** — target: `npm run gen:all` regenerates the registered
   generator set for every surface. Current state (2026-12-26 audit):
   exactly six generators — operations manifest/client/OpenAPI types/seed
   rows/legacy census, REST catalogue, deep links, seed index,
   Ctrl+K/navigation, operation-contract artifact — and only one is
   registered in the SupraOps generator registry. Database/Zod, UI
   forms/sections, configuration, documentation stubs/indexes, CLI, SDK
   beyond the typed client, webhooks/events, schedules, notifications,
   admin console, Copilot/Autopilot consumption, barrels/complete
   catalogue/census, and per-capability generated tests are named residue
   in section 15 until their generators join the one registry.
4. **Check** — `npm run gen:check` drift-checks exactly the same
   generator set through one end-of-line-normalizing compare; hand-edits
   of generated artifacts fail by name in continuous integration, before
   bundling.
5. **Register** — generated surfaces register once in SupraReg and through
   the gateway registrars; discovery goes through the registry, never
   internal imports.
6. **Consume** — the user interface consumes the typed client, agents and
   Copilot consume MCP through an MCP client over the protocol only,
   capabilities consume each other's generated surfaces, schedules fire
   through SupraTik, and execution submits to SupraFlo.
7. **Prove** — generated tests, gates, censuses, and live proof close the
   loop (sections 12 to 15).

Every surface generates from the one definition, or is named residue in
section 15 with its completing owner: user experience (routes, forms,
navigation, Ctrl+K, sections), API and OpenAPI/Scalar, MCP tools,
Copilot and Autopilot consumption over MCP protocol, user services and
developer services, CLI, SDK and typed client libraries,
webhooks and events, scheduled jobs, notifications and delivery,
documentation and generated indexes, and the admin/operator console.
A surface with no generator yet is completed by extending the one
pipeline; it is never filled by a hand file, a hand registry, a
`server.registerTool` call, a fake "generated" projection, or legacy
`defineDoor`/`registerDoors` shapes, named as legacy.

### 8.1 Generated layers

| Layer                                         | Definition source                     | Generated artifact                                         | Manual form retired                                 |
| --------------------------------------------- | ------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------- |
| Capability, hub, identity                     | Capability definition                 | SupraReg registration, catalogue entry                     | Hand registry, restated identity                    |
| Table, column, schema file, seed              | Data definition                       | Drizzle schema, schema files, Zod shapes, seeds            | Hand data-definition language, hand validation      |
| Operation, permission, role                   | Operation definition                  | API route, MCP tool, scope enforcement                     | Hand route, hand tool registration                  |
| API and OpenAPI                               | Operation schema                      | Routes, OpenAPI description                                | Hand route, copied types                            |
| SDK and client libraries                      | Operation schema                      | Typed client libraries                                     | Hand client, copied types                           |
| MCP, catalogue, discovery                     | Operation definition                  | Tools, catalogue, pickers                                  | Hand catalogue, hand picker data                    |
| User interface                                | Surface declaration                   | Navigation, routes, deep links, Ctrl+K, forms, sections    | Hand navigation and form lists                      |
| Security                                      | Permission declaration                | Gateway enforcement, audit, default-deny matrix            | Per-surface auth wrappers, hand scope lists         |
| Tests                                         | Test invariants                       | Contract, property, and mirrored suites                    | Hand tests where generation covers, manual pins     |
| Documentation                                 | Definition and manifest               | Documentation stubs, generated indexes                     | Hand-maintained indexes, duplicate documents        |
| Docs and Scalar                               | Definition and manifest               | Generated documentation and Scalar/OpenAPI explorer        | Hand-maintained API docs                            |
| Configuration, setting, environment           | Configuration definition              | Resolved effective values, settings surfaces               | Scattered constants, hard-coded defaults            |
| Scheduled jobs                                | Schedule declaration                  | SupraTik registration from definition                      | Parallel scheduler, hand cron list                  |
| Webhooks and events                           | Event declaration                     | Generated webhook/event schemas and delivery registration  | Hand dispatch table                                 |
| Job, workflow, queue, topic                   | Operation and manifest declarations   | Registered jobs, workflow stages                           | Hand dispatch tables                                |
| Error, exception, message, metric, log, trace | Operation definition                  | One error envelope, structured telemetry                   | Per-surface error formats, ad-hoc logging           |
| Report, export, serve                         | Report declaration                    | Generated artifacts, serve surfaces                        | Hand report paths                                   |
| Copilot and Autopilot consumption             | Operation definition                  | MCP client surface over protocol only, through the gateway | Direct service call, in-process MCP, hand tool list |
| User services and developer services          | Operation definition                  | Generated service surfaces per audience                    | Hand service wrapper per audience                   |
| CLI                                           | Operation definition                  | Generated commands from the same schema                    | Hand command layer                                  |
| Notifications and delivery                    | Operation and delivery declaration    | Generated notification/delivery surfaces                   | Hand send dispatch                                  |
| Admin/operator console                        | Surface and configuration declaration | Generated console sections and effective-value views       | Hand admin panel                                    |
| Deployment, infrastructure, operations        | Manifest and SupraOps configuration   | Docker services, gate and census evidence                  | Manual release steps, hand census lists             |

### 8.2 Generated folder structure — capability-specific, by kind

Owner direction 2026-12-30: generated output is categorized, never
scattered and never collected into a new root folder. Deployment
consumes custom and generated code together, so both live with the
capability that owns them: the capability home holds the human-authored
definition, business service, and data adapters (custom), and every
artifact the one pipeline derives from that definition lives in the
same capability's `generated/` tree, separated by kind. A kind folder
exists only when that capability actually generates that kind; empty
scaffolding folders are not created.

```text
src/supra/<capability>/
  core/ ports/ adapters/        custom: definition, service, adapters
  generated/
    api/                        generated REST routes + OpenAPI/Scalar
    mcp/                        generated MCP tools + catalogue entries
    client/                     generated typed client / SDK
    ui/                         generated forms, sections, nav, deep links
    catalogue/                  generated SupraReg registration rows
    config/                     generated effective-value / settings views
    jobs/                       generated schedule / workflow registration
tests/supra/<capability>/
  generated/                    generated contract/property/mirrored suites
  fixtures/                     reviewed expected-output records (below)
  proof/                        generated run evidence (below)
```

Kind is the generated surface type, one folder per kind, the same
pattern for every capability. Generated code is never hand-edited;
`gen:check` drift fails closed, and generated outputs are regenerated
in CI rather than committed as proof — tracked copies that predate
this structure (`src/generated/`, `src/client/*.generated.ts`,
per-capability `generated/` folders outside this shape) are legacy
residue that moves into the owning capability's kind folder on touch,
shrinking the scattered-generated census; no parallel generated home
is created beside them.

Tests, fixtures, and proof are three different kinds and never share a
folder:

- **Tests** are executable checks. They are generated from the
  definition's test invariants wherever generation covers the behavior;
  manual tests remain only for custom behavior generation does not yet
  cover, and retire on generated equivalence (check (r) census).
- **Fixtures** are expected-output records a test compares against —
  screenshot baselines, census baselines, replay payloads. They are
  generated or seeded by the mechanism, then reviewed as the baseline;
  an unreviewed experimental baseline is not a real baseline and is
  never compared against as if it were. Fixtures live in the owning
  executor's `tests/supra/<capability>/<executor>/fixtures/`, never
  beside a spec, never in `config/`, and never as a sibling of the
  executor folder.
- **Proof** is evidence a run passed — gate verdicts, census deltas,
  journey/Docker/live-proof results. Proof is generated by the CI or
  Docker run that produced it, never hand-written, and lives in
  `tests/supra/<capability>/<executor>/proof/` or the run's artifact
  record. One executor, one folder: `<executor>/{specs,fixtures,proof}/`
  — specs are the tests, fixtures the expected records they compare
  against, proof the generated run evidence. Fixtures and proof are
  part of the testing capability, nested under their executor, never
  siblings of it.

**Playwright classification.** Playwright specs are tests — the
classified acceptance/journey family — not fixtures and not proof.
The exact folders (owner, 2026-12-30), all under the owning
capability SupraIVV:

- `tests/supra/supraivv/playwright/specs/` — specs (the tests):
  `rendered-conformance.spec.ts` plus `journeys/*.spec.ts`, classified
  by Policy Gate check (r) as Playwright acceptance, not flat manual
  tests, so they do not inflate the manual census.
- `tests/supra/supraivv/playwright/fixtures/` — reviewed screenshot
  baselines (fixtures), wired by `snapshotPathTemplate` in
  `config/playwright.config.ts` and `baselineDir` in
  `config/ci/quality-gates.json`. An unreviewed experimental baseline
  is not a real baseline; replacing it with the reviewed real baseline
  is named residue, never silently compared as proof.
- `tests/supra/supraivv/playwright/proof/` — automated run artifact:
  tracking-summary JSON, captures, and runner output, generated by
  every run (`proofDir`/`captureDir` in `config/ci/quality-gates.json`,
  `outputDir` in `config/playwright.config.ts`), gitignored, never
  hand-written or committed as closure evidence.

Signed-in journeys require a session; a journey that cannot run
signed-in in CI is named residue with its closing mechanism, never
claimed as coverage.

### 8.3 Applicable standards

Standards are generation inputs, linked from the standards catalogue and
applied at the pipeline stage that can enforce them: naming and
organization/layout at authoring; generation and data standards at
generation; identity and security, privacy and regulatory, and supply
chain at registration; user experience and accessibility at surface
generation; quality assurance at test generation; performance,
deployment and infrastructure, observability, and operations and release
at delivery; documentation at promotion; enterprise architecture,
agentic AI, and business and requirements at composition; portable data
access and technology-agnostic design throughout. A standard with no
owner capability and no enforcement mechanism is named as a gap in its
catalogue row, never claimed as conformance.

## 9. One Hono middleware gateway

Hand-built operation surfaces and natural-language query routes are deprecated and
archived. Generated definitions generate API and MCP surfaces, registered
through one Hono middleware gateway, built once, lossless and additive.
There are no new hand-built operation surfaces, no direct service calls from Copilot,
and no in-process MCP: Copilot uses an MCP client to an MCP server over
the protocol, through the gateway.

The gateway is modular, externalized, and parameterized from the
definition — never a monolithic register. `registerApiOperations` and
`registerMcpOperations` register the same definitions; framework built-in
middleware is adopted where it fits, and any custom middleware records
its adopt-or-not-applicable disposition against the built-in.

The middleware chain runs once, in this order, parameterized from the
definition:

1. Request identity and error format — one envelope, one status mapping,
   for success and failure alike; a success-shaped failure is a defect.
2. Audit — exactly once per call, including errors, for allow and deny.
3. Caller resolution — user, tenant, and broker verified from the caller,
   never client-supplied; tenant and broker identity stay independent.
4. Permission and human-approval enforcement — default-deny, scope from
   the definition, proposer never approver; registration refuses a
   definition whose scope disagrees with the security capability.
   Definitions name scopes, never secrets.
5. Limits — body limit, input size, quota, and rate limit through a
   durable adapter port.
6. Validation — JSON well-formedness, then schema validation against the
   field-level definition; invalid input refuses by name in the one
   envelope.
7. Dispatch — the named service executes directly; no hop, bridge,
   dispatch table, mesh, proxy, or normalization layer sits between
   caller and service.
8. Projection — the response is projected to the declared output schema
   with undeclared fields stripped; binary outputs declare binary and
   pass through unprojected. MCP carries the same definition, gate,
   audit, and trace once, with structured output.

Identity and persona enforcement: every operation declares exactly one
audience — consumer, tenant, platform, or admin — and a read or write
scope. Session, service-token, MCP, agent-delegation, workflow, and cron
principals each resolve to a declared audience and scopes, narrowed by
delegation, tenant binding, or schedule declaration, and never widened by
generation. Entitlement is checked the same way for every capability;
priced operations refuse at the entitlement gate by name, with the
product named.

## 10. Experience

The user interface is a generated surface. Audience and persona, route and
deep link, Ctrl+K entry, navigation placement, and generated-versus-custom
classification are explicit in the definition; navigation, routes,
Ctrl+K, forms, and sections generate from the field schema through the
generated client. Custom components exist only where presentation earns
it — digest, chart, and indicator-class presentation — and hand seams
retire on generated equivalence. StockHub is the named acceptance:
114/114 section denominator, generated-versus-custom named per section,
custom only digest/charts/KPI/diagnostics/monetization presentation,
residency in `src/supra/supraexp/**`, hand client seam retired only at
zero callers with evidence, proof at both addresses (`?tab=stock-hub`
untouched, `?tab=stock-screener-v2` additive) with menus/Ctrl+K and Run
scanned >0 or exact coded error. Acceptance is generated output plus CI
drift-fail plus census delta, serial merge, live proof owed named. The client bundle never imports server
internals. Surfaces are built only from the shared primitive library with
token-only styling, verified rendered, not merely tested. Application
navigation is by tab identifier on the application host; status reporting
gives experience URLs, never API URLs.

## 11. Runtime composition

- **Execution.** Background work is submitted to SupraFlo as workflow
  runs, never run inline. Stages are operations or generated surfaces;
  retry, cancel, pause, resume, and replay are workflow controls; every
  run writes its ledger record.
- **Timing.** SupraTik arms schedules in the database and fires from the
  Worker into SupraFlo. A running schedule keeps the definition version
  and tenant, broker, and provider it started with. Schedules are defined
  in one place, enforced mechanically, and show broker and mode at
  creation.
- **Records and data.** Latest and history reads share the one record
  shape and the one envelope. Provenance is recorded with every result;
  missing provenance fails explicitly.
- **Reports.** SupraDoc generates every format from the recorded run;
  SupraSrv serves the artifact; SupraPub delivers it with evidence.
- **Payment.** One payment seam: gate, charge or cover, verify, receipt,
  compensate, reconcile. Payer authentication challenges resolve
  fail-closed before capture. Deferred amounts earn provably over time;
  usage overage is rated against a spend cap.
- **Errors.** One refusal envelope: named cause, status mapping,
  correlation identity, and no silent downgrade. What is not registered
  refuses by name.
- **First composition pattern.** A research screen illustrates the whole:
  submission opens a run record and returns accepted; reads serve the
  latest completed run or submit when none is current; presets, report
  regeneration, and binary report downloads are operations like any
  other; latest, history, and task reads share the record shape. The
  pattern generalizes to every domain composition.

## 12. SupraOps — delivery automation

SupraOps is the delivery-automation capability, allocated to TekHub under
the CTO, stewarded on the SupraPod base. It owns build, verify, deliver,
release, operate, and automate: continuous-integration and delivery
machinery, the quality-assurance runner, and the one generation pipeline.
Generation is build-time; the gateway is runtime. One definition is
registered once and everything else generates from it — catalogue,
barrels, API, MCP, OpenAPI, tests, documentation. No second hand-written
copy, no parallel generator, no manual pins where generation covers;
generated artifacts are never hand-edited and drift fails continuous
integration.

### 12.1 Homes and mechanism

- Capability document: [`../../supra/supraops.md`](../../supra/supraops.md);
  design: [`supraops-solution.md`](supraops-solution.md). Documentation
  lives in exactly those two places; process documents point there instead
  of restating SupraOps content.
- Generation module: `src/supra/supraops/generation/` — one generator
  contract, one registry, one runner. `npm run gen:all` regenerates and
  `npm run gen:check` checks exactly the same generator set, compared
  through one end-of-line-normalizing compare so line-ending differences
  never read as drift and content drift still fails closed. Current
  state, never blended with target state (section 1.5): the drift
  mechanism is merged (#8705) and planted-drift proof is local only; the
  ci.yml step is owed as a GUI step, and the proof that closes this gap
  is a planted drift failing in CI. Until that evidence exists, the
  required fast-gates build running the drift check before bundling is
  target state, not proven current state.
- Quality-assurance runner: `scripts/supraops/`, executed as
  `npm run qa:supraops` on every change — modular scripts for generated
  tests, architecture rules, formatting, and unused-code reporting,
  invoked by continuous integration without touching existing workflows
  per lane. Conformance tooling includes structural pattern rules,
  architecture boundary rules, unused-code and duplication reports,
  dependency and version consistency, bundle-size limits, and
  accessibility checks, each mechanical in continuous integration rather
  than optional.
- Technology stack, introduced mechanically with first real usage:
  syntax-tree codemods, structural pattern search, property testing,
  mutation testing, formatter, unused-code reporting, and architecture
  rules. A tool nobody is forced or enabled to run adds no value.

### 12.2 Quality ownership

Quality assurance is split by name, never by implication:

- **SupraIVV** is the independent-verdict function: whether a change is
  proven correct is never the builder's call alone. It verifies
  generated output and selects suites configurably; it is not a second
  generator. Its owner is pending reconciliation, and no verdict owner
  is asserted in this document until that reconciliation lands.
- **CTO** is the single accountable owner of generation platform-wide;
  every lane optimizes the one pipeline in place.
- **CDO** collaborates on data-schema derivation and registry inputs;
  **CISO** collaborates on security proof. Collaborators plug into the
  one pipeline; neither is a co-owner and neither builds a parallel one.
- **SupraOps continuous integration** executes: the quality runner, the
  Policy Gate, the drift gate, and required checks run on every change —
  nobody runs the gates by hand as the proof. Current state: SupraOps QA is
  advisory and red on the archive census; it becomes the required
  fail-closed gate only when green, required, and planted-failure proven.

Generated tests are the routine: contract and property tests generate
from definitions, mirrored suites pair with their families, manual tests
retire title-preserved on generated equivalence, and the manual-test
census only shrinks. No manual pins, no hand-written tests where
generation covers, no manual census. Every change uses or regenerates,
runs SupraOps quality assurance, and fixes violations in code, never in
the gate.

### 12.3 Delivery and merge queue

Delivery relies on mechanisms, not manual coordination. There are no merge
windows: no timed holds, no clear or expiry releases, no parallel
enrollment.

1. Enroll on green. A ready change with required checks green by name is
   enrolled serially by the one enrollment mechanism; the merge queue
   validates the merge-group commit against current main and merges. A
   label alone is not enrollment, and a behind state does not mean not
   queued. Current state: enrollment automation is merged (#8619) but
   auto-enroll proof is still owed on the next clean green labelled PR
   with no click; until that proof exists, enrollment is verified from
   queue state on every change, never assumed from the label.
2. Conflict or red returns to the owning lane. Fix the root cause in
   place, re-green, re-enroll. Other lanes are not held while one change
   is repaired. Fix in place is the rule; a successor vehicle exists only
   when snapshot history is unmergeable, and superseded vehicles close on
   successor proof.
3. Conflicts are prevented by mechanism: one definition generates
   catalogue, census, barrels, API, MCP, tests, and documentation; the
   drift gate fails hand-edits; residency keeps slices file-disjoint. A
   shared-file hand-edit conflict is a generation gap to close, not a
   coordination event.
4. Sole exception: stop-the-line. A main-breaking defect pauses merges
   under a named owner with a corrective change, released on merge proof
   — required checks green on main — never on expiry. A diff-only red is
   that change's fix, not a fleet hold.
5. Existing work finishes before new work; the open-change count is
   driven to zero before new slices start. Superseded work closes only
   on proof, never force-closed.
6. Successor closure is optimized and self-owned: whoever creates the
   successor closes the predecessor himself. The successor declares
   `Supersedes #<old>` per predecessor (same issue reference); on merge
   the closure automation verifies successor-merge-tree absorption of
   every functional file and auto-closes on PASS. Sensitive or obsolete
   evidence still requires different-author approval (approver !=
   proposer); documented order is bundle generates records first,
   different author approves, replay PASS auto-closes. Successor creator
   re-reads stayed-closed after the watchdog; reopened means proof
   failed, never re-close by hand. No collaborator
   verifier wait in the normal path; a mismatch fails closed with the
   unabsorbed delta named, and the successor creator harvests it or
   fixes the declaration. Detail: gitops section 11 and
   anti-work-loss, pointed to in section 20.

### 12.4 Docker live proof and deployment

Deployment is Docker. Merged is not live: after a merge touching
delivery, runtime, or a moved or renamed imported file, live proof is a
Docker build and run of merged main, both images where affected, with
container checks green by name and the ignore file updated in the same
change as any move or rename. Both images install with optional
dependencies included and fail the build if the platform runtime binary
is absent; package installation runs through one resilient pattern with
cache mount, offline preference, fetch retries, and bounded install
retry. Until Docker proof exists the change is reported as merged, not
live. Runtime surfaces are then proven where they live: APIs through the
API explorer, MCP tools through the MCP explorer, experience surfaces
rendered. Proof names exactly what was exercised and what remains owed.

### 12.5 Blueprint absorption — consumption, proof, producer gates, metrics

The chain is definition -> generate -> consume -> prove -> merge ->
observe -> census shrink, with security, monetization, and audit generated
into every stage rather than bolted on. A gate that only detects manual
work is a half mechanism: producers generate the correct artifact and
gates verify it. Nothing downstream hand-authors what an upstream stage
generates; a missing edge is the named mechanism defect to complete in its
owning issue, never a permanent hand-carried boundary.

Definition elements generate, mechanically and only from the one
definition: identity to catalogue, documentation, and pull-request
metadata; operations to API, MCP, client, and contract tests; field
schemas to validation, forms, columns, and picker bindings;
permission/audience/payment to gateway enforcement, audit matrix,
credit-consumption wiring, and persona journeys; surface declarations to
navigation, Ctrl+K, deep links, and generated sections; data declarations
to shapes, canonical picker lists, and seed index; invariants to
contract/property tests, journey specs, and evidence schema; coded errors
to the one envelope, run-record trace, and coded-error metric; relevant
documents to doc-sync and generated pull-request sections.

Consumption is mechanical: a codemod or syntax-tree rewrite moves callers
to the generated client and surface, composition derives from the
definition, and a derived import-graph census proves zero callers of the
hand seam both ways before it archives path-mirrored in the same change.
Residency move-on-touch applies; monetization consumes through the
definition with no bypass for anyone, and coded errors surface verbatim.

Proof journeys generate from definition operations and surfaces into the
one live-proof harness: discovered specs, no hand registry,
duplicate/missing/unclassified fails closed named, selection
all/one/some/related-plus-smoke from quality-gate configuration, additive
evidence JSON, and a missing verdict fails closed. A journey signs in as
the role, proves menus and Ctrl+K, opens the agreed address, fills the
generated form, runs the real operation in the deployed container, and
asserts a nonzero result with delivery, filters, record, and audit — or
the exact coded error verbatim. Silent zero and generic errors fail. A
disallowed direct call is denied and audited; a view filter is never the
gate. Merged is not working until container and browser proof passes.

Producer gates generate pull-request title, body, labels, generation and
doc-sync lines, and SupraOne identification from definition and issue;
Policy Gate verifies, it does not author. Hand prose satisfying a gate is
the retired failure mode. Canonical `npm run preflight` orchestrates
locally; parallel producer scripts converge into it or retire. The
definition validator extends in place — never a second validator — to
sections denominator, generated-versus-custom per section, Ctrl+K
entries, persona/audience, and monetization, with planted
invalid-definition tests failing closed by exact coded error; zero
discovered definitions already fails and stays failing. Validator
completeness is required before generation, not identity/operations only.

Every metric is derived at measurement time from tree, registry, CI, or
run records; no hand list, literal expected count, or hand baseline is a
metric source, and a number that cannot be re-derived is not reported.
Legacy metrics converge to zero: manual test files, hand
seams/doors/clients, direct tool registrations, non-resident files,
archive entries without canonical superseded-by marker or named existing
successor, duplicate archive copies, deprecated-but-live files, and
unmigrated operations. Production metrics converge to 100%: generated and
mapped tests, generated-client consumers, residency, authored consumable
definitions, generation CI coverage, journey coverage and pass rate,
scanned-greater-than-zero proof, coded errors, persona denial proof,
Docker proof coverage, doc-sync completeness, and SupraOne
identification. Generation drift, silent-zero/generic-error journeys,
terminal enrollment failure on pending checks, and monetization bypass
target zero. Each change reports derived base-to-head deltas for metrics
it touches; a wrong-way or unnamed delta fails named.

Mechanical status uses exactly three states: exists-wired (component
invoked by a workflow on the stated trigger), exists-unwired (component
present, no workflow invokes it), and missing (row defines what the
owning issue must build, never a parallel mechanism). Current named
residue from the absorbed blueprint, to re-derive before citing:
`gen:check` exists but its named required CI step and planted-drift CI
proof are owed (#8116); definition-validator completeness is completing
(#8578/#8823); consumption codemod and zero-caller producer are
completing (#8157/#8720); journeys suite, `ci.ivv` selection, and Docker
live-proof leg are completing (#8800/#8549); pull-request metadata
producer is completing under CFO gates; archive-marker/SupraOne census
gate is completing (#8290). Wiring order is that sequence, one issue and
one change at a time, serial queue, census shrink named; a row is done
only when workflow evidence flips it to exists-wired.

Worked acceptance — StockHub: denominator 114/114 section occurrences,
generated-versus-custom named per section, custom only
digest/charts/KPI/diagnostics/monetization presentation, residency in the
experience home, both addresses preserved exactly (`?tab=stock-hub`
untouched, `?tab=stock-screener-v2` additive), menus and Ctrl+K proven,
Run scanned greater than zero or exact coded error, hand client seam
retired only at zero callers with evidence. Acceptance is generated
output plus CI drift-fail plus census delta, serial merge, live proof
owed named; merged is not live and deployment is held.

## 13. Technology matrix

Each definition element, the technologies and capabilities that enable it,
and the mechanical gate that enforces it. Residue means the generator or
gate is named but not yet landed; it is never claimed done.

| Definition element      | Generated surface                                         | Technologies / capabilities                                                                                        | Gate                                                                                                                           | State                                                                                                                                                                                                       |
| ----------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity                | Catalogue entry; canonical API and MCP names              | SupraReg, SupraOne, platform placement                                                                             | (u) manual catalogue rejected; (n) no manual pin; (b) lane label; (c) agent attribution                                        | Partial: aggregator derivation completing                                                                                                                                                                   |
| Operations              | API routes and OpenAPI through the gateway                | One schema, Hono gateway, API explorer                                                                             | (u) manual operation surface rejected; (q) generation declaration; (p) client boundary                                         | Partial: gateway survivor #8778 open/dirty, reconform/green/enroll outstanding; remainder 153 legacy operation-registration files and 170 registerTool sites with family owners in supravia.md family order |
| Operations              | MCP tools; Copilot over protocol only                     | MCP gateway registration                                                                                           | (u); (q); (v) registrar ratchet                                                                                                | Partial: platform-wide generation completing; same #8778 remainder as above                                                                                                                                 |
| Data                    | Schema files, Zod shapes, seeds                           | Drizzle, schema generation, drizzle-zod derivation (target, section 15 residue), capability adapters               | (s) Durable Object ratchet; (n); (o) doc-sync                                                                                  | Partial: definition joining completing                                                                                                                                                                      |
| User interface          | Navigation, routes, Ctrl+K, forms                         | SupraExp consumption, generated navigation, shared primitives                                                      | (p); (u); (o)                                                                                                                  | Partial: screens and forms completing                                                                                                                                                                       |
| Test invariants         | Generated contract and property tests, mirrored suites    | Property testing, test runner, browser tests, mutation testing, independent verdict (owner pending reconciliation) | (r) generated delta; (n); (q)                                                                                                  | In progress: manual retirement per change                                                                                                                                                                   |
| Documentation           | Documentation stubs and indexes                           | Documentation process, doc-sync map                                                                                | (o); (h) process line; (q) decision line; (d) changelog                                                                        | Partial: generation from definitions completing                                                                                                                                                             |
| Catalogue               | Generated catalogue, REST catalogue, navigation catalogue | SupraReg, one pipeline, SupraOps CI                                                                                | (u) reject and census; (n)                                                                                                     | Partial: hand picker data retiring                                                                                                                                                                          |
| Generation itself       | All surfaces, regenerated in CI                           | SupraOps modular scripts and conformance tooling                                                                   | (q); (r); drift gate                                                                                                           | Residue measured: 19 generated operations vs 524 API + 316 MCP unmigrated; full pipeline completion owned, consumed, not duplicated                                                                         |
| Deprecation and archive | Deprecated marker, then path-mirrored archive             | SupraOne proof, caller-rewire codemods                                                                             | (i) no-deletion and archive naming; (j) completeness; (u) census shrink                                                        | Per-surface proof required                                                                                                                                                                                  |
| Delivery                | Merge-queue-only, serial, auto-merge on                   | SupraOps CI, merge queue, Policy Gate                                                                              | (a) linked record; (b); (c); (k) out-of-scope; (l) reuse; (t) root layout; (f) stale base; (e) documentation scope; (m) growth | Enforced; stop-the-line takes precedence                                                                                                                                                                    |

## 14. Mechanical enforcement

Derived censuses compare base and head mechanically. There are no manual
pins, lists, or baselines: a census is generated from the tree, never
hand-maintained, and a census shrink caused by an archive or move is a
generated consequence to verify, not a new pin to maintain. Every change
shrinks a named census or names mechanically-none with a verified reason.

| Surface                            | Manual form                                                  | Generated successor                                               | Census and gate                                        | Exit proof                                                        |
| ---------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------- |
| Catalogue and registry             | Hand operation registry, fake generated definitions          | Catalogue projection of the definition                            | Manual-surface census; check (u) content scan; (q)     | Successor consumed, zero callers both ways, archive path-mirrored |
| API route                          | Hand route, handler, or OpenAPI                              | Gateway registration from definition                              | Manual operation-surface census; (u), (q), drift check | Same proof; consumers migrate in the same change                  |
| MCP tool                           | Hand tool registration, retired registrar families           | Gateway MCP registration                                          | Tool-registration census, shrinking ceiling; (v), (u)  | Same proof; no aliases                                            |
| Client                             | Hand client or copied types                                  | Typed client from definition                                      | Hand client seam census; (p), drift check              | Same proof                                                        |
| User interface                     | Hand form, fields, navigation                                | Generated form, section, navigation, Ctrl+K                       | Manual interface seam census; (u), (q), (o)            | Same proof                                                        |
| Data and validation                | Hand schema duplicating table, hand data-definition language | Table definition plus generated derivation, generated migrations  | Hand-schema census; drift check, (q)                   | Same proof; no rows copied                                        |
| Tests                              | Hand tests, manual pins and lists                            | Generated contract, property, mirrored suites                     | Manual-test census strictly down; (r), (n)             | Title-preserved retirement on equivalence                         |
| Residency                          | Deterministic code in agent or Durable Object, wrong folder  | Capability home behind barrel, gateway consumption                | Residency census and ratchet; (s)                      | Zero callers both ways, archive proof                             |
| Natural-language and command layer | Query routes, legacy command handlers                        | Copilot and MCP through gateway                                   | Layer census; (u), architecture rules                  | Same proof                                                        |
| Security                           | Hand scope lists, per-surface auth wrappers                  | Definition permission enforced by gateway and security capability | Hand security surface census; (u), security proof      | Audit allow and deny proven                                       |
| Documentation                      | Duplicate or stale documents, hand indexes                   | One solution baseline, generated indexes                          | Duplicate-home census; (o), (h), (d)                   | Source archived proof-based, references swept                     |

### 14.1 Manual-surface gate

Check (u) rejects added, renamed, or copied files under `src/` in a
catalogue, catalog, registry, or legacy operation-registration directory, or named with those
suffixes, and content-scans added lines in `src/**` at any path for
net-new hand operation registries: hand operation arrays, MCP-scope
operation entries with input schema and handler, and fake generated
definition projections. Expanding an existing manual file or renaming it
outside that legacy directory still fails; removing such patterns passes.
Exemption is proven, never name-only: generated only with a generated
do-not-edit header, definition only for an exact definition filename or
directory declaring identity, operations, data, interface, and test
markers, or the survivor definition functions used in the same file. The
check is diff-derived with no hand pin or list, derives the existing
manual-surface census at base and head with no stored baseline, and fails
any increase; no second manual operation-surface count duplicates it. Adjacent residue
is named, not duplicated: tool-registration gating, client bundle
boundary, and residency each have their owning mechanism.

### 14.2 Generation declaration

Every change carries a `Generation:` declaration: generated, behavior, or
not-applicable, with no new manual pin or census. On capability code,
behavior or not-applicable also names the residue owner and why generation
does not cover the surface, or check (q) fails. Generated mirrored-test
delta is required where check (r) applies. The declaration is a claim the
gates verify, never a substitute for generation.

### 14.3 Evidence and conformance

- Operation catalogue with operation identity, auth scope, and successor
  listing for renames.
- Runtime evidence that every registered route answers; a documented but
  unreachable operation is a defect.
- Contract verdicts recorded per release; generated catalogue and client
  drift-checked in continuous integration; contract tests for every
  cross-capability surface, both surfaces as consumers.
- Planted guard proof: bypass cases fail named, conforming cases pass.
  A mechanism is tested against its own and collaborators' failing cases
  before it is called done.
- Waivers require owner, reason, compensating control, and expiry;
  expired waivers block the affected change. A surface without a
  definition or gate is a named gap, never conformance.

## 15. Foundations and named gaps

The foundations that make conformance the easy path, their current state,
and the census each one shrinks. Mechanisms land serially; dependents
rebase onto the landed mechanism rather than building around it.

| Foundation                                   | State                                                                                                                                                                                                                       | Owner                                                                                                              | Owning issue                               | Derived before-count (source, ref, date)                                     | Census shrink                      |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ | ---------------------------------------------------------------------------- | ---------------------------------- |
| Gate and right path                          | Gate rejects; scaffolding makes the conforming path easier                                                                                                                                                                  | CFO lane                                                                                                           | #8743 (merged via #8749)                   | Unmeasured residue — measuring issue #8116                                   | Manual surface down                |
| One definition                               | Identity, data, interface, and test fields joining                                                                                                                                                                          | CTO                                                                                                                | #8578                                      | Unmeasured residue — measuring issue #8116                                   | Hand definition down               |
| One generator in CI                          | 19 generated operations vs 524 API + 316 MCP unmigrated; drift mechanism merged (#8705), planted-drift proof local only, ci.yml GUI step owed                                                                               | CTO with CDO and CISO                                                                                              | #8116                                      | 19 generated vs 524 API + 316 MCP unmigrated (generation census, 2026-12-25) | Manual generated edits down        |
| Gateway                                      | Survivor #8778 open/dirty, reconform/green/enroll outstanding; remainder 153 legacy operation-registration files and 170 registerTool sites, family owners in supravia.md order                                             | CFO with CBO singularity, CTO review                                                                               | #8769                                      | 153 legacy files, 170 registerTool sites (#8778 census, 2026-12-26)          | Hand-built operation surface down  |
| Capability residency                         | Homes exist; ratchet check (w) landed #8716 via #8815 merged: derived census, per-family never up, strict shrink on capability-code changes; Docker/live proof owed, production deploy held                                 | COO                                                                                                                | #8716 (closed completed), parent #8117     | 1872 outside-home total at #8815 base/head; manual tests 2397 -> 2396        | Code outside home down             |
| Data derivation                              | Table definition authored once (#8695); full drizzle-zod derivation is directed target, named residue per table until CI-proven                                                                                             | CTO with CDO and CIO                                                                                               | #8695                                      | Unmeasured residue — measuring issue #8116                                   | Hand validation down               |
| Configuration                                | Externalized configuration; effective-value view completing; owner named in catalogue row                                                                                                                                   | SupraSet owner, COO consumer                                                                                       | Unmeasured residue — measuring issue #8116 | Unmeasured residue — measuring issue #8116                                   | Scattered configuration down       |
| Verification selection                       | Generated mirrored tests gated; configurable selection completing; verdict owner pending reconciliation                                                                                                                     | CTO, CISO security-proof collaborator                                                                              | #8714                                      | Manual tests 2716 vs generated 37 (census, 2026-12-25)                       | Manual test down                   |
| Catalogue registration                       | Marker-only entries retiring; real registration and consumption completing                                                                                                                                                  | CTO with CDO                                                                                                       | #7677                                      | Unmeasured residue — measuring issue #8116                                   | Marker-only entry down             |
| Archive proof                                | Proof process landed; automated proof and closure completing                                                                                                                                                                | CFO owns proof mechanism/automation, CLO owns closure verdict and record, successor creator closes own predecessor | Unmeasured residue — measuring issue #8116 | Archive 609 entries, machine superseded-by 102/609 (duty census, 2026-12-26) | Unproven archive down              |
| Documentation sync                           | Baseline and doc-sync landed; generation completing                                                                                                                                                                         | COO with CFO, every change                                                                                         | #8685                                      | Unmeasured residue — measuring issue #8116                                   | Stale and duplicate document down  |
| Definition validator                         | Landed, fail-closed in SupraOps QA CI; section/denominator completeness gap count unmeasured — denominator named before it is claimed completing                                                                            | CTO with CPO                                                                                                       | #8823                                      | Unmeasured residue — measuring issue #8823                                   | Invalid or missing definition down |
| Standards residue                            | Verified main fact only: application-integration-standard is archived on main and its standards-index pointer is removed in this change, no second normative home; residue ownership beyond that record is not settled here | Standards index correction in this change                                                                          | #8838                                      | 1 broken pointer before, 0 in docs/architecture/standards/index.md after     | Broken pointer down                |
| Consumption codemod and zero-caller producer | Generated client exists; caller rewiring and derived zero-caller census completing                                                                                                                                          | CTO with CPO                                                                                                       | #8157                                      | Unmeasured residue — measuring issue #8157                                   | Hand seam caller down              |
| Proof journeys and Docker leg                | Harness exists-unwired as named journey gate; journeys suite, selection, and Docker leg completing                                                                                                                          | CPO builds, COO Docker, verdict owner pending reconciliation                                                       | #8800                                      | Unmeasured residue — measuring issue #8800                                   | Unproven surface down              |
| Producer pull-request metadata               | Policy Gate verifies; metadata producer completing, hand prose retired as failure mode                                                                                                                                      | CFO                                                                                                                | #8743                                      | Unmeasured residue — measuring issue #8116                                   | Hand metadata down                 |
| Archive-marker census gate                   | Archive proof process landed; in-repo marker/successor census gate completing                                                                                                                                               | Programme owners, CFO gate                                                                                         | #8290                                      | Archive 609 entries, machine superseded-by 102/609 (duty census, 2026-12-26) | Unmarked archive down              |
| Surface residue: UX                          | Residue — generated form/nav/Ctrl+K completing, hand seam retiring at zero callers                                                                                                                                          | CPO with CTO                                                                                                       | #8720                                      | Unmeasured residue — measuring issue #8720                                   | Hand UX seam down                  |
| Surface residue: API                         | Residue — 524 API operations unmigrated                                                                                                                                                                                     | CTO, family owners                                                                                                 | #8116                                      | 524 unmigrated (generation census, 2026-12-25)                               | Hand API surface down              |
| Surface residue: MCP                         | Residue — 316 MCP operations unmigrated                                                                                                                                                                                     | CTO, family owners                                                                                                 | #8116                                      | 316 unmigrated (generation census, 2026-12-25)                               | Hand MCP surface down              |
| Surface residue: Copilot                     | Residue — protocol-only consumption completing, no direct service call                                                                                                                                                      | CAIO with CTO                                                                                                      | #8721                                      | Unmeasured residue — measuring issue #8721                                   | Direct-call surface down           |
| Surface residue: Autopilot                   | Residue — protocol-only consumption completing                                                                                                                                                                              | CAIO with CTO                                                                                                      | #8721                                      | Unmeasured residue — measuring issue #8721                                   | Direct-call surface down           |
| Surface residue: user services               | Residue — generated per-audience service surface not proven                                                                                                                                                                 | CTO                                                                                                                | #8116                                      | Unmeasured residue — measuring issue #8116                                   | Hand service wrapper down          |
| Surface residue: developer services          | Residue — generated per-audience service surface not proven                                                                                                                                                                 | CTO                                                                                                                | #8116                                      | Unmeasured residue — measuring issue #8116                                   | Hand service wrapper down          |
| Surface residue: CLI                         | Residue — generated commands not proven                                                                                                                                                                                     | CTO                                                                                                                | #8116                                      | Unmeasured residue — measuring issue #8116                                   | Hand command layer down            |
| Surface residue: SDK/client libraries        | Residue — generated client consumption completing, hand seam at zero callers only                                                                                                                                           | CTO with CPO                                                                                                       | #8157                                      | Unmeasured residue — measuring issue #8157                                   | Hand client down                   |
| Surface residue: webhooks/events             | Residue — generated webhook/event schemas not proven                                                                                                                                                                        | CTO                                                                                                                | #8116                                      | Unmeasured residue — measuring issue #8116                                   | Hand dispatch down                 |
| Surface residue: scheduled jobs              | Residue — SupraTik registration from definition completing                                                                                                                                                                  | COO with CTO                                                                                                       | #8117                                      | Unmeasured residue — measuring issue #8117                                   | Hand cron list down                |
| Surface residue: notifications/delivery      | Residue — generated notification/delivery surfaces not proven                                                                                                                                                               | CTO                                                                                                                | #8116                                      | Unmeasured residue — measuring issue #8116                                   | Hand send dispatch down            |
| Surface residue: docs/Scalar                 | Residue — generated docs/indexes completing; Scalar live try-it owed, merged is not live                                                                                                                                    | CTO with COO                                                                                                       | #8718                                      | Unmeasured residue — measuring issue #8718                                   | Hand API docs down                 |
| Surface residue: admin/operator console      | Residue — generated console sections not proven                                                                                                                                                                             | CPO with CTO                                                                                                       | #8720                                      | Unmeasured residue — measuring issue #8720                                   | Hand admin panel down              |

A row with no owning issue or no derived before-count is unmeasured
residue, named as such with the measuring issue; it is never claimed as
falling. Before-counts are derived snapshots at the named ref from the
named census source, not hand pins: the gate derives the current count
at base and head on every change, and the delta against the snapshot is
the proof.

## 16. The sequence — every change

Follow the stages in order. A stage is done only when its output and
proof exist; a failed gate stops the change at that stage, named, and
is fixed in code or definition — never by weakening the gate, never by
manual review alone. Commands run from the repository root on the exact
head being delivered.

| #   | Stage                                                 | Input                                             | Output                                                                                                                                                                                                                                                                                                                                                                                            | Owner / collaborator                                                                          | Command / proof                                                                                                                                              | Fail-closed rule                                                                             |
| --- | ----------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| 0   | Intent and issue                                      | Owner direction or verified gap                   | Real sub-issue under the owning programme, sized, sequenced, acceptance named, goal cascade recorded (section 1.1.2) with conformance or time-boxed dispensation (1.1.3); announced in the fleet channel                                                                                                                                                                                                                                                                                     | CTO owns programme; collaborator claims slice                                                 | Issue parent verified; existing work searched by concept first                                                                                               | No standalone issue; no duplicate; no build from chat alone                                  |
| 1   | Regression, fleet, existing mechanism first           | Issue                                             | Regression checked with root cause; one existing home and owning lane named per mechanism                                                                                                                                                                                                                                                                                                         | Slice owner; CTO reviews mechanism choice                                                     | Latest main read; code and issues checked before claims                                                                                                      | Authorization to fix a gap is not authorization to invent its mechanism                      |
| 2   | Capability home, one responsibility, frameworks first | Named home                                        | Code planned once in its capability home behind one barrel; adopt-or-not-applicable recorded for framework built-ins                                                                                                                                                                                                                                                                              | Capability owner builds; CTO reviews boundaries                                               | Residency census derived, never up                                                                                                                           | No parallel capability, registry, gateway, or document                                       |
| 3   | Define once                                           | Intent, data, surfaces                            | One definition in the capability home: identity, operations, data, interface, test invariants (section 5)                                                                                                                                                                                                                                                                                         | CTO ensures definition exists; collaborator authors content                                   | `npm run validate:definitions` green including sections/denominator completeness, coded errors zero                                                          | Missing/invalid definition blocks generation and merge; zero definitions fails               |
| 4   | Never hand-build what generation owns                 | Valid definition, business service, data adapters | Only authored intent, custom logic, custom presentation                                                                                                                                                                                                                                                                                                                                           | Collaborator builds; CTO helps and reviews                                                    | Manual-surface census derived at base and head                                                                                                               | Added manual catalogue/registry/operation-surface/client/form/test fails by name             |
| 5   | CI generates every surface                            | Definition                                        | `gen:all` output committed with the definition: UX, API, MCP, Copilot and Autopilot consumption over MCP protocol, user services, developer services, CLI, SDK/client libraries, webhooks/events, scheduled jobs, notifications/delivery, docs/Scalar, admin/operator console, catalogue, tests — each either generated with proof or named residue in section 15 with completing owner and issue | CTO owns pipeline; CDO/CISO/CPO plug in completing gaps                                       | `npm run gen:all` then `npm run gen:check` green with census before/after delta; drift fails CI before bundling                                              | Hand-edited generated artifact fails; unlanded generator is named residue, never a hand file |
| 6   | One gateway                                           | Generated operations                              | Registered once through `registerApiOperations`/`registerMcpOperations`; consumers migrated same change                                                                                                                                                                                                                                                                                           | SupraVia CTO-owned; gateway collaborators build                                               | Authenticated API and MCP dispatch proof; audit allow and deny                                                                                               | No hand-built operation surface, alias, bridge, direct service call, or in-process MCP       |
| 7   | Data and config                                       | Table and configuration definitions               | Authored table definition, generated migrations and derivation, externalized config with effective-value view                                                                                                                                                                                                                                                                                     | Capability owner; CDO/CIO collaborate                                                         | Schema generation check; no hand validation duplicating table                                                                                                | No hard-coded constant, copied rows, or cross-capability table access                        |
| 8   | Generated tests, manual retirement, census shrink     | Test invariants                                   | Generated contract/property/mirrored suites; manual tests retire title-preserved on equivalence                                                                                                                                                                                                                                                                                                   | Builder generates; independent verdict (owner pending reconciliation); CISO security proof    | `npm run qa:supraops`; affected tests; planted bypass fails named                                                                                            | No manual pin/census; census increase fails; fix code, never gate                            |
| 9   | Documentation minimum plus relevant                   | Change                                            | Capability doc, SupraWay doc, plan, solution doc minimum — never a cap — plus every other relevant document, same change; ADR for decisions                                                                                                                                                                                                                                                       | Slice owner; document owners review                                                           | Doc-sync gate green; `Relevant documents:` names only documents in the diff                                                                                  | Mapped code without mapped document fails named                                              |
| 10  | Proof before merge, live proof after                  | Exact head on latest main                         | Preflight green, required checks green by name, serial enrollment, merge through queue only; then Docker proof and live end-to-end proof (1.1.6) and completion report with value-stream delta (1.1.4) and no-increase counts (1.1.5)                                                                                                                                                                                                                                                         | Builder delivers; CTO reviews conformance; independent verdict (owner pending reconciliation) | `npm run preflight -- --pr <number>`; queue state read, label is not enrollment; post-merge main tree verified                                               | Never merge red, dirty, or unenrolled; merged is not live; live proof owed is named          |
| 11  | Closure and archive                                   | Merged successor or retired surface               | Successor creator closes predecessor himself on absorption proof; deprecated surface archives path-mirrored on zero-caller evidence                                                                                                                                                                                                                                                               | Successor creator; CTO owns mechanism                                                         | Closure bundle generated, different-author approval for sensitive/obsolete evidence, replay PASS, stayed-closed re-read after watchdog; archive census delta | Unabsorbed delta fails closed; label is a claim, never proof; nothing deletes outright       |

Refactor, move, and split on touch: gate findings in touched code are
fixed in the code, never by changing the gate or seeking a moved-code
allowance. Scope is never reduced to make a change mergeable, and filing
residue never substitutes for completing the slice. Publish early as a
draft, fix in place on the same change, reconform when main moves; a
green tied to an old base verifies nothing.

## 17. Migration, deprecation, and archive

Migration proceeds family by family. Consumers migrate in the same change
as the rename or replacement; names, paths, scopes, human-approval
behaviour, and business behaviour are preserved unless the definition
itself changes them deliberately. Deprecated code is never deleted. The
standard exit, on proof:

1. Named successor proven better-or-equivalent and consumed.
2. Zero callers proven both ways.
3. Evidence record written.
4. Rename to the deprecated form with a superseded-by marker.
5. Move to the repository archive, path mirrored.
6. The successor creator closes the predecessor himself on absorption
   proof against the successor merge tree; unabsorbed delta fails closed
   and is harvested, never evidenced away. No collaborator verifier wait
   in the normal path. Archive applies only to
   redundant/duplicate/parallel capability on evidence; unique code
   moves to its one home, never archives.
7. Closure is re-read and stays closed; an unabsorbed delta fails
   closed with the delta named, and the successor creator harvests it or
   fixes the declaration.
8. The archive census delta is derived base-vs-head and reported with
   the change; grandfathered or deferred items count as remaining gaps,
   never as done.

A deprecated label is a claim, never proof. Agents call capability
services over protocol surfaces; deterministic work never runs in an
agent. Overlapping documents follow the same lifecycle: substance
consolidates into the one successor, references sweep to zero stale
pointers, and the source archives path-mirrored. The development-process
document, the full-stack generation standard substance, and the
application-integration standard substance, and the
blueprint-consumption-proof lifecycle substance consolidate into this
solution; no duplicate normative home remains. For that blueprint source
specifically: absorption is sections 12.5, 15, and 16; live references
repoint to this document; archive to
`archive/docs/architecture/blueprints/blueprint-consumption-proof.deprecated.md`
only with this absorption and zero live references proven in the diff,
and the structured archival record in the pull-request body names this document as successor with
equivalence, consumed, zero-caller, data, survivor, identical-copy,
rollback, who/why, observation-window, and docs evidence. Naming standards are not
consolidated: they remain standards, linked and applicable. Capability
and SupraWay documents with outdated content are updated in place by
their owners on touch, never absorbed.

## 18. Ownership

- **CTO** owns generation, definition alignment, gateway design review,
  and the SupraOps allocation; the pipeline collaborator builds into the
  one pipeline and collaborators plug components in. No parallel
  generator, gateway, definition, or gate.
- **CFO** owns the finance hub capabilities, the gateway mechanism build,
  and gate conformance for manual surfaces; payment definitions harvest
  into generated gateway definitions, never hand-built operation surfaces.
- **CBO** owns gateway singularity coordination and the
  tool-registration ratchet.
- **CISO** is the security-proof collaborator. The SupraIVV verdict
  owner is pending reconciliation; no verdict owner is asserted here,
  and sections 9, 14, and 18 are not represented as CISO-reviewed.
- **CEO** is the sole maker of Supra catalogue changes and owns the
  standards index; other lanes link Supra documents, they do not edit
  them in parallel.
- **COO** owns SupraTik and consumes and migrates: operations onto the one
  definition, residency and census ratchets in the one Policy Gate, live
  proof. COO does not invent another mechanism.
- **CDO** owns naming-standard content and pipeline collaboration;
  **CPO** owns generated experience consumption; **CAIO** owns agentic
  consumption and manual-dispatch retirement; **CIO** owns owned-table
  schema slices; **CLO** owns proof-based closure and privacy and
  regulatory standards.

Ownership is verified before it is asserted, owner is distinguished from
optimizer, and a wrong claim is retracted in the same channel at once.

Core leads (lead builds/coordinates the workstream; collaborators plug in;
CTO owns generation and reviews conformance): definition/pipeline CTO with
CDO/CISO/CPO; gateway CFO build lead, CBO singularity, CLO harvest; UI/
consumption CPO; data/schema CDO with CIO; security/catalogue CISO with
CDO; dispatch/Copilot CAIO; ops/enrollment/SupraTik COO; SupraOne/proof
CBO; SupraIVV verdict pending owner reconciliation (CISO security proof,
CEO catalogue/standards verify-only). Existing fleet work is incorporated,
never duplicated or reassigned silently; the plan census names issue/PR/
files/status per lane.

Daily-duty model: rotating lead → co-lead 1 → co-lead 2 chain
(`docs/supra/supraone.md` §5, roster source to re-verify each duty day).
There is no blanket standing takeover whenever CTO is away or out of quota
unless Venus approves that new commitment. Rostered co-leads act on their
rostered chain days when the lead proof is absent; workstream collaborator
acceptance is separate and bounded to its slice. No blanket co-lead coverage
is claimed for CISO, CIO, CAIO, or CBO. Handover state
source: this solution, the plan, owning issue/PR, and #agentic-org. Co-lead
authority: generate/post duty proof, coordinate named slices, review
conformance, enroll only required-green serial work, close own superseded
work on proof; no scope/ownership decisions, no merging another lane's work
unbidden, no weakening gates. Return handover: post state, decisions taken,
open blockers, and next slice in #agentic-org and on the owning issue when
CTO returns. Fully-generative plan coordination/implementation follow-through is a task on the existing rotating duty roster, not a new roster or blanket takeover: rostered lead checks plan slice state, co-leads act only in chain when lead proof absent, handoff on owning issue + #agentic-org, authority limits above, quota/away handled by rostered chain. Roster home: `docs/supra/supraone.md` §5 with operating-plan
pointer; scheduled-job changes only on owner approval of the exact change
under #8292.

The owner is never the bottleneck. For every programme the owner states
exactly what must be done — slice, file boundaries, sequence,
acceptance, and proof — through all three feedback channels: the fleet
Slack channel for direction and sequence, the Muse Network for direct
collaborator tasks, and GitHub issue/PR comments as the permanent
record. Collaborators build and complete; the owner helps, unblocks,
and reviews conformance promptly. A collaborator who is waiting on the
owner names the exact decision or review owed; silence is never
acceptance, and a chat plan is never distribution — distribution is
filed slices, asked fleet, and evidenced acceptance. Review ownership
for this document: CTO sections 1-2, 5, 8, 12, 16, 18; CPO section 10
and StockHub consumption; CDO sections 6-7; CISO security proof (sections 9, 14, 18 not CISO-reviewed);
CFO sections 12-13; COO sections 15, 17; CLO closure in sections 12, 17.

## 19. Optimization loop

The baseline optimizes itself. Daily, failures are named by class with
root cause and a mechanism fix made or filed the same day; improvement
work is filed only for verified gaps under owned capability programs and
worked only on approval. Mechanically generated proof — gate results,
census deltas, dispositions, archive-review convergence — replaces
commentary. When a fix keeps failing, analysis stops and the code is
traced call by call. Every optimization lands in the one mechanism,
document, or definition it improves, in the same change as the proving
code or gate, and this solution is updated wherever the optimization
changes the baseline. The loop is never forked into a lane-local variant.

## 20. References

### 20.1 Architecture Decision Records

Decisions governing this solution are recorded as ADRs and linked here.
A new decision lands as an ADR in its domain folder in the same change
that implements it, and this section gains its link in that change.

- [Platform ADR — one SupraHub solution baseline, generated surfaces, and SupraOps delivery](../adr/platform/0048-one-suprahub-solution-baseline.md)
- [Platform ADR 0043 — portable core, thin platform shell](../adr/platform/0043-portable-core-wasm-target.md)
- [Platform ADR 0046 — portability, no platform dependency except open kits](../adr/platform/0046-portability-local-first.md)
- [Data ADR 0044 — database-authoritative deterministic work](../adr/data/0044-d1-authoritative-deterministic-work.md)
- [Data ADR 0047 — one seeding place](../adr/data/0047-one-seeding-place.md)
- [Scheduling ADR 0042 — one scheduler](../adr/scheduling/0042-supratik-one-scheduler.md)
- [Security ADR 0012 — MCP tool permissions](../adr/security/0012-mcp-tool-permissions.md)
- [ADR index](../adr/index.md) — per-domain filing rule and full listing.

### 20.2 Governing documents

| Document                                                                      | Owns                                                                                                          |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| [`AGENTS.md`](../../../AGENTS.md)                                             | Entry point and orientation; points to the master index                                                       |
| [`process-index.md`](../../agents/process-index.md)                           | Master index of process documentation                                                                         |
| [`suprahub.md`](../../supra/suprahub.md)                                      | Hubs, capabilities, owners, composition, placement                                                            |
| [`suprapod.md`](../../supra/suprapod.md)                                      | Base platform every capability builds on                                                                      |
| [`supraops.md`](../../supra/supraops.md)                                      | Delivery automation, generation pipeline, quality ownership, merge queue, Docker proof                        |
| [`supravia.md`](../../supra/supravia.md)                                      | Integration capability and gateway consumption                                                                |
| [`supraone.md`](../../supra/supraone.md)                                      | One implementation: reuse proof, survivor, deprecate and archive on evidence                                  |
| [`supraway.md`](../../supra/supraway.md)                                      | Operating-pattern catalogue and per-capability ways                                                           |
| [`standards.md`](../standards/standards.md)                                   | Aspect standards catalogue, including naming standards                                                        |
| [`gitops.md`](../../agents/gitops.md)                                         | Delivery only: records, branches, changes, continuous integration, Policy Gate, merge queue, superseded proof |
| [`documentation/index.md`](../../documentation/index.md)                      | Documentation lifecycle, templates, impact and synchronization                                                |
| [`documentation-promotion.md`](../../agents/documentation-promotion.md)       | Same-day promotion and the documentation minimum                                                              |
| [`deprecation-process.md`](../../agents/deprecation-process.md)               | Deprecate and archive only on proven successor, zero callers, evidence                                        |
| [`quality-assurance-standard.md`](../standards/quality-assurance-standard.md) | Test levels, classification, generated and mirrored tests                                                     |
| [`supraivv-solution.md`](supraivv-solution.md)                                | Surface testing map and live proof                                                                            |
| [`machinery-reference.md`](../domains/cicd/machinery-reference.md)            | Generation drift, gates, continuous-integration machinery, Docker proof                                       |
| [`engineering-process.md`](../../agents/engineering-process.md)               | Test-driven development, reuse, derived invariants and censuses                                               |
| [`regression-discipline.md`](../../agents/regression-discipline.md)           | Regression check first, root cause and fix as first priority                                                  |
| [`repository-reconnaissance.md`](../../agents/repository-reconnaissance.md)   | Verify state across references before claiming absence or completion                                          |
| [`skills.md`](../../agents/skills.md)                                         | Skill router: which document owns each task                                                                   |
| [`document-index.md`](../../agents/document-index.md)                         | Generated document indexes; unindexed is a governance failure                                                 |
| [`anti-work-loss.md`](../../agents/anti-work-loss.md)                         | Superseded work closes only on successor proof                                                                |

Per-capability documents follow the minimum in section 16: capability
document, SupraWay document, capability plan, and capability solution
document, created from the documentation templates and updated in the
slice that touches the capability.

Unique URL rule: every menu/submenu/tab/subtab/action has one canonical URL from nav-config.json; aliases carry nav=<parent:id>; Ctrl+K ?tab=chat&palette=open; credits ?tab=checkout&checkoutTab=topup; subscription ?tab=checkout&checkoutTab=subscriptions. Census scripts/ci/unique-url-census.mjs.

Unique URLs are generated platform-wide from the one nav definition (`nav-config.json`) by `generate-deep-link-catalog.mjs`: every menu/sub-menu/tab/sub-tab/action gets a canonical `nav=`/`action=` URL, destination aliases are named in `GENERATED_NAV_ALIASES`, duplicate canonical URLs fail generation, and `gen:check` drift-fails. Hand-written URLs are not a source of truth.

## DB evolution — complete, tool-based (#8399)

Persistent DB, evolving forever, never recreated, never journal-mismatch fatal.
Schema changes only via `drizzle-kit generate` (expand-contract: add nullable/backfill in seeding/contract later; merged migrations immutable, hash-verified). Apply only via `drizzle-kit migrate`. No hand SQL, no custom migration engine, no comment-only migrations (drizzle-kit exits 1 on zero statements — RCA of the Dec 26 Docker fatal, 0012).
Mechanism `scripts/data/apply-baseline.mjs` + `config/db-evolution.json`: backup (VACUUM INTO + integrity_check) before migrate, restore = rollback on any failure; empty/short journal with existing tables recovers by schema-fingerprint equality against a tool-built reference DB and adopts the tool journal, else `DB_EVOLUTION_SCHEMA_DIVERGED` naming differing objects; valid prefix journal resumes upgrade. Exact coded errors: DB_EVOLUTION_MIGRATE_FAILED / _SCHEMA_DIVERGED / _JOURNAL_MISMATCH / _MIGRATION_IMMUTABLE_VIOLATION / _BACKUP_FAILED / _RESTORE_FAILED.
CI proof every PR (`qa:db-evolution` in SupraOps QA): clean install, upgrade from old journal, partial-failure empty-journal recovery, planted divergence fails coded, backup/restore fingerprint equal.
Baseline squash (#8399): 24 pre-baseline migrations folded mechanically in journal order into one baseline `20261226214246_baseline_8399.sql`, zero old migration/snapshot files; journal+snapshot drizzle-kit generated (schema-only generated baseline dropped 10 tables, 259 vs 249, rejected). Clean fingerprint equals pre-squash; existing DB upgrade adopts baseline journal by fingerprint equality, data preserved; future `drizzle-kit generate` reports no schema changes.
Architectural enforcement (#8399): ast-grep rules `config/rules/qa/no-comment-only-migration.yml` (anchored full-text regex; ast-grep has no SQL grammar, `.sql` mapped in `config/sgconfig.yml` only as root container), `no-hand-ddl{,-js}`, `no-migration-sql-import`, `no-drizzle-kit-import{,-js}` — planted violations fail, real tree passes; one named legacy exception (#8485 lift) shrink-on-retirement. dependency-cruiser `only-db-evolution-drizzle-kit` + `no-hand-migration-imports` (only generated `migrations/index.ts` imports migration SQL/journal). fast-check property test `db-evolution-migrations.property` proves every journal prefix non-empty/sequential/unique and journal exactly covers SQL files. Full CFO QA stack proof: spectral, syncpack, size-limit, stryker, knip, jscpd, prettier, fast-check, ast-grep, dependency-cruiser.

## Baseline idempotence (#8399)

Design: the baseline is the final schema, safe to apply repeatedly; execution mechanism in `docs/supra/supraops.md` (Baseline idempotence).

## QA stack unmasked (#8109)

No QA command masks failure (`|| true` is banned in `qa:*` scripts).
Spectral lints the generated OpenAPI document
(`src/generated/openapi/platformV2.json`, emitted by the one operations
generator and drift-checked by `gen:check`) at error severity;
warnings are named residue shrinking as definitions complete.
Size-limit (`@size-limit/file`) measures the built `dist/assets/*.js`
brotlied against the 5 MB limit; missing dist fails coded
`QA_SIZE_DIST_MISSING`. Stryker mutation runs scoped to the dedicated
test files for its mutate target with related mode; the dry-run must
pass and the break threshold is enforced. The one canonical preflight
(`npm run preflight`) runs spectral, size and mutation after the
build, and SupraOps QA CI runs the same gates, so green means the
stack ran. Knip (report artifact) and jscpd (threshold 100) remain
named shrink-only residue, not gates.
