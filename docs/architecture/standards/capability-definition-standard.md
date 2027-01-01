---
type: standard
owner: CTO-mbshr
status: shipped
issue: "#8883"
---

# Capability-Definition Standard

## Document control

| Field | Value |
|---|---|
| Version | 1.11.0 |
| Date | 2026-12-30 |
| Status | v1.10.0 — generated/manual-custom/hybrid classification per aspect §2.8 (Venus 2026-12-30, OI-037); v1.9.0 — all-generated one-definition completeness §2.7 (Venus 2026-12-30, OI-036); v1.8.0 — product/feature/capability ownership metadata (Venus correction 2026-12-29, OI-035); v1.7.1 — duplicate-stamp correction, one home + pointers (PR #9088); v1.7.0 — agentic SDLC automatic verification (solution §15); v1.6.0 shipped — documents shipped to GitHub now (OI-006 decided 2026-12-29, Venus); code after pr-closure correction |
| Owner | CTO-mbshr |
| Home | `docs/architecture/standards/capability-definition-standard.md` |
| Versioning | Semantic Versioning (SemVer): MAJOR breaking, MINOR additive, PATCH correction |
| Documentation standard | SupraRef landing in progress — CLO-arsi lands `docs/supra/supraref.md` after #9053 merges, OrgHub/CEO owns, CLO integrates CTO documentation rules (OI-007); until landed this package follows the directed rules and does not cite SupraRef as existing on main |


| Field | Value |
|---|---|
| Status | v1.7.1 document (v1.6.0 shipped) (OI-006 decided 2026-12-29, Venus); code/consolidation after pr-closure correction |
| Normative home | `docs/architecture/standards/capability-definition-standard.md` |
| Interim normative home | `docs/architecture/solution/suprahub-solution.md` §5, pointed to by `standards.md` aspect 3 |
| Owner | CTO lane; collaborators conform; ownership does not move to the builder |
| Consumers | SupraKit core (canonical model), technology bindings (generated from it), SupraOps (execution/enforcement), SupraReg (catalogue), SupraVia (gateway), every hub/capability/plug-in author |

## 1. Purpose and singularity rule

### 1.1 Purpose

Every capability is authored once, in its capability home behind its
barrel, as one definition. This standard is the one normative home for
what that definition contains, how it is versioned, how it is validated,
and how surfaces generate from it.

### 1.2 Singularity rule

1. This standard owns the definition rules. Every other document carries
   one pointer line to the relevant section here — never restated fields,
   rules, or tables.
2. Aspect standards (`generation-standard.md`, `naming-standard.md`, and
   the other standards in `docs/architecture/standards/`) own their
   aspect and point here for the definition; neither side redefines the
   other.
3. The former application-integration standard is archived history only;
   no live document may cite it as a current standard.
4. Singularity is enforced mechanically (§10): a CI pin fails if
   definition fields/rules reappear outside this standard.

### 1.3 Honest current state

This draft restructures v1 (272 lines, sections 5–5.3 extracted from the
solution document). Extraction is not completeness. Completeness is
proven only by the census and traceability method in §8, which has not
yet run at statement level. Until it runs, this standard must not be
claimed holistic.

## 2. The one definition

### 2.1 Sections

Every section is declared or explicit `none`; silence never means not
applicable.

| Section | Required fields (declared or explicit `none`) |
|---|---|
| `identity` | slug, name, hub, capability, SupraOne ID, issue, definitionVersion, capabilityVersion — hub is classification metadata, never coupling (§2.3) |
| `ownership` | §2.6 required: product, feature, capability ownership metadata and owner types; declared or explicit `none` with reason per field — silence is a validator error |
| `operations[]` | immutable id, slug/entity/operation, method, path, input/output field schemas with direction, permission/scope/audience, humanApproval, named service port, execution mode, audit/limits/rate/input-size/idempotency/pagination/versioning/errors, tenant/broker/provider requirements, payment or explicit free, record kind or none, source traceability, public reason |
| `businessRules[]` | rule id, kind (declarative predicate / parameter set / invariant / custom-service reference), inputs, thresholds/parameters with units and externalized config keys, effective dates, owner, test invariants; or explicit none |
| `workflows[]` | §5 fields; or explicit none |
| `data` | owned tables/entities, adapters, ports, classification, retention; or explicit none |
| `surfaces[]` | audience/persona, route/deep link, nav, Ctrl+K, sections with generated/custom + operation refs, forms, operator sections in existing UI; or explicit none |
| `configuration` | keys, types, defaults, ranges, effective-value view, change authority; or explicit none |
| `schedules[]` | operation/workflow ref, cadence, timezone, principal, broker/mode/version, enabled; or explicit none |
| `events[]` | webhook/notification/delivery schema, trigger, channel, retry; or explicit none |
| `security` | permission/scope/audience/approval/audit joining operations and surfaces |
| `tests` | authored invariants only, journey assertions, equivalence proof for manual retirement |
| `documentation` | capability doc, SupraWay, plan, solution pointers |
| `operationsRunbook` | ownership, proof journeys, live-verification duties, rollback |
| `classification` | §2.8 required per aspect/sub-aspect: `generated` / `manual-custom` / `hybrid`, generated part, manual part, enhancement seam, generator, manual home/owner, rationale, proof status, migration target — unclassified is a validator error |

### 2.2 Identity and operations

1. Identity is registered in SupraReg, never restated: generated surfaces
   carry it by derivation; consumers bind by immutable operation identity,
   so renaming a surface has no consumer effect.
2. One `defineOperation` per operation; there is no second definition
   shape. Generation never widens a definition: retired spellings and
   caller-supplied operation identity are refused at load.
3. Public operations state their reason. The named service that executes
   an operation is always declared — never an anonymous handler.

### 2.3 Technology neutrality — canonical model, generated bindings

1. The definition is a **canonical, technology-neutral model**. No
   framework, ORM, runtime, vendor, or schema-library type, name, or
   concept appears in any definition field. Operation semantics
   (identity, inputs, outputs, permission, errors, idempotency) are
   canonical; transport projections (HTTP method/path, MCP tool shape,
   CLI command) are generated bindings. Data entities are canonical;
   physical table/ORM mapping is a generated data binding.
2. Generators emit technology bindings from the canonical model
   (SupraKit solution §1.3, §9). Bindings are generated output with
   drift proof — never hand-maintained, never a second definition,
   never edited to change semantics.
3. Replacing a technology (framework, ORM, runtime, vendor) changes
   bindings only: zero definition change, proven by the binding TCK
   and the compatibility matrix. A definition that must change because
   a technology changed is a defect in the binding or in this standard,
   named and fixed here — never worked around per capability.
4. The executable schema form (e.g. Zod) is itself a generated binding
   of the canonical model unless a justified core-dependency exception
   is recorded in the SupraKit solution §9.2 with its replacement path.

### 2.4 Representation

Compositional declarative typed data with Zod contracts in the capability
home behind its barrel; normalized flat sections referenced by immutable
IDs; ownership hierarchy hub > capability > operation/surface only. No
OOP inheritance hierarchy, no capability subclasses for API/MCP/UI/test
variants: surfaces are generated projections/adapters, polymorphism at
the adapter boundary through discriminated unions and schema composition,
custom service behind its declared port. No god object, no inheritance
coupling, no language-specific class model.

### 2.5 Deterministic, agentic, and hybrid capabilities — agentic-first

The platform is agentic-first; SupraKit builds both agentic and
deterministic capabilities from this one definition. The deterministic
core is built now; the goal is agentic-first always, for every capability.

1. **Kind declared:** every capability/operation/workflow stage declares
   `executionKind`: `deterministic`, `agentic`, or `hybrid` (deterministic
   stages with declared agentic stages), or explicit reasoning recorded
   where a section is `none`. Silence is a validator error.
2. **Deterministic capability:** named deterministic service behind its
   port, replayable evaluation, no free-form model call inside evaluation.
   It is still agent-consumable by construction: MCP tools, annotations
   (read-only/destructive/idempotent/open-world), scopes, human approval,
   limits, and coded errors generate from the definition so agents consume
   it through the built-in MCP client (solution §1.4) with zero rework.
3. **Agentic capability/stage:** additionally declares, or explicit `none`
   per field: agent identity/role, model/provider as a replaceable
   binding (never hard-coded vendor in the definition), tools it may call
   (operation identities via built-in MCP client only), autonomy level,
   human-approval points (proposer ≠ approver), budgets/limits (calls,
   cost, time), context/memory scope and retention, guardrails/policy
   refs, evaluation invariants and proof journey, deterministic fallback
   or explicit none (fallback labelled, never presented as live/agentic
   success), audit record kind.
4. **Hybrid workflow:** stages declare kind per stage (§5); agentic stages
   call deterministic operations through the same gateway/contracts;
   compensation and approval rules apply unchanged.
5. **No exemption:** agentic authorship or execution confers no exemption
   from permission, approval, entitlement, audit, validator, or CI proof.

### 2.6 Product, feature, and capability ownership metadata (required)

Venus correction 2026-12-29: the live definition carries domain/owner/
paths only — no product, feature, or capability ownership metadata. That
is missing and is now required here. Census on origin/main `0783090e`:
`reviewOwners.ts` `ReviewOwnerEntry` = domain, lane, account,
sharedAccount, capabilities[], extraPaths[] (11 domains, 33 capability
slugs in generated `config/ci/owner-reviews.json`); `defineOperation`
identity = capability/slug/operation (23 callsites, 10 files), no
product/feature/owner fields; the one capability definition
(EquityHub) identity = slug/name/hub/capability/ownerLane/
generationOwnerLane/issue, no product/feature. Generated CODEOWNERS and
Policy Gate check (ab) therefore derive from review domain + paths only.

Required `ownership` section, every field declared or explicit `none`
with reason:

| Field | Required content |
|---|---|
| `product` | product id (immutable), name, product owner lane, lifecycle (proposed/active/retiring/retired) — or explicit none for platform-internal capability, with reason |
| `feature` | feature id (immutable, within product), name, feature owner lane — or explicit none with reason |
| `capability` | capability id/slug, capability owner lane (accountable, exactly one), collaborator lanes[], hub |
| `reviewDomain` | domain whose review owner approves sensitive changes; must resolve in the review-owner registry |
| `generationOwnerLane` | lane accountable for generation/conformance of this capability (may equal capability owner; named, never assumed) |
| `dataOwnerLane` | lane accountable for owned data, or explicit none when `data` is none |
| `securityOwnerLane` | lane accountable for security invariants, or explicit none with reason |
| `operationsOwnerLane` | runbook/on-call accountable lane (joins `operationsRunbook`) |
| `issue` / `supraOneId` | tracking issue and SupraOne ID, or explicit none |

Owner types are distinct and never conflated: product owner (business
outcome), feature owner (feature outcome), capability owner (accountable
for the capability definition and code), generation owner (mechanism
conformance), review owner (sensitive-change approval, roster basis),
data/security/operations owners (their invariants). One lane may hold
several types; each holding is declared, never inferred. Ownership does
not move to the builder: collaborators build, the capability owner
remains accountable.

Rules:

1. Inheritance: product → feature → capability → operation. An operation
   inherits ownership; an override is declared on that operation with
   reason and is visible in the generated catalogue. No silent override.
2. One definition, generated everywhere: SupraReg catalogue entry,
   CODEOWNERS, `config/ci/owner-reviews.json`, Policy Gate check (ab)
   domain resolution, PR/issue title stamps
   (`[SupraHub: <capability>][Product: <product>][Feature: <feature>]`),
   documentation headers, and census denominators all generate from
   `ownership`. Hand-maintained copies are defects; `reviewOwners.ts`
   becomes a generated projection or is retired into the definitions —
   never a second hand registry beside them (OI-035 decides vehicle).
3. Validator: missing product/feature/capability owner, unknown lane,
   unresolved reviewDomain, or `none` without reason fails validation
   and CI. Planted-invalid proof required before enforcement claimed.
4. Migration census (generated, never hand-counted): definitions with
   complete ownership / total definitions, per product/feature/
   capability; review domains and capability slugs without product/
   feature metadata counted as the gap (baseline above: 33 slugs,
   0 with product/feature in definition). Grandfathered = deferred,
   named with owner and successor slice; migration rides each
   capability's next definition slice, no big-bang, no parallel registry.
5. Automatic verification joins ownership: low-risk changes auto-verify
   (solution §15); sensitive changes route to the declared review owner
   via roster, author excluded. Ownership metadata is what makes that
   routing mechanical instead of a click hunt.

### 2.7 All generated, one definition — completeness matrix (required)

Venus direction 2026-12-30: everything below is generated from the one
definition. Each row is declared in the definition (or explicit `none`
with reason per field); each generated output is drift-checked in CI.
A hand-maintained copy of any generated output is a defect. Until a
row's generator lands, that row is named residue with owner and
successor slice — never claimed generated (§3.7).

| Domain | Declared in definition | Generated from it |
|---|---|---|
| API / agent surfaces | operations[] (§2.1): identity, schemas, permission, service, errors, limits | REST API, OpenAPI document, MCP tools, A2A agent cards, typed client, catalogue entry — same immutable operation identity on every surface |
| Services / capabilities | named service ports, adapters, dependencies[] (capability/operation refs by immutable ID, direction, required/optional, version range) | port/adapter contracts and wiring, dependency graph, catalogue dependency view; no deep imports, no undeclared dependency |
| Data layer | data: entities, fields, relations, classification, lineage (source, derivation, owner), retention, residency | canonical schemas, physical tables, Zod/Drizzle bindings (§2.3), migrations, lineage/retention enforcement, data catalogue |
| Identity / security | security: users/principals, tenants, roles, permissions/scopes, auth flows (issuer, audience, delegation, approval), audit | permission matrix, auth-flow wiring, tenant isolation checks, role/scope catalogue, audit records; default-deny |
| Events / jobs | events[], schedules[], workflows[] (§5): triggers, queues, retry, SLA (latency/completion/error budget) | event schemas, queue/topic registration, schedule registration, workflow wiring, SLA monitors/alerts, delivery records |
| Configuration / deployment | configuration: keys, env bindings, defaults, ranges, change authority; deployment: runtime, Docker services, health checks, links (docs/runbook/dashboard) | env schema/example, Docker service definitions, health/readiness endpoints, effective-config view, link catalogue; secrets by reference only, never values |
| UI | surfaces[]: routes, components (generated/custom + operation refs), journeys (steps, personas, proof assertions) | routes/deep links, nav/Ctrl+K, generated components/forms from operation schemas, journey tests; custom experience consumes generated contracts only |
| Governance | ownership (§2.6), hubs, conformance rules, deprecations[] (what, successor, sunset date, migration) | catalogue, CODEOWNERS/owner-reviews, conformance census, deprecation notices/migration checks; deprecated without successor fails validation |

Hand-written only: purpose, guides, and explanation — the why and the
how-to narrative a human or agent authors. Reference material (fields,
schemas, routes, tools, cards, tables, permissions, config keys,
catalogues) is always generated from the definition and never
hand-written; a hand-written reference that disagrees with the
definition is deleted or regenerated, never reconciled by hand.

Proof: generated census per row (declared/total, generated/total,
residue named with owner/successor); planted-drift CI failure per
generator before that row is claimed generated (OI-036 sequence).

### 2.8 Classification per aspect — generated / manual-custom / hybrid (required)

Venus direction 2026-12-30: the definition itself tells us, for each
and every aspect, what is generated, what is manual/custom, and what is
hybrid — generated base plus manual enhancement — so nothing is
presented as fully custom when it is generated, or fully generated when
a manual part remains. Classification is declared per aspect and
sub-aspect, never only per capability or per §2.7 domain row: a domain
row is almost always a mix, and the mix is the information.

#### 2.8.1 The three classes

| Class | Meaning | Manual part | Proof required |
|---|---|---|---|
| `generated` | Fully derived from the definition by a named generator; no hand-authored content in the output | None — editing the output by hand is a defect | Generator ID + version, drift check in CI, planted-drift failure |
| `manual-custom` | Authored by a human/agent because it carries judgment, algorithm, experience, or narrative a generator cannot derive | The whole aspect, in its one declared home behind a declared port/contract | Rationale against §2.8.3 criteria, owner, home, contract tests |
| `hybrid` | Generated base plus manual enhancement through a declared seam (extension point, overlay, hook, custom component, custom service) | Only the named enhancement, in its declared home; the generated base is never edited | Both proofs: drift check on the base, contract tests on the seam, deterministic merge of base + enhancement |

`none` (explicit, with reason) is applicability, not a fourth class:
an aspect that does not apply is declared `none` and leaves the census
denominator (§2.8.4). Silence is neither `none` nor a class — it is
unclassified, and unclassified fails validation.

Target class and proven state are separate fields and never blended:
`classification` is the declared target; `proofStatus` is
`proven` / `residue` (generator or seam not yet landed, owner and
successor named, §3.7) / `unproven`. A `generated` classification with
`proofStatus: residue` is a plan, not a claim, and census counts it as
residue until planted-drift proof lands.

#### 2.8.2 Required fields per aspect

Every aspect/sub-aspect entry carries: `aspectId` (stable, namespaced
by §2.7 domain), `classification`, `generatedPart` (what the generator
emits, or explicit none), `manualPart` (what is authored, or explicit
none), `enhancementSeam` (required for `hybrid`: extension point /
overlay / hook / port name and its contract), `generatorId` +
generator version (required for `generated` and `hybrid`),
`manualHome` + owner lane (required for `manual-custom` and `hybrid`),
`rationale` (which §2.8.3 criterion decides it), `proofStatus`, and
`migrationTarget` (next class and successor slice, or explicit
`terminal` with reason for a manual aspect that should stay manual).
A capability-level or domain-level roll-up is generated from these
entries, never hand-stated.

#### 2.8.3 Classification criteria

Apply in order; the first criterion that decides is the recorded
rationale:

1. **Derivable without judgment → `generated`.** The output is a
   deterministic function of declared fields (schemas, identities,
   permissions, routes, tables, catalogues, reference). If two authors
   given the same definition must produce identical output, it is
   generated; hand-writing it is duplication.
2. **Judgment, algorithm, or experience → `manual-custom`.** Novel
   business algorithm, strategy/ranking/pricing logic, product
   experience design, purpose/guides/explanation, ownership and
   deprecation decisions. Manual is legitimate only behind a declared
   port/contract so generated surfaces consume it uniformly (§4).
3. **Derivable base + judgment enhancement → `hybrid`.** A generated
   scaffold/contract/form/wiring exists and a named enhancement adds
   behaviour or experience through the seam. Hybrid is the default
   expectation for services, adapters, workflows, and UI — not a
   failure state, and never a licence to edit generated output.
4. **Enhancement rules (hybrid):** enhancement lives only in its
   declared home; base + enhancement merge deterministically and
   conflict fails the build; enhancement cannot widen permission,
   schema, or audience beyond the definition; removing the enhancement
   leaves a working generated base (degraded experience, never broken
   contract), proven by a seam-absent test.
5. **Anti-patterns, each a validator/census defect:** manual copy of a
   derivable output; generated claim without generator or drift proof;
   hybrid with no named seam (that is manual with extra steps);
   classification stated only at capability level hiding a manual
   residue; manual aspect with no rationale, owner, or migration
   target.

#### 2.8.4 Delineation defaults per §2.7 domain and sub-aspect

Defaults are the target classification an instance inherits; an
instance may differ only with recorded rationale (§2.8.3). Every
sub-aspect below is classified in every definition — declared,
explicit `none`, or the definition is incomplete.

| Domain | Sub-aspect | Default | Generated part | Manual / enhancement part |
|---|---|---|---|---|
| API / agent | Operation identity, schemas, errors, limits declaration | generated | Identity, schema projections, coded errors | — (values are declared data, not authored code) |
| API / agent | REST, OpenAPI, MCP tools, A2A agent cards, typed client, catalogue | generated | Every surface from the one operation identity | — |
| API / agent | Examples, guides, purpose | hybrid | Reference examples from schemas/fixtures | Narrative purpose/how-to (manual) |
| Services | Ports, adapter contracts, wiring, dependency graph | generated | Contracts, wiring, catalogue dependency view | — |
| Services | Business algorithm / evaluation logic | manual-custom | — | Algorithm behind declared port (§4.1) |
| Services | Provider/broker adapter | hybrid | Contract, wiring, retry/limit/audit scaffolding | Provider mapping and quirks behind the port |
| Services | Dependency choice | manual-custom | Graph/catalogue generated from declaration | Choice itself, declared by immutable ID |
| Data | Schemas, tables, Zod/Drizzle bindings, migrations | generated | All physical projections (§2.3) | — |
| Data | Entity modelling, lineage meaning | hybrid | Lineage records, data catalogue | Modelling judgment, derivation meaning |
| Data | Retention, residency, classification policy | hybrid | Enforcement, expiry, census | Policy values and legal judgment, declared |
| Data | Seed / reference data | hybrid | Loading, validation, versioning | Curated content |
| Identity / security | Permission matrix, scope catalogue, tenant isolation checks, audit | generated | Matrix, checks, audit records; default-deny | — |
| Identity / security | Roles, auth flows, delegation design | hybrid | Flow wiring, catalogue | Role/flow design judgment, declared |
| Identity / security | Approval judgment (sensitive/HITL) | manual-custom | Routing, attestation, audit generated | Human decision itself; proposer ≠ approver |
| Identity / security | User/tenant provisioning | hybrid | Provisioning wiring, records | Onboarding judgment/exceptions |
| Events / jobs | Event schemas, queue/topic/schedule registration, SLA monitors | generated | Registration, wiring, monitors/alerts | — |
| Events / jobs | Workflow scaffolding (§5.2) | generated | Stage wiring, retry/timeout/cancel, approval gates, tests | — |
| Events / jobs | Workflow stage logic, predicates, compensation | hybrid | Scaffolding and contracts | Stage services, non-declarative predicates (§5.2) |
| Events / jobs | SLA targets, trigger choice | hybrid | Monitors from declared targets | Target/trigger judgment, declared as data |
| Config / deployment | Env schema/example, Docker services, health endpoints, links, effective-config view | generated | All projections; secrets by reference | — |
| Config / deployment | Configuration values, defaults, topology | hybrid | Schema, validation, effective view | Values/topology judgment, externalized (§4.1) |
| Config / deployment | Secret values | manual-custom | Reference, rotation wiring | Value itself, never in definition or repo |
| Config / deployment | Runbook | hybrid | Links, health/proof checks | Narrative procedure |
| UI | Routes, deep links, nav/Ctrl+K, forms, schema components | generated | From surfaces[] + operation schemas | — |
| UI | Product experience, layout, journeys | hybrid | Generated components/contracts, journey tests | Experience design consuming generated contracts |
| UI | Bespoke visualization / interaction | manual-custom | Data/contract generated | Component behind declared seam |
| UI | Copy, guides | hybrid | Labels/reference from definition | Narrative copy |
| Governance | Catalogue, CODEOWNERS/owner-reviews, conformance census, deprecation checks | generated | From ownership (§2.6) + deprecations[] | — |
| Governance | Ownership, hub, conformance-rule decisions | manual-custom | Census/routing generated from declaration | Decision itself, declared metadata |
| Governance | Deprecation / migration judgment | hybrid | Notices, sunset/migration checks | Successor/sunset decision |
| Tests | Mirrored operation/contract/component tests | generated | Every mirrored test from operation identity, schemas, permissions, errors, in tests/supra/<capability>/generated/<level>/ mirroring src/supra/<capability>/generated/ | — |
| Tests | Judgment, algorithm, experience, and journey tests | manual-custom | Catalogue, classification, selection generated from declaration | Test itself in tests/supra/<capability>/custom/<level>/ mirroring src/supra/<capability>/custom/, rationale/owner/migration declared |
| Tests | Generated base plus custom extension | hybrid | Generated base in tests/supra/<capability>/hybrid/<level>/ mirroring src/supra/<capability>/hybrid/, drift-checked, never edited | Custom extension in the same capability hybrid home through named seam only; pair rule, never mixed in one file; class homes per capability, never top-level generated/custom/hybrid |

#### 2.8.5 Census counts

Generated census, per capability, per §2.7 domain, and platform-wide,
from classification entries only — never hand-counted:

- Denominator: applicable aspects (declared; explicit `none` excluded
  and counted separately with reasons).
- Counts and share per class: `generated`, `manual-custom`, `hybrid`,
  and `unclassified` (target zero; any non-zero fails conformance).
- Proven vs residue inside `generated`/`hybrid`: proven-generated
  share is the only number that may be called generated coverage;
  residue is named per aspect with owner/successor.
- Hybrid split: generated sub-parts vs manual sub-parts counted
  separately, so hybrid never inflates generated coverage.
- Manual legitimacy: manual aspects with rationale + owner +
  migration target (or terminal reason) vs without; without fails.
- Deltas per change: class counts before/after; a change that moves
  an aspect toward manual (downgrade) is named with reason, never
  absorbed silently into a baseline.

#### 2.8.6 Validator and conformance

Coded validator errors (planted-invalid proof per code, §10):
`CLASS_UNCLASSIFIED`, `CLASS_GENERATED_NO_GENERATOR`,
`CLASS_GENERATED_DRIFT_UNPROVEN` (claimed proven without planted-drift
evidence), `CLASS_MANUAL_NO_RATIONALE`, `CLASS_MANUAL_NO_OWNER_HOME`,
`CLASS_HYBRID_NO_SEAM`, `CLASS_HYBRID_MANUAL_EDITS_GENERATED`
(enhancement found inside generated output),
`CLASS_HYBRID_WIDENS_DEFINITION` (seam widens permission/schema/
audience), `CLASS_DOWNGRADE_UNAPPROVED` (class moved toward manual
without recorded reason/owner), `CLASS_CENSUS_STALE` (roll-up or
catalogue disagrees with entries). Conformance for a capability:
unclassified zero, every generated/hybrid base drift-checked or named
residue, every manual aspect legitimate per §2.8.5.

#### 2.8.7 Migration custom → hybrid → generated

1. **Custom → hybrid:** declare the aspect, extract the derivable base
   behind a generated contract/scaffold, move the manual residue
   behind the named seam; behaviour unchanged, contract tests prove
   equivalence. This is the first move for scattered operations,
   hand seams, and bespoke UI — it makes the manual part visible and
   bounded before any generator is built.
2. **Hybrid → generated:** when the enhancement becomes derivable
   (declarative primitive, generator feature, binding), generate it,
   prove planted-drift + equivalence, archive the manual seam
   losslessly at zero callers with successor named — never delete
   outright, never keep both paths.
3. **Terminal manual:** algorithm, judgment, experience, and narrative
   aspects may declare `migrationTarget: terminal` with rationale;
   terminal is a decision reviewed on touch, not a grandfathered
   exemption, and census keeps counting it manual.
4. **No big-bang, no parallel path:** migration rides each capability's
   next definition slice (§2.6 rule); census delta before/after in the
   same change; an aspect is never both hand-maintained and generated
   during migration — the seam is the only bridge, and it is declared.

### 2.9 Authoring form, format, and schema stack (decided 2026-12-30)

One authoring entry: `defineCapability`, with operations as a
subsection; `defineOperation` is internal/migration only (extracted
as-is, then subsumed); surfaces/blocks/pipelines are declared
sections, not separate `define*` definitions (solution §16.7).
Authored as a typed TypeScript object via the hybrid creator; the
canonical interchange form is generated JSON Schema (solution §16.8).
Zod end to end — Hono zod validator, drizzle-zod, zod-openapi,
Zod → JSON Schema, MCP SDK native Zod; no `zod-mcp` package, the kit
generates MCP registration (solution §16.9). A2A agent cards are a
generated projection of identity/operations/permissions (solution
§16.2). Ownership metadata (§2.6) and classification (§2.8) are
decided requirements (Venus 2026-12-30 22:51 EST), fail-closed:
missing ownership/classification/permission denies.

## 3. Normative requirements

1. One field-level schema per operation is the single definition; API and
   MCP surfaces carry the exact same operation string after their prefix
   and bind consumers by immutable identity.
2. Cross-boundary consumption is through generated surfaces only:
   versioned API paths, parallel MCP surface over shared services,
   generated client and catalogue by operation identity. No deep imports,
   no reading another capability's tables, no intermediary aliases.
3. Auth scope, errors, pagination, idempotency, versioning, audit, quota,
   and tool annotations are part of the definition, not hand-written per
   surface.
4. Mutating receivers are idempotent; retries use bounded backoff with
   jitter; circuit breakers and rate limits protect every external
   connector.
5. Events are structured, correlation-identified, schema-validated;
   consumers tolerate additive change and reject unknown critical fields
   by name.
6. Advertised surfaces are implemented surfaces: a documented operation
   that does not answer at runtime is a defect, pinned by runtime tests.
7. Until a surface's generator lands, that surface is named residue with
   its owner — never claimed generated, never filled by a new manual file.
8. Agentic-first (§2.5) is normative: execution kind declared, deterministic
   capabilities agent-consumable by construction, agentic stages fully
   declared; an undeclared agent surface or tool access outside the
   built-in MCP client fails validation by coded error.
9. Free/open-source only: a definition, binding, or generator dependency
   on commercial technology fails validation/disposition review;
   commercial options are listed and rejected on cost (solution §9.5).
10. Technology neutrality (§2.3) is normative: a definition field
    carrying a framework/ORM/runtime/vendor concept fails validation by
    coded error; hub/product identity is metadata, never a behavioural
    branch in core, generator, or validator.
11. All-generated completeness (§2.7) is normative: every row declared
    or explicit `none` with reason, reference always generated,
    hand-written purpose/guides/explanation only; a hand-maintained
    generated output or hand-written reference fails validation/census.
12. Classification (§2.8) is normative: every aspect/sub-aspect is
    `generated`, `manual-custom`, or `hybrid` with generated part,
    manual part, seam, rationale, proof status, and migration target
    declared; unclassified, generated-without-proof, hybrid-without-
    seam, and manual-without-rationale fail validation by coded error.
    Nothing is claimed fully generated or fully custom at capability
    level — the per-aspect census is the claim.

## 4. Business logic, rules, and evaluations

### 4.1 Three homes, exactly one per rule

1. **Declarative definition/configuration** — parameters and predicates
   stated as data: universe/criteria, thresholds, strategy parameters,
   risk limits, schedules, entitlements, approval rules, effective dates.
   Externalized, UX-manageable through generated configuration surfaces,
   versioned with the definition, validated by schema.
2. **Custom deterministic service behind a declared port** — algorithms:
   pricing/Greeks, ranking, strategy construction, evaluation scoring,
   novel predicates. Authored once in the capability home; the definition
   names the service.
3. **Adapters behind ports** — broker/provider/data access; neutrality
   preserved, no silent fallback, fallback/derived data labelled.

### 4.2 Dispatch flow

Generated gateway resolves verified caller (user, tenant, broker,
delegation — never client-supplied), enforces
permission/approval/entitlement/limits, validates input against the
definition schema, dispatches directly to the named service with verified
context; generated projection strips undeclared fields, records the run,
and generated report/delivery surfaces serve it. AI agents author/review
definitions, rules, and custom logic and diagnose failures; runtime
business evaluation is deterministic and replayable — no free-form model
call inside generation or evaluation.

## 5. Workflows

### 5.1 Declaration

Each workflow declares: immutable id, version, trigger
(operation/schedule/event/manual), input/output schemas, stages (stage
id, operation ref by immutable ID, input/output mapping), branching
predicates (declarative rule refs), fan-out/fan-in (shard key, join
policy), timers/waits, human-approval steps (proposer ≠ approver),
retry/timeout/cancel policy per stage, compensation per mutating stage,
error paths (coded error → route/retry/refuse), idempotency keys, record
kinds, residency, proof journey.

### 5.2 Boundaries and generation

SupraTik decides when; SupraQue carries signals/events and executes
nothing; SupraFlo is the only executor. No workflow logic in agents or
Durable Objects for deterministic work. Generated: registration, stage
wiring, schema/mapping validation, execution scaffolding,
retry/timeout/cancel/pause/resume/replay controls, approval gates, timer
registration, ledger/telemetry, notifications/reports, contract/property
tests, census. Custom: stage business services, non-declarative
predicates, strategy evaluation, compensation logic — each behind a
declared port, retired into declarative primitives when covered.

## 6. Versioning

1. The definition carries `definitionVersion` (schema version of this
   standard); the capability carries its own semantic version.
2. Additive optional fields are minor. Removing/renaming a field,
   narrowing a schema, changing permission/audience/payment, or changing
   an immutable operation/workflow identity is major: successor
   definition, consumer migration in the same change, generated census
   delta — never an alias.
3. A running schedule/workflow keeps the definition version it started
   with. The validator rejects an unknown major version by coded error;
   generators declare the definition versions they consume.

## 7. How SupraKit uses this standard

1. **Creator:** the typed builder and scaffolding encode §2 sections;
   incomplete definition is a type error or coded validator error at
   creation.
2. **Generator:** generators consume declared sections and produce the
   surface matrix in the SupraKit solution §6, emitting technology
   bindings from the canonical model (§2.3); each generator declares
   consumed definition versions (§6.3) and the binding technology it
   emits — technology choice is configuration, never hard-coded into
   canonical output.
3. **Validator:** the executable schema/validator is the mechanical form
   of this standard; every rule here maps to a coded error or a named
   gap (§10).
4. **Operator:** configuration, schedules, events, and runbook sections
   generate operator surfaces; nothing operator-visible is hand-listed.
5. **Consumer:** operations generate API/MCP/client/Copilot surfaces by
   immutable identity; consumers never read the definition directly
   across boundaries.
6. **Agentic:** creator/validator serve agent authors identically;
   consumer surface includes the built-in MCP client; operator surface
   includes agent budgets/approvals/audit (solution §1.4, §3.6).
7. SupraKit carries the executable form; this standard remains normative.
   Divergence between schema and standard is a defect in whichever moved
   without the other, caught by the §10 pin.

## 8. Consolidation method — flawless and additive

No document is combined by summary. Before any consolidation edit:

1. **Census:** every normative statement about capability definition
   across all documents inventoried with exact location (file, section,
   line).
2. **Classification:** each statement marked move-to-standard /
   point-to-standard / duplicate-to-remove / conflict-to-owner.
3. **Traceability matrix:** old location → new section number; counts
   before/after; nothing silently dropped.
4. **Additive only:** consolidation adds structure and missing sections;
   it deletes nothing unique. Conflicts go to the owner, never resolved
   silently.
5. **Pointer replacement:** source documents keep one pointer line;
   restated fields/rules are removed only after the traceability matrix
   proves the statement lives here.
6. **Proof:** singularity pin (§10) green; census delta reported;
   §15 PASS/BLOCKED gate.

## 9. Census of documents to update (file level, origin/main)

Read-only census 2026-12-29, `git grep` on origin/main `982cc805` for
"capability definition / defineOperation" under `docs/`. Statement-level census completed in §9.5 (v1.0.0); owner confirmation per statement remains §8 precondition before edits. Each file below is
classified during census; expected disposition in parentheses is a
hypothesis to verify, not a finding.

### 9.1 Normative and solution documents (move/point expected)

1. `docs/architecture/solution/suprahub-solution.md` — interim normative
   §5; becomes pointer + composition only.
2. `docs/architecture/standards/standards.md` and
   `docs/architecture/standards/index.md` — aspect 3 pointer updates to
   this standard in the landing PR.
3. `docs/architecture/standards/generation-standard.md` — reconciled as
   pointer where true overlap is proven.
4. `docs/architecture/enterprise/ADD.md`,
   `docs/architecture/enterprise/capability-flow.md` — definition
   fragments move or point.
5. Solution documents carrying definition fragments:
   `supradoc-solution.md`, `supraflo-solution.md`,
   `supraops-solution.md`, `suprapod-solution.md`,
   `suprarsi-solution.md`, `supravia-solution.md`,
   `docs/architecture/solution/README.md`.

### 9.2 Capability and process documents (point expected)

1. `docs/supra/suprareg.md`, `docs/supra/supravia.md`,
   `docs/supra/supraops.md`, `docs/supra/supralab.md`,
   `docs/supra/suprarsi.md`, `docs/supra/suprasoc.md`.
2. SupraWays: `supradoc-supraway.md`, `supraops-supraway.md`,
   `suprasoc-supraway.md`, `supravia-supraway.md`.
3. `docs/agents/gitops.md`,
   `docs/architecture/domains/cicd/machinery-reference.md`,
   `docs/architecture/domains/code/09-api-standards.md`,
   `10-mcp-standards.md`, `11-coding-and-naming.md`,
   `docs/architecture/foundations/terminology/README.md`.

### 9.3 Plans and records (classify; history may stay)

1. `docs/plans/supraops/fully-generative-ai-sdlc-plan.md` — plan points
   here for rules, owns gaps/sequence/proof.
2. `docs/plans/one-agent-platform-2026-12-02.md`,
   `docs/plans/suprarsi-plan.md` — classify current vs. historical.
3. `docs/architecture/domains/security/todo/records/rsi-governance-1774.md`
   — record; classify, likely no edit.

### 9.4 Pattern and standards alignment (point, verify no contradiction)

`docs/architecture/patterns/README.md` and `index.md`;
`docs/architecture/standards/options-gof-grasp-solid-3186.md`;
enterprise/agentic/data/identity-security/observability/QA/UX standards
in `docs/architecture/standards/`. The SupraKit solution §4 pattern basis
points to these; census verifies alignment, duplicates removed only with
traceability.


### 9.5 Statement-level census and traceability matrix (v1.0.0)

Method: `git grep -i -n -E "capability definition|defineOperation|operationId|one definition" origin/main -- docs`
on origin/main `982cc805`, 2026-12-29. Result: **31 files, 136 matching lines**.
Every matching line is inventoried below with disposition and target section in this standard.
Classification is mechanical first pass; owner review confirms move/point/conflict per statement
before any consolidation edit (§8). Counts: move-then-point 22,
point-to-standard 102,
classify-history 12. Unmapped: 0.

| # | Source file:line | Statement (truncated) | Disposition | Target |
|---|---|---|---|---|
| 1 | `docs/agents/gitops.md:923` | Generation: <generated — derived from the one definition, evidence named \| behavior — generation does not cover this surface, reason named \| not-applicable —  | point-to-standard | §2 One definition |
| 2 | `docs/agents/gitops.md:2076` | conforming `defineDoor`/`defineOperation` declaration (every | point-to-standard | §2.2 Identity/operations |
| 3 | `docs/agents/gitops.md:2111` | Author the surface once in the capability definition | point-to-standard | §2 One definition |
| 4 | `docs/agents/gitops.md:2130` | scopes from the capability definition without loading its barrel | point-to-standard | §2 One definition |
| 5 | `docs/architecture/domains/cicd/machinery-reference.md:493` | defineDoor/defineOperation declaration; retired entries, | point-to-standard | §2.2 Identity/operations |
| 6 | `docs/architecture/domains/code/09-api-standards.md:172` | from the one `defineOperation` definition and registered through | point-to-standard | §2.2 Identity/operations |
| 7 | `docs/architecture/domains/code/09-api-standards.md:173` | the Hono middleware gateway (`registerApiOperations`); no grandfathered names: an authored apiName/mcpName is rejected by Policy Gate check (u), a non-canonical | point-to-standard | §2.2 Identity/operations |
| 8 | `docs/architecture/domains/code/10-mcp-standards.md:108` | generated from the same `defineOperation` definition and registered | point-to-standard | §2.2 Identity/operations |
| 9 | `docs/architecture/domains/code/11-coding-and-naming.md:172` | are named `defineOperation`, `registerApiOperations`, | point-to-standard | §2.2 Identity/operations |
| 10 | `docs/architecture/domains/security/todo/records/rsi-governance-1774.md:3` | Completes the RSI governance capability definition that the business | classify-history | §4 Business logic |
| 11 | `docs/architecture/enterprise/ADD.md:503` | This table ties each independently documented view in section 5.4 to the Supra capability boundary and accountable platform. The hub and capability definition i | point-to-standard | §2 One definition |
| 12 | `docs/architecture/enterprise/capability-flow.md:149` | \| SupraReg \| Catalogue definitions, selection metadata \| Adapters, data, execution \| Capability definitions \| | point-to-standard | §2 One definition |
| 13 | `docs/architecture/foundations/terminology/README.md:72` | \| SupraKit      \| Toolkit capability: reusable kits/scaffolds generated from capability definitions.                                                           | point-to-standard | §7 SupraKit use |
| 14 | `docs/architecture/foundations/terminology/README.md:295` | Reusable kits and scaffolds generated from capability definitions. | point-to-standard | §2 One definition |
| 15 | `docs/architecture/foundations/terminology/README.md:301` | ## 6. Capability definitions and generated surfaces | point-to-standard | §2 One definition |
| 16 | `docs/architecture/foundations/terminology/README.md:307` | \| gateway               \| The one Hono middleware gateway. One capability definition registers through it; validation, tenant/user/broker checks, limits, rate | point-to-standard | §2 One definition |
| 17 | `docs/architecture/foundations/terminology/README.md:308` | \| defineSurface         \| Declaration of a generated surface (API/MCP/UI/client/test) derived from capability definition; surfaces never hand-built.           | point-to-standard | §3 Normative |
| 18 | `docs/architecture/foundations/terminology/README.md:310` | \| capability definition \| The one declaration (identity, schema, permission, service) every surface derives from.                                              | point-to-standard | §2 One definition |
| 19 | `docs/architecture/foundations/terminology/README.md:438` | \| Hono (+ cloudflare-workers, node-server adapters) \| gateway framework      \| The one middleware gateway: validation, tenant/user/broker checks, limits, aud | point-to-standard | §2 One definition |
| 20 | `docs/architecture/foundations/terminology/README.md:456` | \| MCP SDK (client/server), @hono/mcp \| agent protocol \| Protocol-only capability consumption by agents \| Agent to MCP server to gateway-registered capabilit | point-to-standard | §3 Normative |
| 21 | `docs/architecture/foundations/terminology/README.md:506` | \| GraphQL                         \| query surface \| Generated query surface where required \| Derived from the capability definition; never a second definiti | point-to-standard | §3 Normative |
| 22 | `docs/architecture/foundations/terminology/README.md:524` | Generation terminology covers capability definitions, surface definitions, generators, generated output, canonical names, and derived censuses. Generation is go | point-to-standard | §2 One definition |
| 23 | `docs/architecture/foundations/terminology/README.md:530` | \| Capability definition    \| definition         \| Single declaration from which surfaces derive \| Gateway registration                   \| | point-to-standard | §2 One definition |
| 24 | `docs/architecture/foundations/terminology/README.md:592` | \| `docs/architecture/foundations/`                  \|    36 \| Foundations incl. this glossary                        \| Defines terms; one definition each    | point-to-standard | §2 One definition |
| 25 | `docs/architecture/foundations/terminology/README.md:632` | \| door / doors                          \| gateway (one Hono middleware gateway; capability definition) \| 2,568 / 207 \| 3,400 / 658 \| 2,478 / 470 \| | point-to-standard | §2 One definition |
| 26 | `docs/architecture/foundations/terminology/README.md:637` | \| defineDoor / registerDoors / handDoor \| capability definition registered through gateway             \|     70 / 31 \|       5 / 2 \|       8 / 2 \| | point-to-standard | §2 One definition |
| 27 | `docs/architecture/foundations/terminology/README.md:690` | capability or capability definition. | point-to-standard | §2 One definition |
| 28 | `docs/architecture/foundations/terminology/README.md:760` | Channels: API (non-agents, gateway), MCP (agents, protocol only), UI/UX (human, consumes API), CLI (operator), webhook/event (SupraQue/SupraPub), Slack/chat (no | point-to-standard | §3 Normative |
| 29 | `docs/architecture/foundations/terminology/README.md:782` | Gateway, capability definition, defineSurface, canonical api_ name, contract. Technologies: Hono, zod-openapi, OpenAPI, Scalar, generated client. | point-to-standard | §2 One definition |
| 30 | `docs/architecture/foundations/terminology/README.md:806` | Capability definition, defineSurface, generator, generated, census, canonical name. Generated output regenerated, never hand-edited; proof compares source/gener | point-to-standard | §3 Normative |
| 31 | `docs/architecture/solution/README.md:17` | - Capability definition/ownership — `docs/supra/<cap>.md`. | point-to-standard | §2 One definition |
| 32 | `docs/architecture/solution/supradoc-solution.md:4` | capability definition: `docs/supra/supradoc.md`). | point-to-standard | §2 One definition |
| 33 | `docs/architecture/solution/supradoc-solution.md:137` | \| 1 \| Capability definition + engine home (`docs/supra/supradoc.md`, `src/supra/supradoc/`) \| landed (#7139/#7152) \| | point-to-standard | §2 One definition |
| 34 | `docs/architecture/solution/supraflo-solution.md:124` | `operations.ts` calls `defineOperation`, so canonical API/MCP naming, | point-to-standard | §2.2 Identity/operations |
| 35 | `docs/architecture/solution/suprahub-solution.md:23` | This is a capability factory: one definition launches and operates paid | move-then-point | §2 One definition |
| 36 | `docs/architecture/solution/suprahub-solution.md:72` | validator-shaped capability definition, `gen:all`/`gen:check` six generators | move-then-point | §2 One definition |
| 37 | `docs/architecture/solution/suprahub-solution.md:118` | - **One of everything.** One definition, one generator, one gateway, one | move-then-point | §2 One definition |
| 38 | `docs/architecture/solution/suprahub-solution.md:131` | - **Generation over hand maintenance.** A human authors one definition, | move-then-point | §2 One definition |
| 39 | `docs/architecture/solution/suprahub-solution.md:141` | MCP-native (generated API + MCP surfaces from the one definition, | move-then-point | §2 One definition |
| 40 | `docs/architecture/solution/suprahub-solution.md:219` | \| SupraVia   \| Integration: the one definition model, generated API and MCP surfaces, and the Hono middleware gateway.                                         | move-then-point | §2 One definition |
| 41 | `docs/architecture/solution/suprahub-solution.md:284` | ## 5. The one definition | move-then-point | §2 One definition |
| 42 | `docs/architecture/solution/suprahub-solution.md:287` | barrel, as one definition. Nothing else re-declares any part of it. The | move-then-point | §2 One definition |
| 43 | `docs/architecture/solution/suprahub-solution.md:295` | - **Operations** — one `defineOperation` per operation, evolved from the | move-then-point | §2.2 Identity/operations |
| 44 | `docs/architecture/solution/suprahub-solution.md:405` | registered in SupraReg from the capability definition; an unregistered | move-then-point | §2 One definition |
| 45 | `docs/architecture/solution/suprahub-solution.md:411` | - Grandfathered live names are recorded once in the one definition, | move-then-point | §2 One definition |
| 46 | `docs/architecture/solution/suprahub-solution.md:418` | - Survivor framework names are `defineOperation`, | move-then-point | §2.2 Identity/operations |
| 47 | `docs/architecture/solution/suprahub-solution.md:422` | - The SupraReg catalogue is derived from the one definition, never a | move-then-point | §3 Normative |
| 48 | `docs/architecture/solution/suprahub-solution.md:459` | data field of the one definition (#8695); migrations and zod shapes | move-then-point | §2 One definition |
| 49 | `docs/architecture/solution/suprahub-solution.md:464` | extends that derivation inside the one definition — never the raw | move-then-point | §3 Normative |
| 50 | `docs/architecture/solution/suprahub-solution.md:480` | One pipeline generates every surface from the one definition. The CTO is | move-then-point | §2 One definition |
| 51 | `docs/architecture/solution/suprahub-solution.md:518` | Every surface generates from the one definition, or is named residue in | move-then-point | §2 One definition |
| 52 | `docs/architecture/solution/suprahub-solution.md:534` | \| Capability, hub, identity                     \| Capability definition                 \| SupraReg registration, catalogue entry                     \| Hand  | move-then-point | §2 One definition |
| 53 | `docs/architecture/solution/suprahub-solution.md:679` | Generation is build-time; the gateway is runtime. One definition is | move-then-point | §2 One definition |
| 54 | `docs/architecture/solution/suprahub-solution.md:764` | 3. Conflicts are prevented by mechanism: one definition generates | move-then-point | §2 One definition |
| 55 | `docs/architecture/solution/suprahub-solution.md:996` | \| One definition                               \| Identity, data, interface, and test fields joining                                                            | move-then-point | §2 One definition |
| 56 | `docs/architecture/solution/suprahub-solution.md:1047` | \| 3   \| Define once                                           \| Intent, data, surfaces                            \| One definition in the capability home: i | move-then-point | §2 One definition |
| 57 | `docs/architecture/solution/supraops-solution.md:19` | - One definition per capability in its folder, registered in | point-to-standard | §2 One definition |
| 58 | `docs/architecture/solution/supraops-solution.md:53` | operationId, credential audience/TTL. Declared = registered | point-to-standard | §2.2 Identity/operations |
| 59 | `docs/architecture/solution/supraops-solution.md:172` | \| Capability definition \| `src/supra/<capability>/` \| Capability owner; SupraOps contract \| Authored once \| | point-to-standard | §2 One definition |
| 60 | `docs/architecture/solution/suprapod-solution.md:4` | conforms to the enterprise architecture. Capability definition: | point-to-standard | §2 One definition |
| 61 | `docs/architecture/solution/suprarsi-solution.md:243` | \| 1 \| Capability definition + design record (this doc, suprahub.md registration) \| in this PR (#7592) \| | point-to-standard | §2 One definition |
| 62 | `docs/architecture/solution/supravia-solution.md:4` | Program #7665). Capability definition: | point-to-standard | §2 One definition |
| 63 | `docs/architecture/solution/supravia-solution.md:29` | 1. **One of everything.** One definition, one name, one schema, one | point-to-standard | §2 One definition |
| 64 | `docs/architecture/solution/supravia-solution.md:48` | An operation is one definition in its owning capability's existing home | point-to-standard | §2.2 Identity/operations |
| 65 | `docs/architecture/solution/supravia-solution.md:190` | ### The one definition generates the path | point-to-standard | §2 One definition |
| 66 | `docs/architecture/solution/supravia-solution.md:239` | typed client is callable and generated from the one definition | point-to-standard | §2 One definition |
| 67 | `docs/architecture/solution/supravia-solution.md:287` | MCP tool schema, OpenAPI, and catalogue derive from that one definition; | point-to-standard | §2 One definition |
| 68 | `docs/architecture/solution/supravia-solution.md:303` | - one definition per operation; generated spec == registered routes | point-to-standard | §2.2 Identity/operations |
| 69 | `docs/architecture/solution/supravia-solution.md:331` | route + MCP + catalogue generated from the one definition, projection | point-to-standard | §2 One definition |
| 70 | `docs/architecture/solution/supravia-solution.md:515` | immutable generated `operationId` (`api_<slug>_<operation>`, | point-to-standard | §2.2 Identity/operations |
| 71 | `docs/architecture/solution/supravia-solution.md:516` | `mcp_<slug>_<operation>`; no grandfathered names — Policy Gate (u) rejects authored names, defineOperation and the generator refuse non-canonical names). | point-to-standard | §2.2 Identity/operations |
| 72 | `docs/architecture/solution/supravia-solution.md:520` | caller-supplied `operationId`) are refused at load. First family: | point-to-standard | §2.2 Identity/operations |
| 73 | `docs/architecture/standards/index.md:58` | \| (u) capability-definition manual surface \| [SupraHub Solution](../solution/suprahub-solution.md) — capability definition + process/manual-surface gate \| `s | point-to-standard | §2 One definition |
| 74 | `docs/plans/one-agent-platform-2026-12-02.md:365` | - **SupraTap** (ingestion), **SupraKno** (knowledge), **SupraCap** (capital), **SupraRes** (research/simulation), **SupraSim** (simulation), **SupraPay** (payme | classify-history | §2 One definition |
| 75 | `docs/plans/supraops/fully-generative-ai-sdlc-plan.md:59` | `defineOperation` alone cannot do this. It is one section of the capability | classify-history | §2.2 Identity/operations |
| 76 | `docs/plans/supraops/fully-generative-ai-sdlc-plan.md:70` | \| Capability definitions \| 1 validator-shaped definition (StockHub) \| 31–32 capabilities without one; denominator unreconciled — 32 ownable capabilities in ` | classify-history | §2 One definition |
| 77 | `docs/plans/supraops/fully-generative-ai-sdlc-plan.md:76` | \| Navigation / Ctrl+K \| 220 generated entries; 158 deep links \| Generated from hand-authored `nav-config.json`, not capability definitions \| | classify-history | §2 One definition |
| 78 | `docs/plans/supraops/fully-generative-ai-sdlc-plan.md:112` | shape, catalogue `defineOperation`, and uniform `*_OPERATIONS` are not one | classify-history | §2.2 Identity/operations |
| 79 | `docs/plans/supraops/fully-generative-ai-sdlc-plan.md:155` | ### 4.1 One joined capability definition (solution §5) | classify-history | §2 One definition |
| 80 | `docs/plans/supraops/fully-generative-ai-sdlc-plan.md:165` | operations,      // defineOperation per operation (below) | classify-history | §2.2 Identity/operations |
| 81 | `docs/plans/supraops/fully-generative-ai-sdlc-plan.md:297` | \| §3 Composition — domain \| Domain capabilities composed per solution; definitions absent for most \| Capability homes \| Family owners; CTO review \| #8116 \ | classify-history | §2 One definition |
| 82 | `docs/plans/supraops/fully-generative-ai-sdlc-plan.md:299` | \| §5 One definition \| Authoritative definition exists in solution; instances 1/32–33, shapes unjoined, validator denominator missing \| SupraOps + SupraVia +  | classify-history | §2 One definition |
| 83 | `docs/plans/supraops/fully-generative-ai-sdlc-plan.md:409` | 1. **Join the definition.** Extend the existing `defineOperation` and | classify-history | §2.2 Identity/operations |
| 84 | `docs/plans/suprarsi-plan.md:3` | Gateway #8769: browser operations defined once with `defineOperation`, MCP through `registerMcpOperations`; baseline `docs/architecture/solution/suprahub-soluti | classify-history | §2.2 Identity/operations |
| 85 | `docs/supra/supralab.md:93` | state the one definition, the one implementation, the reused surfaces, and the | point-to-standard | §2 One definition |
| 86 | `docs/supra/supralab.md:115` | ## 2. Capability definitions | point-to-standard | §2 One definition |
| 87 | `docs/supra/supraops.md:25` | SupraOps CI enforces the capability definition in the one SupraHub solution baseline | point-to-standard | §2 One definition |
| 88 | `docs/supra/supraops.md:31` | defineDoor/defineOperation declarations, and retired | point-to-standard | §2.2 Identity/operations |
| 89 | `docs/supra/supraops.md:65` | SupraVia gateway is runtime: one definition per capability | point-to-standard | §2 One definition |
| 90 | `docs/supra/supraops.md:93` | the default-deny permission matrix from the one definition. | point-to-standard | §2 One definition |
| 91 | `docs/supra/supraops.md:98` | audit, and immutable operationId wait for #8578 definition | point-to-standard | §2.2 Identity/operations |
| 92 | `docs/supra/supraops.md:304` | 3. Conflicts are prevented by mechanism. One definition | point-to-standard | §2 One definition |
| 93 | `docs/supra/supraops.md:1675` | SupraOps executes generated unique URLs: `npm run gen:all` regenerates nav/deep-link/action catalogs from the one definition, `gen:check` fails on drift or dupl | point-to-standard | §2 One definition |
| 94 | `docs/supra/suprareg.md:9` | ## Capability definition (#8695) | point-to-standard | §2 One definition |
| 95 | `docs/supra/suprareg.md:12` | one. Capabilities author one definition in their home | point-to-standard | §2 One definition |
| 96 | `docs/supra/suprareg.md:323` | through the one definition/implementation rule, and maintainable through the | point-to-standard | §4 Business logic |
| 97 | `docs/supra/suprareg.md:450` | one definition + one Zod schema generating API/MCP/OpenAPI/client/ | point-to-standard | §2 One definition |
| 98 | `docs/supra/suprarsi.md:100` | - Capability definition and registration (owner rulings 2026-12-11/12, #7591): | point-to-standard | §2 One definition |
| 99 | `docs/supra/suprarsi.md:134` | named refusals, reusable through the one definition/implementation rule, and | point-to-standard | §4 Business logic |
| 100 | `docs/supra/suprasoc.md:109` | through the one definition/implementation rule, and maintainable through the | point-to-standard | §4 Business logic |
| 101 | `docs/supra/suprasoc.md:176` | Gateway #8769: the five biz/tenant operations are defineOperation definitions; registerApiOperations/registerMcpOperations generate REST+MCP, no doors. | point-to-standard | §2.2 Identity/operations |
| 102 | `docs/supra/supravia.md:43` | - One definition: `defineOperation` | point-to-standard | §2.2 Identity/operations |
| 103 | `docs/supra/supravia.md:44` | (`src/supra/supravia/gateway/defineOperation.ts`, evolved from | point-to-standard | §2.2 Identity/operations |
| 104 | `docs/supra/supravia.md:60` | (index-list) REST+MCP on the one definition; their hand | point-to-standard | §2 One definition |
| 105 | `docs/supra/supravia.md:63` | screener definitions renamed onto `defineOperation` / | point-to-standard | §2.2 Identity/operations |
| 106 | `docs/supra/supravia.md:76` | projections of the one definition (`operationCatalogueDeclaration`), | point-to-standard | §2.2 Identity/operations |
| 107 | `docs/supra/supravia.md:193` | generated-index route model (supravia-SW-3, #7835): one definition | point-to-standard | §2 One definition |
| 108 | `docs/supra/supravia.md:213` | generated screener): the one definition in SupraRes doors carries | point-to-standard | §2 One definition |
| 109 | `docs/supra/supravia.md:337` | through the one definition/implementation rule, and maintainable through the | point-to-standard | §4 Business logic |
| 110 | `docs/supra/supravia.md:512` | `defineOperation` is the one operation definition (evolved from `defineDoor`, #8769): `schema` | point-to-standard | §2.2 Identity/operations |
| 111 | `docs/supra/supravia.md:516` | immutable generated `operationId` (`api_<slug>_<operation>`, | point-to-standard | §2.2 Identity/operations |
| 112 | `docs/supra/supravia.md:521` | caller-supplied `operationId`) are refused at load. First family: | point-to-standard | §2.2 Identity/operations |
| 113 | `docs/supra/supravia.md:531` | SupraPub family migrated onto the one definition (#8741): the 13 | point-to-standard | §2 One definition |
| 114 | `docs/supra/supravia.md:532` | `api_pub_*`/`mcp_pub_*` operations are `defineOperation` definitions (canonical names, permission from the one access declaration SupraSec static | point-to-standard | §2.2 Identity/operations |
| 115 | `docs/supra/supraways/supradoc-supraway.md:5` | Capability definition: [`docs/supra/supradoc.md`](../supradoc.md). | point-to-standard | §2 One definition |
| 116 | `docs/supra/supraways/supraops-supraway.md:44` | Declare once with a conforming defineDoor/defineOperation or not at | point-to-standard | §2.2 Identity/operations |
| 117 | `docs/supra/supraways/suprasoc-supraway.md:30` | capability definition; the one generator + gateway registrar + | point-to-standard | §2 One definition |
| 118 | `docs/supra/supraways/suprasoc-supraway.md:37` | Gateway #8769: one definition generates api_soc_/mcp_soc_ surfaces through the Hono middleware gateway. | point-to-standard | §2 One definition |
| 119 | `docs/supra/supraways/supravia-supraway.md:44` | Everything else is generated from that one definition: the REST | point-to-standard | §2 One definition |
| 120 | `docs/supra/supraways/supravia-supraway.md:107` | (one definition, generated outputs match, projection strips, | point-to-standard | §2 One definition |
| 121 | `docs/supra/supraways/supravia-supraway.md:119` | The one way to serve an API route (P2, #1024, programme #6439): the route is a framework-free contract handler (`src/api/handlers/` — `ApiRequest` in, `ApiRespo | point-to-standard | §2 One definition |
| 122 | `docs/supra/supraways/supravia-supraway.md:192` | the one definition, so a rename regenerates route, spec, | point-to-standard | §2 One definition |
| 123 | `docs/supra/supraways/supravia-supraway.md:201` | can generate; one definition, every spelling derived. | point-to-standard | §2 One definition |
| 124 | `docs/supra/supraways/supravia-supraway.md:281` | generated client from the one definition, drift-pinned, | point-to-standard | §2 One definition |
| 125 | `docs/supra/supraways/supravia-supraway.md:323` | ### Gateway operations — one definition per operation (supravia-SW-11) | point-to-standard | §2.2 Identity/operations |
| 126 | `docs/supra/supraways/supravia-supraway.md:334` | operationId, SupraAud sink with allow/deny, proposer ≠ approver, | point-to-standard | §2.2 Identity/operations |
| 127 | `docs/supra/supraways/supravia-supraway.md:356` | export const stockEvaluateDoor = defineOperation({ | point-to-standard | §2.2 Identity/operations |
| 128 | `docs/supra/supraways/supravia-supraway.md:357` | operationId: 'stock.evaluate',       // immutable; consumers bind by this | point-to-standard | §2.2 Identity/operations |
| 129 | `docs/supra/supraways/supravia-supraway.md:369` | Fields: `operationId` (immutable identity; consumers bind by | point-to-standard | §2.2 Identity/operations |
| 130 | `docs/supra/supraways/supravia-supraway.md:381` | operations: approval is bound to the operationId and the proposer | point-to-standard | §2.2 Identity/operations |
| 131 | `docs/supra/supraways/supravia-supraway.md:389` | — `defineOperation` plus the one registration loop (`registerMcpOperations`) — | point-to-standard | §2.2 Identity/operations |
| 132 | `docs/supra/supraways/supravia-supraway.md:396` | `defineOperation`/`registerMcpOperations` via the narrow `@supra/via/doors` | point-to-standard | §2.2 Identity/operations |
| 133 | `docs/supra/supraways/supravia-supraway.md:464` | Declare once with `defineOperation`, register through `registerMcpOperations`: | point-to-standard | §2.2 Identity/operations |
| 134 | `docs/supra/supraways/supravia-supraway.md:569` | `defineOperation` is the one operation definition: `schema` | point-to-standard | §2.2 Identity/operations |
| 135 | `docs/supra/supraways/supravia-supraway.md:573` | immutable generated `operationId` (`api_<slug>_<operation>`, | point-to-standard | §2.2 Identity/operations |
| 136 | `docs/supra/supraways/supravia-supraway.md:578` | caller-supplied `operationId`) are refused at load. First family: | point-to-standard | §2.2 Identity/operations |

## 10. Enforcement

1. **Validator:** `npm run validate:definitions` validates every authored
   definition fail-closed with coded errors in SupraOps QA CI before
   generation. Current state, never blended with target: SupraOps QA is
   not a required check today, so an invalid definition does not by
   itself block merge. Target: validator/aggregator required, planted
   invalid-definition proof per coded error, invalid or missing
   definition blocks generation, consumption, and merge by name.
2. **Rule registry (target):** machine-readable registry in the SupraOps
   definition pipeline — rule ID, applicability, generator, validator,
   gate, evidence, waiver (owner/reason/compensating control/expiry);
   one planted violation per rule failing by name in CI; generated
   conformance census (numerator/denominator per rule).
3. **Singularity pin (target):** CI fails if definition fields/rules
   reappear outside this standard, or if executable schema and standard
   diverge.
4. **Generation drift:** `gen:all`/`gen:check` same registry set; drift
   fails the build.
5. **Technology-neutrality pin (target):** CI census proves no
   framework/ORM/runtime/vendor concept in definition fields or the
   SupraKit core, and every binding TCK-green in the compatibility
   matrix (SupraKit solution §9.2–§9.3).
6. **Classification census (target):** generated per §2.8.5 —
   unclassified zero, proven-generated vs residue split, hybrid split
   counted separately, manual legitimacy checked, downgrades named;
   validator codes §2.8.6 each with planted-invalid proof. Until the
   census generator lands, classification counts are named residue,
   never hand-counted and called generated.

## 11. Acceptance for this standard

Statement-level census and traceability matrix complete with counts;
every §9 file classified and updated to move/point with proof; singularity
pin green in required CI; validator required with planted proof;
catalogue aspect 3 pointing here; owner approval of conflicts resolved.
Until then: not holistic/accepted; document shipped v1.6.0 per OI-006
(decided 2026-12-29, Venus), code/consolidation after pr-closure.


### 9.6 ADD.md and guidelines census — traceability (v1.3.0)

Baseline origin/main `982cc805`. Census read-only; every item below mapped
to SupraKit section, open item, or implementation slice. Unmapped: 0.
Status M mapped, P partial, U unmapped in v1.2.0 with v1.3.0 destination.

#### 9.6.1 Counts

| Source | Lines | Inventory |
|---|---:|---|
| `docs/architecture/enterprise/ADD.md` | 1,083 | 85 headings (16 H2 + changelog, 48 H3, 19 H4); 5 direction rules, 6 evidence rules, 10 principles, 15 factors, 25 frameworks, 19 dimension views, 14 DO + 5 Workflow dispositions, 15+16+19 capability/owner/crosswalk rows, 13 fit/gap, 12 consolidation families, 5 gates, 10 governance artifacts, 6 roadmap phases, 10 owner decisions, 18 acceptance checks, §16: 10 objectives, 8 views, 7 planes, 12 aspect standards, 7 adoption candidates, 10 verification areas, 8 stages |
| `docs/architecture/enterprise/ADD-guidelines.md` | 294 | 22 H2; container rule, vendor-agnostic principle, 76 bullets, 20 standards, packaging/endpoints, 8 pending-home/owner |
| `docs/architecture/foundations/guidelines/` | 201 | residency 5 rules, README 5 rules, guideline-writing 4 rules |
| `docs/architecture/guidelines/` duplicate | 170 | same 5+5+4, older/shorter copy |

#### 9.6.2 ADD.md mapping (§1–§16, all mapped)

§1 direction (D1 SoR, Worker deterministic, DO exception, agent≠authority,
Workflows orchestrate) P → solution §1.2, standard §2.5/§5.2; placement
itself → OI-028 binding disposition + plan binding slices. §1.1 status
vocabulary P → claim labels standard §8. §2 evidence/census P → §8, plan
Slice 0, OI-005/023; baseline counts stale → re-census. §3 context/
containers/runtime patterns P → solution §1.1/§3/§6, standard §5. §4 business/
product map: correctly out of hub-agnostic core, pointer suprakit.md §5.
§5 19 dimension views P → solution §1.4/§4/§9; privacy/network/infra/
operations/compliance/sustainability/accessibility → declaration sections or
explicit pointers, OI-028. §5.1–5.3 agent/DO/Workflow dispositions P →
standard §2.5/§5; per-class migration is platform programme, SupraKit slice
validator rule deterministic-not-in-DO/agent plan Slice 1. §6 SoR policy/D1
safeguards → standard §2 data, OI-011, binding acceptance. §7 capability/
owner maps P → suprakit.md §5, OI-022, plan §3; execution invariant M →
standard §5.2. §8 fit/gap/one-authority/consolidation/gates P → singularity
§1.2, plan §4; register → Slice 0 input; alias conflict OI-023. §9
principles/alternatives P → solution §1.2, SupraWays. §10 15-factor,
SOLID/GRASP/GoF M solution §4, framework register 25 + QA inventory/
guarantee → solution §4 disposition extension, validator declarations.
§11 governance artifacts P; ADR/data/service catalog → pointers. §12 roadmap/
migration proof P plan §2/§4, phases ≠ slices do not merge. §13 owner
decisions 10 → OI-030. §14–15 source/checklist P → §8–9.5, acceptance
extension. §16 objectives/views/planes/contracts/aspect standards/adoption
gate/verification/sequence P → solution §1/§2/§6/§9, plan §4; aspect
standards point not restate.

#### 9.6.3 ADD-guidelines and guidelines mapping (all mapped)

Container/link-don't-duplicate + vendor-agnostic M/P → suprakit.md §6,
solution §1.3, SW-4/5; container rule → §8.5. Domain link sections (enterprise/
UX/application/agentic/integration/data/security/infra/networking/product/
performance/strategy/evolution/diagrams) → Slice 0 census scope extension.
Packaging/deployment (Workers and Docker, no new proprietary surface, ADR
0034, canonical endpoints) → bindings OI-010/013/025 pointer. Pending homes
Blocks/CI-CD/Retention/Technical/Business #7250, owners #1449/#1450/#1451/
#1454, Integration no owner → OI-030, never assign by guess. Standards list
20 + FOSS-first P → solution §4/§9 disposition table. Changelog normative
config cascade 7-level + tenant-override → standard §4.1, OI-029; normative
rule buried in changelog flagged. Residency rules: 1 home P, 2 move-on-touch
→ plan §1, 3 doors-only M, 4 archive-with-proof → plan §4, 5 proof-in-PR P;
enforcement gate #8117 not built → implementation slice plan Slice 1–2,
named failure until built. Guideline definition/deviation record, README
rules (one listing, README per folder, consolidate-archive, verify-before-
reporting) → §8/suprakit.md §7.

#### 9.6.4 Duplicates and conflicts named

Guidelines duplication: foundations copy strict superset (+20/+11 lines),
`guidelines/` stale, both active same owner/issue — one must point/archive
OI-030. Foundations README self-duplication and advice-vs-enforceable
contradiction; residency inventory violating own rule; relative links differ.
ADD status approved-vs-proposal, stale baseline counts, 16 vs 19 dimensions,
§16 duplicating earlier sections. ADD Cloudflare-mapped vs ADD-guidelines
vendor-agnostic: placement enters binding layer only, not core (OI-028).
Migration alias vs no-alias: explicit sunset ruling OI-023. ADD-guidelines
"duplicates nothing" claim false (packaging/endpoints/standards/config
cascade substantive). Guideline-vs-standard classification conflict.
Standard §9 census previously omitted ADD-guidelines + guidelines folders —
main v1.3.0 gap now closed by this section.

## Decisions owed by Venus

Open items: see register `docs/plans/suprakit/open-items.md` (definition standard).

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.11.0 | 2026-12-30 | §2.9 decided authoring/format/schema stack (Venus 2026-12-30 22:51 EST): one defineCapability entry, defineOperation internal/migration, typed-TS definition with generated JSON Schema canonical, Zod stack with no zod-mcp, A2A generated projection; §2.6 ownership and §2.8 classification decided, fail-closed. |
| 1.10.0 | 2026-12-30 | Classification per aspect §2.8: generated / manual-custom / hybrid delineation for every §2.7 domain and sub-aspect, criteria, required fields, census counts, validator codes, migration custom→hybrid→generated; §3.12 + §10.6 normative; OI-037. |
| 1.9.0 | 2026-12-30 | All-generated one-definition completeness §2.7: API/OpenAPI/MCP/A2A, services/ports/adapters/dependencies, data/Zod/Drizzle/lineage/retention, identity/tenants/roles/permissions/auth, events/jobs/queues/SLA, config/deployment/env/Docker/health/links, UI routes/components/journeys, governance/conformance/deprecations; hand-written purpose/guides/explanation only, reference generated; OI-036. |
| 1.8.0 | 2026-12-29 | Ownership metadata required: standard §2.6 product/feature/capability ownership, owner types, generated catalogue/CODEOWNERS/policy, migration census; OI-035. |
| 1.7.1 | 2026-12-29 | Duplicate-stamp correction (PR #9088, Policy Gate check (o)): definition standard version bumped; shared evolution/open-items/changelog text kept in at most two homes, pointers elsewhere. |

Full package changelog history: see `docs/plans/suprakit/README.md` (definition standard pointer).

Evolution rule: see `docs/plans/suprakit/README.md` (definition standard).
