# SupraKit — The Platform Foundation Kit

## Document control

| Field | Value |
|---|---|
| Version | 1.11.0 |
| Date | 2026-12-31 |
| Status | v1.11.0 — fleet feedback, governance pointer, census denominator rule (§10), docs-only, serial after #9168; consumed #9172/#9170 generator-extraction subset (14/25, catalogue projection) named, residue 11 entrypoints/doors alias/handDoor 134 (OI-041) |
| Owner | CTO-mbshr |
| Home | `docs/supra/suprakit.md` |
| Versioning | Semantic Versioning (SemVer): MAJOR breaking, MINOR additive, PATCH correction |
| Documentation standard | SupraRef landing in progress — CLO-arsi lands `docs/supra/supraref.md` after #9053 merges, OrgHub/CEO owns, CLO integrates CTO documentation rules (OI-007); until landed this package follows the directed rules and does not cite SupraRef as existing on main |
| Solution | `docs/architecture/solution/suprakit-solution.md` |
| Plan | `docs/plans/suprakit/suprakit-plan.md` |
| SupraWay | `docs/supra/supraways/suprakit-supraway.md` |
| Definition standard | `docs/architecture/standards/capability-definition-standard.md` (the one normative home; this document points, never restates) |
| Parent programme | Generation programme #8116; enhancement issue #8883 |



## 1. Purpose

### 1.1 Problem

Every capability and plug-in must plug into SupraHub the same way: one
definition, generated surfaces, registry discovery, conformance proof.
Today that contract surface is implicit — spread across the solution
document, generator code, and convention. Implicit contracts are where
hand-built seams, second schemas, deep imports, and per-surface dispatch
entries enter. Each one raises the cost, time, and risk of the next
capability.

### 1.2 Purpose statement

SupraKit is its own thing: the foundation layer of SupraHub. The entire
platform, all of its sub-platforms/hubs, all of its capabilities, and
all of its products are built leveraging SupraKit. It is the explicit,
versioned plug-in contract — creator, generator, validator, operator,
and consumer interfaces — plus the conformance kit that proves every
consumer plugged in correctly.

### 1.3 Foundation position — agnostic by construction

1. **Hub-agnostic:** SecHub, InvestHub, ExperienceHub, TechHub, and any
   future hub are built leveraging SupraKit; none of them is in
   SupraKit. A hub is composition and configuration over the kit, never
   a fork of it. Hub identity in a definition is metadata, not coupling.
2. **Capability- and product-agnostic:** no capability, product,
   strategy, broker, or domain concept exists in the SupraKit core.
   Domain concepts live in definitions and custom services built on
   the kit.
3. **Technology-agnostic core:** the core depends on no framework, ORM,
   runtime, or vendor technology (§6). Hono, Drizzle, and every other
   technology are replaceable bindings, not foundations.
4. **Everything leverages the kit:** platform capabilities themselves
   (registry, gateway, generation execution, experience, configuration)
   are built leveraging SupraKit contracts like any other capability —
   dogfooding is structural, not optional.

### 1.4 Agentic-first goal — for SupraKit and every capability

1. **The platform is agentic-first; SupraKit is agentic-first.** This is a
   goal for the entire platform and every capability, and for SupraKit
   especially: the kit must let us build **both agentic and deterministic
   capabilities** from the same one definition, with the same conformance
   proof.
2. **Agents consume MCPs through the built-in MCP client.** Agent
   consumption is not an add-on surface: the built-in MCP client contract
   (solution §1.4) is part of the consumer interface from the first slice,
   discovering tools from SupraReg, calling through the one gateway with
   verified caller context, definition-declared scopes, human approval,
   limits, audit, and coded errors.
3. **Deterministic core now, agentic-first always.** We are building the
   deterministic core now because agentic capability must stand on
   deterministic, replayable operations. That sequence does not change the
   goal: every deterministic capability is declared agent-consumable
   (MCP tools generated, annotations, approval, limits) even before an
   agent consumes it, so no capability needs rework to become agentic.
4. **No agent-only back door, no deterministic-only dead end.** Agentic and
   deterministic capabilities share definition, gateway, registry,
   validator, and operator contracts. An agent never bypasses permission,
   approval, entitlement, or audit; a deterministic operation never hides
   from agent discovery.

## 2. What SupraKit produces

### 2.1 The artifact

A versioned foundation in two layers (package names proposed, to be
confirmed by owner decision), built with the P1–P10 generation pipeline
core:

