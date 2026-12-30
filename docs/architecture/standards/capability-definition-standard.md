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
| Version | 1.6.0 |
| Date | 2026-12-29 |
| Status | v1.6.0 shipped — documents shipped to GitHub now (OI-006 decided 2026-12-29, Venus); code after pr-closure correction |
| Owner | CTO-mbshr |
| Home | `docs/architecture/standards/capability-definition-standard.md` |
| Versioning | Semantic Versioning (SemVer): MAJOR breaking, MINOR additive, PATCH correction |
| Documentation standard | SupraRef landing in progress — CLO-arsi lands `docs/supra/supraref.md` after #9053 merges, OrgHub/CEO owns, CLO integrates CTO documentation rules (OI-007); until landed this package follows the directed rules and does not cite SupraRef as existing on main |


| Field | Value |
|---|---|
| Status | Shipped v1.6.0 document (OI-006 decided 2026-12-29, Venus); code/consolidation after pr-closure correction |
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
| `identity` | slug, name, hub, capability, owner lane, product, SupraOne ID, issue, definitionVersion, capabilityVersion — hub/product are classification metadata, never coupling: the definition model is hub- and product-agnostic (§2.3) |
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

Open items OI-001–OI-031 in `docs/plans/suprakit/open-items.md` — the consolidated register
(question, options, provisional recommendation, evidence needed, owner,
status). OI-006 decided 2026-12-29 (Venus): ship documents now, code
after pr-closure correction; remaining items are discussed one by one
and closed only in the register plus owning document.

## Changelog

| Version | Date | Change |
|---|---|---|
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

Evolution rule: every future change increments SemVer, adds a changelog row in the same change, and updates the completeness checklist mapping. Chat discussion is not documentation — agreed content lands here first.