**Layer 1 — Core** (`@suprahub/suprakit`): technology-independent
contracts with minimal dependencies (§6.2), containing exactly:

1. **Definition contract** — the capability-definition schema and its
   types, consumed from the one standard; SupraKit carries the executable
   form, the standard carries the normative rules.
2. **Creator interface** — typed builder and scaffolding by which a
   definition comes to exist (solution §3.1).
3. **Generator interface** — the plug-in contract every generator module
   implements (solution §3.2).
4. **Validator interface** — definition validation, conformance census,
   and proof harness (solution §3.3).
5. **Operator interface** — registration, lifecycle, effective
   configuration, health, and proof-state contracts (solution §3.4).
6. **Consumer interface** — generated typed client and surface contracts
   (solution §3.5).
7. **Service/port/adapter contracts** — where custom business logic plugs
   in behind declared ports.
8. **SupraReg consumption contract** — registry/catalogue read through one
   contract, never deep imports.
9. **Generated test/proof harness** — contract and property tests a
   plug-in runs before merge.
10. **Built-in MCP client contract** — agent consumption of generated MCP
    tools through the one gateway (solution §1.4), with discovery, scopes,
    approval, limits, streaming, and audit declared in the definition.
11. **Technology Compatibility Kit (TCK)** — the conformance suite every
    technology binding must pass before it may be registered (§6.3).

**Layer 2 — Technology bindings** (separate packages, e.g.
`@suprahub/suprakit-binding-<technology>`): adapter/provider plug-ins
implementing core contracts on a specific technology — HTTP framework
binding, data/ORM binding, MCP serving binding, client binding, UI
binding, identity binding. Bindings depend on the core; the core never
depends on a binding. Multiple bindings for one concern may coexist
during migration; exactly one is selected per deployment by
configuration, never by code change in capabilities.

### 2.2 What SupraKit does not produce

1. No second definition, schema, registry, gateway, or dispatch path.
2. No command intermediary/system, hand command registry, or business
   command layer.
3. No separate admin capability/console, hand panel, or privileged back
   door.
4. No public packaging, multi-language SDKs, marketplace, or external
   developer programme in the internal phase.
5. No NLQ, hand-built doors, or intermediaries — those are removal
   targets, never SupraKit scope.

### 2.3 A2A and decided direction (Venus 2026-12-30 22:51 EST)

A2A agent cards are a generated projection of the one definition
(identity, skills from operations, auth from declared permissions),
served through the A2A binding — never hand-written (solution §16.2).
Decided, not open: extraction mechanism only; hybrid creator; Stock
Screener v2 reference; hey-api and CopilotKit spikes; classification
standard §2.8; ownership standard §2.6; internal versioned SDK;
fail-closed security; sequence definition → validator → generator →
reference (solution §16.1). Folder structure
`src/supra/suprakit/{definition,creator,generators,validator,projections/{api,mcp,a2a,catalogue,client},operator,tck,bindings/{hono,mcp,a2a,drizzle,react}}`
with projection-vs-binding mapping and build-vs-runtime import model:
solution §16.5–§16.6.

Status (#9170, step 3 subset): generator contract/registry/runner,
the three registered generators and the operations generator moved
as-is into `src/supra/suprakit/generators/` (14 of 25 engine files),
with the catalogue projection emitting the Stock Screener v2 entry
from its definition, drift-checked in gen:check. Residue named:
11 `scripts/generate/` entrypoints remain file doors for the
follow-up extraction slice; extraction is not claimed complete and
definitions stay 2/35.

## 3. Value

### 3.1 Business value

1. **Lower cost per capability:** author writes one definition plus custom
   logic; API, MCP, client, forms, tests, docs, and catalogue generate.
2. **Lower time per capability:** scaffolding and conformance are
   mechanical; review shifts from seam-hunting to business logic.
3. **Lower risk per capability:** auth, errors, pagination, idempotency,
   audit, and limits are uniform by construction, not per-surface effort.
4. **Monetization readiness:** payment/entitlement declared once in the
   definition generates uniformly across surfaces — subscriptions, paid
   runs, API/MCP credits, seats.

### 3.2 Technical value

1. One plug-in contract makes conformance a CI fact: deep-import and
   hand-contract census zero, drift fails the build.
2. Versioned contracts (Semantic Versioning) make breaking change explicit
   and migratable, never silent.
3. Dogfooding: our own capabilities, generators, UI, and Copilot consume
   the SDK before any external consumer exists.

### 3.3 Existence test (quality gate)

SupraKit must be a real versioned foundation with a conformance kit a
plug-in cannot bypass. If it merely re-exports SupraOps/SupraReg
contracts, it adds a name and a layer for nothing and fails this test.
The test is a quality gate on how SupraKit is built, not an open
question of whether it exists.

### 3.4 Recommendation — keep as foundation (pending Venus confirm)

CTO recommendation, incorporating Venus direction of 2026-12-29: keep
SupraKit as its own foundation thing. Everything else — platform,
sub-platforms/hubs, capabilities, products — leverages the kit to be
built. Folding it into SupraOps/SupraReg is not recommended: a
foundation cannot be a sub-part of one of the things built on it, and
hub/technology agnosticism cannot be guaranteed from inside a
hub- or technology-specific home. Status: recommendation recorded,
awaiting Venus confirmation (open item OI-001).

## 4. How SupraKit is consumed

### 4.1 Author journey (capability/plug-in author)

1. Scaffold the capability home through the creator interface.
2. Author one definition with the typed builder — every section declared
   or explicit `none` per the definition standard.
3. Implement custom business logic behind declared ports; adopt adapters
   for external providers.
4. Run the validator locally; fix coded errors by name.
5. Generate surfaces; commit generated output with drift proof.
6. Pass the conformance kit in CI: census zero, contract/property tests
   green, planted-invalid proof.
7. Register in SupraReg through the operator contract; surfaces answer
   through the one gateway.

### 4.2 Generator author journey

Implement the generator interface, register in the one generator registry,
declare consumed definition versions, prove determinism and drift-fail in
CI. P1–P10 modules are the first consumers (dogfooding).

### 4.3 Surface consumers

UI, Copilot/Autopilot, and later CLI/admin consume the generated typed
client and surface contracts — the same contract, no per-surface hand
seams. External consumers, if later justified by a proven consumer,
receive an external SDK generated from the same internal contracts, never
a second hand-written SDK.

### 4.4 Agent authoring and consumption journeys

1. **Agent as consumer:** an agent discovers capabilities/tools through
   SupraReg via the built-in MCP client, reads generated tool definitions
   and annotations, calls operations through the one gateway, receives
   RFC 9457 coded errors it can act on, and pauses for human approval
   where the definition declares it. No in-process tool access, no
   hand-maintained tool list.
2. **Agent as author:** an agent authors/reviews definitions, rules, and
   custom logic through the creator interface and validator — the same
   typed builder, coded errors, and conformance kit a human author uses.
   Agent-authored work passes the identical CI proof; authorship confers
   no exemption.
3. **Deterministic capability, agentic-ready:** author declares the
   capability deterministic (standard §2.5); MCP surface, annotations,
   approval, and limits still generate, so agents can consume it the day
   they are pointed at it.

## 5. Boundaries — no duplication

| Concern | Owning capability | SupraKit relationship |
|---|---|---|
| Generation mechanism | SupraKit | Extracted engine (scripts/generate 18 + validator + SupraOps generation 7 + defineOperation) moves move-as-is; capabilities extract nothing (solution §16.3) |
| Gate/QA/proof | SupraOps + Policy Gate | Verify kit verdicts/evidence in CI; generate nothing |
| Catalogue/registry | SupraReg | SupraKit consumes through contract; never a second registry |
| Gateway/ingress | SupraVia | Generated operations register through gateway contracts |
| Experience/UI | SupraExp | Consumes generated client/forms; owns designed experience |
| Configuration | SupraSet | Definition declares configuration; SupraSet serves effective values |
| Definition rules | Capability-definition standard | SupraKit carries executable schema; standard is normative |
| Scheduling/workflows | SupraTik/SupraFlo | Definition declares; those capabilities execute |
| Hubs (SecHub, InvestHub, ExperienceHub, TechHub, future) | Hub composition | Built leveraging SupraKit; hub concepts never enter the core |
| Technologies (framework, ORM, runtime, vendor) | Binding plug-ins (§6) | Implement core contracts; replaceable without capability change |

## 6. Technology independence

### 6.1 The rule

The SupraKit core is independent of underlying technologies. Tomorrow,
if we do not want Hono, or Drizzle, or any other current technology,
we bring in a replacement binding — capabilities, definitions, and the
core do not change. No framework type, ORM type, runtime type, or
vendor type appears in any core contract, definition field, or
generated canonical model.

### 6.2 How independence is achieved

1. **Dependency inversion:** core contracts are owned by SupraKit;
   technologies implement them. Dependencies point inward to the core,
   never outward to a technology (solution §1.3).
2. **Anti-corruption layer:** each binding translates between the
   canonical technology-neutral model and its technology's model;
   technology concepts (request/response objects, ORM schema objects,
   vendor error shapes) never cross into the core or definitions.
3. **Protected variations:** variation points (HTTP serving, data
   access, MCP serving, identity, client transport, UI rendering) are
   declared core contracts with versioned interfaces, so technology
   change is absorbed at the binding boundary.
4. **Minimal core dependencies:** the core depends only on the language
   standard library and, where unavoidable, small stable contract
   libraries named in the solution disposition table. Every core
   dependency is justified, pinned, and replaceable; a census proves
   the list.
5. **Canonical definition:** the capability definition is a
   technology-neutral model (definition standard §2.3); generators emit
   technology bindings from it. Bindings are generated output, never
   hand-maintained, never a second definition.

### 6.3 How a new technology is brought in

1. Implement the relevant core adapter/provider contract(s) as a new
   binding package — no core change, no definition change.
2. Pass the Technology Compatibility Kit (TCK): the same contract,
   conformance, and journey tests every binding for that concern must
   pass, in CI, by name.
3. Register the binding in the compatibility matrix (solution §9.3):
   concern, technology, binding version, core contract versions
   supported, TCK proof, status (candidate/supported/deprecated).
4. Select it per deployment by configuration; run old and new bindings
   side by side during migration; retire the old binding only on
   zero-caller census plus TCK proof of the successor.
5. If a technology cannot implement a core contract without leaking
   its concepts into the core, that is a defect in the binding or a
   named core-contract change through versioning — never a silent leak.

### 6.4 Free/open-source only; best-in-class selection

1. **Free and open source only.** Every technology SupraKit leverages —
   core, bindings, generators, validators, UI, agentic layer, operation —
   is free and open source. Commercial options are listed in the solution
   (§7, §9.5) and **rejected on cost**; there is no commercial dependency,
   licence fee, or paid tier anywhere in the kit or in anything built
   leveraging it. Where a project offers both, only the free/open-source
   form may be adopted, self-hosted; the commercial cloud tier is rejected.
2. **Best in class is the selection goal:** latest/greatest, fastest
   performance, secure, easy to use. Every concern shows evaluated
   alternatives with criteria scoring and the named selection; scores
   without spike/benchmark evidence are provisional and named owed
   (solution §9.4). "Already in the stack" is a starting point for
   evaluation, never the justification.

## 7. Home and sequence

1. Code home `src/supra/suprakit/` for the core, behind one barrel,
   created with the first P1 contract slice — no shell/placeholder code
   before then. Bindings live in their own homes/packages
   (`src/supra/suprakit-bindings/<technology>/` or workspace packages),
   never inside the core.
2. Internal SDK contracts land with P1 (definition schema, creator,
   validator) and P2 (generator interface, registry contract), dogfooded
   P3–P10.
3. CLI, admin, external SDK only after P1–P10, gateway, required
   enforcement, and live proof — each generated, minimal.
4. Registration in the platform definition with pin-enforced denominator
   reconciliation completes with the P1 slice; counts are generated at
   ship time, never restated from memory.

## 8. Acceptance

Per slice: reference capability plus one plug-in built only via SDK
contracts; deep-import/hand-contract census zero for the slice; core
dependency census proving no framework/ORM/runtime/vendor dependency in
the core; each binding TCK-green and registered in the compatibility
matrix; generated output with drift and planted-invalid CI proof; serial
merge queue; post-merge verification from primary sources; live proof
named owed until exercised on the owner's page. Merged is not live.
Foundation proof, owed until demonstrated: one capability re-bound from
one technology binding to another (or a second binding for one concern)
with zero definition/capability change, TCK-green — independence proven,
not asserted.

## 9. Success criteria

SupraKit success is measured under the amended fleet goal gate, one home
`docs/architecture/solution/suprahub-solution.md` section 1.1; pointer
only, no parallel criteria (#9177).

Venus direction 2026-12-29: how SupraKit influences development of the
platform, whether existing work must wait for it, what SupraKit brings to
the table, and how SupraKit and the platform evolve together are defined
here as success criteria — not left to chat. This section is the one home
for SupraKit success criteria; plan §7 and solution §14 point here and
add only their sequence/architecture measures.

### 9.1 Dependency relationship with existing development work

1. **No waiting.** Existing development work does not wait for SupraKit.
   SupraTik, SupraFlo, Stock Screener, pr-closure correction, roles, and
   every other authorized programme continue now under current process.
   Freezing the platform for the kit whose purpose is accelerating it is
   a failure criterion (§9.7), never a plan.
2. **Dependency direction.** Platform work depends on SupraKit contracts
   only as each contract is proven (definition schema, validator,
   generator registry, bindings/TCK, consumer/MCP client). SupraKit
   depends on platform work for its proof: reference capability, dogfood
   slices P1–P10, census denominators. Neither side blocks the other
   wholesale; each slice names its exact dependency and proof gate
   (plan §2, §4).
3. **Conform on touch.** New capabilities/operations start definition-
   first from today: one definition in its home, generated surfaces,
   hand seams/second schemas/hand dispatch are defects. Existing code
   conforms when touched, slice by slice — incremental adoption, no
   big-bang rewrite, no parallel track.
4. **PR-zero priority stands.** Existing CTO PRs merge/close to zero
   before new SupraKit code work, except fix/successor PRs needed to
   merge/close them and owner-directed document work. SupraKit slices
   enter the same serial merge queue, file-disjoint, checks green,
   verified merge — the kit gets no queue exemption.
5. **Influence mechanism.** SupraKit influences development through
   contracts and gates, not exhortation: definition validator and
   conformance census in required CI, Policy Gate manual-surface checks,
   generated-output drift failure, licence census. A rule without a CI
   mechanism is a named gap, not influence claimed.

### 9.2 What SupraKit brings to the table — value measures

| # | Value brought | Measure (generated, never restated) | Direction |
|---|---|---|---|
| V1 | Lower cost per capability | Authored lines/files per new capability vs generated lines/files; hand-seam count | Authored ↓, generated share ↑, hand seams → 0 |
| V2 | Lower time per capability | Lead time definition→merged surfaces; review cycles per capability PR | ↓ |
| V3 | Lower risk per capability | Uniform auth/error/pagination/idempotency/audit coverage % of operations | → 100% |
| V4 | One definition, every surface | Definitions / capability denominator; generated API operations / total; generated MCP tools / total | → 100% each |
| V5 | Less manual machinery | Manual surfaces, manual tests, hand dispatch entries, deep imports, outside-home files | → 0, grandfathered = deferred named |
| V6 | Agentic-first by construction | Deterministic capabilities agent-consumable via built-in MCP client with zero rework %; agent journey proof pass | → 100%; proof green |
| V7 | Technology replaceability | Bindings TCK-green per concern; re-bind proof with zero definition/capability change | ≥1 proven re-bind, then per concern |
| V8 | Free/open-source only | Licence census commercial dependency count | 0, always |
| V9 | Monetization readiness | Paid surfaces generated from declared entitlement vs hand-wired | Generated → 100% |
| V10 | Documentation integrity | Completeness mapping unmapped items; open items decided in register vs chat | Unmapped 0; chat decisions 0 |

Baselines are generated by census at the adoption gate where measurement
starts (plan §7); stale counts copied from memory are never a baseline.

### 9.3 Co-evolution — SupraKit and platform together

| Stage | SupraKit evolves | Platform evolves | Gate to next stage |
|---|---|---|---|
| 0 Document | This package, open items OI-001–OI-034 discussed one by one | Work continues, conform-on-touch rules apply | OI-006 decided 2026-12-29 (Venus): documents shipped now; code after pr-closure correction |
| 1 Definition core | Canonical schema + validator coded diagnostics (plan slice 1) | Reference definition validates; planted-invalid fails CI | §9.6 SC-2 |
| 2 Generation | Generator registry contract, first generators registered | Generated output committed, drift fails build | SC-3 |
| 3 Bindings | First technology bindings + TCK + compatibility matrix | Current technologies behind contracts; independence re-bind proof | SC-4 |
| 4 Dogfood | P1–P10 modules consume kit contracts | UI/API/MCP/Copilot consume generated client; built-in MCP client journey proof | SC-5, SC-6 |
| 5 Adoption waves | Contracts versioned, migration tooling per breaking change | Capability families migrate wave by wave; census counts move each wave | SC-7 per wave |
| 6 External | Multi-language SDK generation (OI-027), minimal CLI/admin | External consumers on generated SDKs only | Named consumer + spike evidence |
| 7 Maturity/retirement | Deprecated contracts/bindings retired on proof | Hand seams, old doors/naming, manual surfaces at zero; archive lossless | SC-8 |

Co-evolution rule: every SupraKit contract change ships with its platform
consumer migration in the same programme; every platform capability wave
feeds defects/requirements back as SupraKit open items or slices. Neither
evolves in isolation; a kit release with no platform consumer, or a
platform wave bypassing the kit, is a named defect.

### 9.4 Census metrics

Generated in CI, published per slice/wave, denominators generated — never
hand-counted, never restated from memory:

| Metric | Numerator / denominator | Gate |
|---|---|---|
| Definition coverage | Capabilities with complete definition / capability denominator | Rising every wave → 100% |
| Generated API coverage | Generated operations / total operations | Rising → 100% |
| Generated MCP coverage | Generated tools / total tools | Rising → 100% |
| Manual surfaces | Count of hand-built surfaces outside generated/definition paths | Falling → 0 |
| Manual tests | Hand-written tests where generation covers / total tests | Falling; generated tests carry red evidence |
| Hand seams | Hand client/dispatch/registry entries | → 0 |
| Deep imports / hand contracts | Census count per slice | 0 for adopted slices |
| Outside-home / successor-less archive | Count, owner + successor named per item | Falling → 0 |
| Licence census | Commercial dependencies | 0 |
| Open-item hygiene | Decisions recorded in register / decisions taken | 100%; unmapped discussion items 0 |
| Queue health | Open lane PRs; reopened superseded PRs | PR-zero reached and held; reopened 0 stays 0 |

### 9.5 Adoption gates and retirement

1. A capability family is adopted only when: definition complete,
   surfaces generated, conformance census zero for the family, agent
   consumption proven or explicit `none` declared, census delta
   published. Partial adoption is named partial with counts.
2. Grandfathered items are deferred items: each carries owner, reason,
   and successor slice — a ratchet absorbing known non-conformance is
   never presented as progress toward zero.
3. Retirement: hand seam/door/binding/contract retires only on
   zero-caller census plus successor proof (TCK/conformance green);
   retirement archives losslessly, unique capability moves, never
   deletes outright. Binding retirement follows §6.3.
4. Breaking contract change: SemVer major, migration generated or
   scripted, consumers migrated in the same programme, compatibility
   matrix updated in the same change.

### 9.6 Success criteria (measurable)

- **SC-1 No freeze:** platform programmes ship throughout SupraKit
  stages 0–4; no programme waits on an unproven kit contract.
- **SC-2 Definition core proven:** reference definition validates; every
  planted invalid fails CI by exact code; core dependency census shows
  no framework/ORM/runtime/vendor dependency.
- **SC-3 Generation proven:** regeneration deterministic; planted drift
  fails required CI; generated counts rise, manual counts fall, per
  published census.
- **SC-4 Independence proven:** one concern re-bound to a second
  technology/binding, zero definition/capability change, TCK-green.
- **SC-5 Dogfood proven:** P1–P10 and platform UI/API/MCP consume kit
  contracts; deep-import/hand-contract census zero for adopted slices.
- **SC-6 Agentic-first proven:** agent discovers and calls a deterministic
  reference capability through the built-in MCP client, approval pause
  and coded error exercised, audit recorded — CI journey proof.
- **SC-7 Adoption measured:** each wave publishes §9.4 census before/
  after; definition/generated coverage rising, manual/hand counts
  falling, no wave claimed complete on partial counts.
- **SC-8 Retirement complete:** hand seams, old naming/doors, manual
  surfaces at zero on census; retired material archived losslessly with
  successor proof; PR-zero held, reopened superseded zero stays zero.
- **SC-9 Value realized:** V1–V10 measures move in their stated
  directions from generated baselines; commercial dependency count
  remains zero at every gate.

### 9.7 Failure criteria

SupraKit is failing, and the response is stop-and-fix in the open (named
in §15 PASS/BLOCKED, never hidden), if any of: platform work freezes
waiting for the kit; kit is a name/layer re-exporting SupraOps/SupraReg
(existence test §3.3); manual/hand counts do not fall across two
adoption waves; a commercial dependency enters; technology concepts leak
into core/definitions; a duplicate registry/door/standard is created;
census unmapped > 0 or counts restated from memory; decisions taken in
chat outside the register; queue health worsens because of kit slices.
Failure response: halt new kit slices, root-cause in the register,
correct mechanism before resuming — existing platform work continues
regardless (§9.1).

### 9.8 Census lesson — in-flight work is part of the census

Learned 2026-12-29 (SupraRef): a census of main alone answered "does not
exist" while CLO-arsi already held a local draft and landing plan.
Every census under this package therefore covers: main, branches, open
PRs/issues, local drafts, and lane in-flight work — and asks, before any
creation proposal: **who is already working on it, what exists anywhere,
what is the landing plan, who integrates?** Join existing work; never
duplicate it. The same rule applies to SupraGate (OI-031): verified
mechanisms on main are Policy Gate and the one gateway; any named
SupraGate capability must be located in-flight or ruled a new name by
Venus before anything is built under it.


## 10. Fleet feedback, governance, and census rules (2026-12-31)

Fleet feedback incorporation is recorded once in solution §16.13; this
capability document points there and restates no lane table. The
binding capability-level rules are:

1. **Governance.** Owner, builder, and collaborator roles are defined
   in `docs/agents/roles-and-review.md`; this document points to that
   home. SupraKit owner is the CTO lane; CDO, CISO, and CPO
   collaborate; ownership does not move to the builder. A lane label is
   a claim, not proof.
2. **One generated denominator.** Capability counts (35/33/32 and
   registry/directory variants) reconcile only through the one
   generated census denominator. That denominator artifact did not land
   in the merged #9172/#9170 subset (which landed the kit generators
   and the Stock Screener v2 catalogue projection, drift-checked); it
   remains residue for the successor slice under #8116. Until that
   artifact exists, no hand-counted denominator is stated as fact here;
   coverage is numerator over generated denominator, in-flight PRs
   included as a named census category.
3. **Generated or residue.** Operator, A2A, MCP, catalogue, client,
   and shared-UI surfaces are generated projections of the one
   definition or counted residue. The UX manual-custom exception is
   only digest/charts/KPI/diagnostics/monetization (solution
   §16.13.5); SupraTik scheduling is a port, never a kit engine
   (§16.13.3); SupraFlo authoring stays in SupraFlo (#8814).
4. **Fail-closed.** Ownership metadata, lineage, retention, tenant
   override (default deny, never-widen), secrets-by-reference, and
   agent-card expiry all fail closed (solution §16.13.4/§16.13.7).
5. **Retirement.** Zero-caller proof both ways, path-mirrored archive
   under repo-root `archive/`, deprecation record in
   `docs/architecture/adr/deprecations/`. SupraRef (OI-007) is open
   until landed and linked.
6. **Deferred and owed.** CIO feedback is registered OI-040; doors
   alias removal, the handDoor 134 census movement, and extraction of
   the 11 remaining `scripts/generate/` entrypoints are code residue
   after merged #9172/#9170, registered OI-041 for the successor slice
   under #8116, not claimed by this docs change. Live proof is owed:
   deploys paused, Docker-only, merged is not live.


## Decisions owed by Venus

Open items OI-001–OI-041 in `docs/plans/suprakit/open-items.md` — the consolidated register. Decided 2026-12-30 22:51 EST (Venus): OI-001 foundation, OI-002 hybrid creator, OI-003 hey-api spike, OI-004 CopilotKit spike, OI-024 Stock Screener v2 reference, OI-035 ownership §2.6, OI-037 classification §2.8, OI-038 extraction mechanism only (solution §16). OI-006 decided 2026-12-29: documents now, code after pr-closure correction. Remaining items discussed one by one, closed only in register plus owning document.

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.11.0 | 2026-12-31 | §10 fleet feedback/governance/census rules: roles pointer, one generated denominator, generated-or-residue, fail-closed, retirement, CIO OI-040 and doors-alias/handDoor/entrypoint residue OI-041 named; one document-control table; docs-only serial after #9168, consumed #9172/#9170 subset named. |
| 1.10.0 | 2026-12-31 | Generator extraction subset (#9170): 14/25 engine files in `generators/`, catalogue projection proven for Stock Screener v2, 11 entrypoint residue named. |
| 1.9.0 | 2026-12-30 | Code home created (#9162): `src/supra/suprakit/` definition/creator/validator behind `@supra/kit`, Stock Screener v2 reference definition validating in CI; generators/projections/bindings remain named residue in decided sequence. |
| 1.8.0 | 2026-12-30 | A2A generated agent-card projection (§2.3) and decided direction Venus 2026-12-30 22:51 EST; boundary corrected: generation mechanism extracts to SupraKit, SupraOps/Policy Gate verify and generate nothing (solution §16). |
| 1.7.1 | 2026-12-29 | Duplicate-stamp correction (PR #9088, Policy Gate check (o)): capability document version bumped; shared evolution/open-items/changelog text kept in at most two homes, pointers elsewhere. |
| 1.7.0 | 2026-12-29 | Venus direction: agentic SDLC best way — automatic verification default, manual approval only sensitive/human judgment, no cycle waste; AI SDLC standards census (NIST AI RMF/GenAI Profile, ISO/IEC 42001/23894/5338/12207/15288, IEEE 7000, OWASP LLM/Agentic, SLSA/OpenSSF, DORA; SAFe commercial rejected on cost, ISO/IEEE texts paid — cite/map only, no dependency); autonomous + adaptive SDLC architecture, autonomy levels A0-A4, adaptive feedback loops, verification gates, sensitive-approval list (solution §15); open items OI-032-OI-034; completeness rows 98-105. CISO proposal incorporated: CISO introduced owner-review check (ab) in #9007, CTO owns mechanism, CISO security invariants. |
| 1.6.0 | 2026-12-29 | Venus decision OI-006 decided 2026-12-29: ship SupraKit documents to GitHub now; code slices after pr-closure correction. Document homes/status updated to shipped; open-items register records OI-006 decided (remaining items open); completeness row 97 added. |
| 1.5.0 | 2026-12-29 | Venus direction: success criteria defined (suprakit.md §9) — dependency on existing development work (no waiting, continue, conform on touch, incremental adoption, PR-zero priority), what SupraKit brings to the table with value measures, co-evolution of SupraKit and platform by stages, census metrics (definitions/generated/manual counts), adoption gates and retirement, measurable success and failure criteria; SupraGate name/owner/home open item OI-031 (Policy Gate + gateway are the verified mechanisms on main); SupraRef OI-007 updated — CLO-arsi landing `docs/supra/supraref.md` after #9053 merges, OrgHub/CEO owns, CLO integrates CTO documentation rules, no duplicate home; census lesson — census includes in-flight/local/branch work and named integrator before any creation proposal. Note: v1.4.0 was already consumed by the technology-listing reference (#9083/PR #9084 separate), so this additive change is v1.5.0. |
| 1.4.0 | 2026-12-29 | Venus direction: technology-listing.pdf kept on GitHub in one tech-stack home (#9083, sub-issue #7365), merged listing version 1.0.0 with commercial rejected on cost; SupraKit references it for building/consuming/maintaining/commercializing — pointer only, no second list. |
| 1.3.0 | 2026-12-29 | Venus direction: interface-count analysis (five families vs three families + cross-cutting conformance, commercial SDK lessons without buying, OI-026); multi-language external SDK FOSS evaluation (Kiota/OpenAPI Generator/hey-api hybrid provisional, TypeSpec/Smithy/protobuf/Thrift rejected as second definition/transport, OI-027); ADD.md + ADD-guidelines + guidelines census with traceability (standard §9.6, unmapped 0, duplicates/conflicts named, OI-028–OI-030); implementation not just document — slices with proof gates and first implementable slice (plan §2.7/§6). |
| 1.2.0 | 2026-12-29 | Venus direction: all decisions asked in chat are open items in the document, not decided in chat — consolidated Open Items register `docs/plans/suprakit/open-items.md` OI-001–OI-030 with ID/question/options/provisional recommendation/evidence needed/owner/status open, discussed one by one; creator-interface deep options analysis (open-items §4: builder DSL vs plain typed object vs scaffolding-first vs hybrid, how others built it, leverage existing FOSS, agentic-first, spike criteria, no decision recorded); decisions sections in every document now point to the register. |
| 1.1.0 | 2026-12-29 | Venus direction: free/open-source technologies only — commercial options listed and rejected on cost, no commercial dependency; best-in-class selection goal (latest/greatest, fastest performance, secure, easy to use) with evaluated-alternatives scoring and evidence owed where not spiked; agentic-first goal for SupraKit and every capability — build both agentic and deterministic capabilities, agents consume MCPs through the built-in MCP client, deterministic core built now without losing the agentic-first goal. |
| 1.0.0 | 2026-12-29 | First professional version. Section-by-section document set incorporating every 2026-12-29 evening discussion item (completeness checklist), statement-level census + traceability matrix (standard §9), version table and changelog in every document, SupraRef census result recorded. Supersedes drafts v1/v2/v2.1 for review. |
| 0.2.1 | 2026-12-29 | Draft v2.1: foundation position, hub-agnostic, technology-independent core/bindings/TCK. |
| 0.2.0 | 2026-12-29 | Draft v2: value/artifact/author journey, five interfaces, world-class SDK, generators, CopilotKit, pattern basis. |
| 0.1.0 | 2026-12-26 | Draft v1 under #8883: scope only; found undefined by Venus. |

Evolution rule: see `docs/plans/suprakit/README.md` (capability document).
