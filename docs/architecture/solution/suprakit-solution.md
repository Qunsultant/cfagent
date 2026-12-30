---
type: solution
owner: CTO-mbshr
status: shipped
issue: "#8883"
---

# SupraKit Solution — Foundation Kit, Technology Bindings, Minimal CLI/Admin

## Document control

| Field | Value |
|---|---|
| Version | 1.7.1 |
| Date | 2026-12-29 |
| Status | v1.7.1 — duplicate-stamp correction, one home + pointers (PR #9088); v1.7.0 — agentic SDLC automatic verification (solution §15); v1.6.0 shipped — documents shipped to GitHub now (OI-006 decided 2026-12-29, Venus); code after pr-closure correction |
| Owner | CTO-mbshr |
| Home | `docs/architecture/solution/suprakit-solution.md` |
| Versioning | Semantic Versioning (SemVer): MAJOR breaking, MINOR additive, PATCH correction |
| Documentation standard | SupraRef landing in progress — CLO-arsi lands `docs/supra/supraref.md` after #9053 merges, OrgHub/CEO owns, CLO integrates CTO documentation rules (OI-007); until landed this package follows the directed rules and does not cite SupraRef as existing on main |


| Field | Value |
|---|---|
| Status | v1.7.1 document (v1.6.0 shipped) (OI-006 decided 2026-12-29, Venus); code after pr-closure correction |
| Capability | `docs/supra/suprakit.md` |
| Plan | `docs/plans/suprakit/suprakit-plan.md` |
| Definition standard | `docs/architecture/standards/capability-definition-standard.md` (normative; pointed to, never restated) |
| Composition/tenets | `docs/architecture/solution/suprahub-solution.md` §2.1/§3 |

## 1. Architectural position

### 1.1 One contract surface, five interface families

SupraKit is its own foundation thing. The entire platform, all
sub-platforms/hubs (SecHub, InvestHub, ExperienceHub, TechHub, future
hubs), all capabilities, and all products are built leveraging
SupraKit. SupraKit owns the foundation contract surface; generation
execution (SupraOps), catalogue (SupraReg), gateway (SupraVia),
experience (SupraExp), and configuration (SupraSet) are themselves
capabilities built leveraging those contracts — dogfooding is
structural. The contract surface has five interface families covering
the full lifecycle; removing any one forces someone to hand-build that
seam, which is how hand seams entered before.

**Layering (dependencies point inward only):**

| Layer | Contents | May depend on |
|---|---|---|
| 1. SupraKit core | Canonical definition model, five interface-family contracts, TCK, conformance kit | Language standard library + named minimal contract libraries only (§9.2) |
| 2. Technology bindings | Adapter/provider plug-ins per technology (HTTP, data/ORM, MCP, identity, client, UI) | Core contracts + their one technology |
| 3. Platform capabilities | SupraReg, SupraVia, SupraOps, SupraExp, SupraSet, SupraFlo, … | Core contracts + selected bindings |
| 4. Hubs, capabilities, products | SecHub, InvestHub, ExperienceHub, TechHub, domain capabilities, products | Core contracts + platform capabilities; never binding internals |

No layer depends on a layer above it. No hub, capability, product, or
technology concept exists in layer 1.

| # | Family | Question it answers | Primary consumer |
|---|---|---|---|
| 1 | Creator | How does a definition come to exist? | Capability/plug-in author |
| 2 | Generator | How are surfaces produced from the definition? | Generator module author (P1–P10) |
| 3 | Validator | How is the whole solution proven? | Author, CI, independent verification |
| 4 | Operator | How is the platform run? | Operator, admin, CLI |
| 5 | Consumer | How are capabilities used? | UI, Copilot, code, external (later) |

### 1.2 Non-negotiable tenets

1. One definition per capability; every surface generated from it.
2. No custom building of machinery: adopted open-source technology
   generates, validates, serves, and tests; ours is the definition,
   business logic, and composition.
3. No deep imports, hand registries, intermediaries, command systems, or
   back doors.
4. Deterministic core: runtime business evaluation is deterministic and
   replayable; no free-form model call inside generation or evaluation.
5. Conformance is mechanical: census, drift, and planted-invalid proof in
   required CI — claim equals proof in CI.
6. **Hub/capability/product agnosticism:** the core contains no hub,
   capability, product, or domain concept. Hubs are composition and
   configuration over the kit.
7. **Technology independence:** the core depends on no framework, ORM,
   runtime, or vendor technology. Technologies are replaceable
   adapter/provider plug-in bindings (§1.3, §9).

### 1.3 Technology independence — core and bindings

**Problem.** If the kit is coupled to Hono, Drizzle, or any current
technology, replacing that technology rewrites the platform. The kit
must outlive every technology it currently binds to.

**Design.**

1. **Dependency inversion (SOLID):** core contracts are owned by
   SupraKit; bindings implement them. The core never imports a
   framework, ORM, runtime, or vendor package — enforced by dependency
   rules and a core-dependency census in CI.
2. **Anti-corruption layer (DDD):** each binding translates between the
   canonical technology-neutral model and its technology's model.
   Technology types (framework request/response, ORM schema objects,
   vendor SDK shapes) never appear in core contracts, definitions, or
   generated canonical output.
3. **Protected variations (GRASP):** each variation point — HTTP
   serving, data access, MCP serving, identity, client transport, UI
   rendering, scheduling, messaging — is a declared, versioned core
   contract, so technology change is absorbed at one boundary.
4. **Canonical definition:** the definition is technology-neutral
   (definition standard §2.3). Generators emit bindings from it;
   bindings are generated output with drift proof, never a second
   definition and never hand-maintained.
5. **Minimal core dependencies:** standard library plus small, stable,
   named contract libraries only (§9.2). Every core dependency is
   justified in the disposition table and replaceable behind a core
   contract.
6. **Selection by configuration:** which binding serves a concern in a
   deployment is externalized configuration, UX-manageable, never a
   code change in capabilities. Old and new bindings coexist during
   migration.

**Bringing in a new technology** is specified in §9.1; proof is the
Technology Compatibility Kit (TCK) plus the compatibility matrix
(§9.3). Foundation proof owed: one concern re-bound to a second
technology with zero definition/capability change, TCK-green.

8. **Free/open-source only:** no commercial technology, licence, or paid
   tier in core, bindings, generation, or operation. Commercial options
   are listed and rejected on cost (§9.5). Selection goal is best in
   class — latest/greatest, fastest performance, secure, easy to use —
   proven by evaluated alternatives with scoring and evidence (§9.4).
9. **Agentic-first:** the kit builds both agentic and deterministic
   capabilities from the one definition; agents consume MCPs through the
   built-in MCP client (§1.4). Deterministic core is built now; the goal
   is agentic-first always, for SupraKit and every capability.

### 1.4 Agentic-first architecture — built-in MCP client

**Goal.** The platform is agentic-first. SupraKit must build both agentic
and deterministic capabilities, and every capability built leveraging the
kit inherits the agentic-first goal. Building the deterministic core now
is sequencing, not a change of goal.

**Built-in MCP client contract** (consumer interface, §3.5):

1. **Discovery:** tools/capabilities discovered from SupraReg/generated
   catalogue by immutable identity; no hand-maintained tool list, no
   in-process registration.
2. **Invocation:** through the one gateway only, verified caller context
   (user/tenant/delegation, never client-supplied), definition-declared
   scopes/permissions, entitlement/payment, rate/input limits.
3. **Human approval:** definition-declared approval pauses execution for
   proposer ≠ approver where required (paid, trading, destructive);
   approval state is operator-visible and audited.
4. **Tool contract:** generated MCP tool definitions with annotations
   (read-only/destructive/idempotent/open-world), field-level schemas,
   RFC 9457 coded errors an agent can branch on, structured results,
   streaming/progress where declared, cancellation and timeout policy.
5. **Agent safety bounds:** per-agent/per-capability budgets and limits
   declared in the definition (calls, cost, time), audit record kind,
   correlation identity on every call, no silent fallback, fallback/
   derived data labelled.
6. **Binding, not core coupling:** the MCP client implementation is a
   technology binding (official MCP TypeScript SDK is the free/open-source
   candidate, §9.4) behind this core contract; transport (stdio/HTTP/SSE
   successors) is configuration. Replacing the client library changes the
   binding only, TCK-proven.
7. **Deterministic underneath:** agent calls land on deterministic,
   replayable operations; free-form model reasoning lives in the agent,
   never inside generation or deterministic evaluation. Agentic capability
   stages declare model/provider as a binding, evaluation, and guardrails
   in the definition (standard §2.5).

**Proof.** Agent journey test: discover via built-in MCP client, call
deterministic reference capability through gateway, approval pause on a
declared-approval operation, coded error on planted invalid input, audit
record asserted — in CI, before agentic-first is claimed proven.

## 2. World-class SDK criteria

Derived from Stripe, AWS, Azure, Google, Twilio, and OpenAI SDK practice.
These are conformance criteria for SupraKit, each with proof, not
aspiration.

| # | Criterion | SupraKit form | Proof |
|---|---|---|---|
| 2.1 | Spec-first source of truth | Capability definition is the spec; OpenAPI 3.1/JSON Schema and MCP tool definitions are generated projections | Drift check: regenerate, diff must be empty |
| 2.2 | Resource/operation-oriented surface | Typed operations by immutable identity, not raw HTTP | Generated client census; hand payload count zero |
| 2.3 | Uniform auth | Verified caller context and definition-declared scopes carried on every call; OAuth 2.0/OIDC where external identity applies | Authenticated dispatch tests per operation |
| 2.4 | Uniform errors | RFC 9457 Problem Details with stable coded extensions, one envelope across API/MCP/SDK/CLI/UI | Contract tests assert envelope per surface |
| 2.5 | Safe retries | Idempotency keys declared in definition; retries only for idempotent operations, bounded backoff with jitter | Planted duplicate-submission test |
| 2.6 | Pagination declared once | Cursor pagination in definition, generated per surface | Contract test walks pages to exhaustion |
| 2.7 | Telemetry/audit correlation | Correlation identity on every call, audit declaration in definition | Record-kind assertion in journey test |
| 2.8 | Versioning and deprecation | Semantic Versioning for definition, generator/validator, SDK, client contracts; successor proof and zero-caller census before archive | Version-compatibility test; census delta |
| 2.9 | Developer experience | Autocomplete from typed builder/client, TSDoc on public symbols, generated docs, Scalar try-it, runnable typechecked examples, scaffolding | Example typecheck in CI; scaffold journey test |
| 2.10 | Mock/test mode | Generated mocks and contract tests from the same definition | Mock-vs-live contract equivalence test |
| 2.11 | Dogfooding | Own capabilities, generators, UI, Copilot consume the SDK before any external consumer | Deep-import census zero for consuming slices |
| 2.12 | No silent breaking change | Breaking contract change increments major, requires successor and consumer migration in the same change | Compatibility gate in CI |

## 3. The five interface families

### 3.1 Creator interface — definition authoring

**Purpose.** A definition must come to exist correctly the first time;
conformance begins at creation, not at review.

**Contract.**

1. Typed builder (`defineCapability(...)`, `defineOperation(...)`) with
   type inference and IDE autocomplete; every standard section declared
   or explicit `none` — silence is a type error where possible, a coded
   validator error otherwise.
2. Defaults declared once in the builder, never copied per capability.
3. Scaffolding creates the capability home: definition file, barrel,
   service/port stubs, test-invariant file, documentation pointers.
   Scaffolding technology is evaluated, not hand-built (§9).
4. Authoring is declarative data with Zod contracts — no OOP inheritance
   hierarchy, no capability subclasses per surface.

**Patterns.** Builder and Factory Method (Gang of Four); Creator and
Information Expert (GRASP); Protected Variations (GRASP) — definition
shape changes are absorbed by the builder/validator, not every author.

**Proof.** Scaffold journey test produces a definition that validates;
planted incomplete definition fails by coded error.

**Open item OI-002 — no decision recorded.** Builder DSL vs. plain
typed object vs. scaffolding-first vs. hybrid: deep options analysis
(how others built it — CDK/Pulumi/SST/tRPC/Hono/Drizzle/Prisma/
GraphQL/NestJS/Zod; Vite/Next/config-as-code; create-next-app/
Yeoman/Plop/Hygen/Backstage/Nx/Turborepo), pros/cons, FOSS,
agentic-first implications, spike criteria in `docs/plans/suprakit/open-items.md` §4.
Provisional recommendation there only; contract above is the
requirement set (§4.1) whichever form is decided.

### 3.2 Generator interface — surface production

**Purpose.** Every surface is generated from the one definition by a
registered generator plug-in; no surface is hand-maintained.

**Contract.**

1. Generator declares: identity, consumed definition versions, input
   sections, output surface, determinism guarantee.
2. One generator registry; `gen:all` and `gen:check` consume the same
   registry set — a generator in one and not the other is a defect.
   Generators emit technology bindings from the canonical definition;
   a generator that hard-codes one technology into canonical output is
   a defect — technology choice is a binding parameter, declared in
   configuration.
3. Output is deterministic: same definition, byte-identical output;
   canonical ordering; drift fails CI.
4. Until a surface's generator lands, that surface is named residue with
   an owner — never claimed generated, never filled by a new manual file.

**Patterns.** Template Method (pipeline skeleton), Strategy (per-surface
generation), pipes-and-filters (architectural), Pure Fabrication (GRASP).

**Proof.** Regeneration diff empty; planted definition change produces
expected surface delta; census of manual surfaces trends to zero.

### 3.3 Validator interface — whole-solution proof

**Purpose.** Validate the definition, the generated surfaces, and the
conformance of the whole solution — mechanically, fail-closed, by name.

**Contract.**

1. Static validation: identity, sections denominator, operations with
   field-level schemas, naming, residency, monetization, persona/audience,
   Ctrl+K, generated-versus-custom per section — coded errors, zero
   discovered definitions is a failure, never a silent pass.
2. Contract/property tests generated from schemas plus authored
   invariants; mutation testing verifies test strength.
3. Conformance census: numerator/denominator per rule, generated, never
   hand-maintained; deep-import/hand-contract/manual-surface counts.
4. Runtime validation at the gateway against the same definition schema.
5. Extending the validator completes the existing mechanism in place;
   never a second validator.

**Patterns.** Chain of Responsibility (validation pipeline), Specification
(rules as composable predicates), Observer (proof events).

**Proof.** One planted violation per rule failing by name in required CI;
validator (or its aggregator) is a required check, not advisory.

### 3.4 Operator interface — running the platform

**Purpose.** Register, enable/disable, configure, observe, and prove
capabilities without privileged back doors.

**Contract.**

1. Registration/lifecycle through SupraReg contracts; enable/disable is
   a declared, audited operation.
2. Effective configuration view generated from definition configuration
   sections; change authority declared per key.
3. Health, schedules/workflows state, records, and proof state exposed as
   generated operator sections in the existing UI, permission-gated by
   the definition.
4. Minimal generated CLI later: validate, generate, census, conformance,
   proof — same auth, audit, and coded errors as every surface; no hand
   command registry, no second dispatch path.

**Patterns.** Facade (operator surface over registry/config/proof),
Mediator (registry coordination), Command as internal pattern only —
never a command system/intermediary.

**Proof.** Operator journey test: register, configure, disable, prove —
authenticated, audited, no direct table access.

### 3.5 Consumer interface — using capabilities

**Purpose.** One contract consumed identically by code, UI, Copilot, CLI,
and later external SDK.

**Contract.**

1. Generated typed client (§7): type-safe operation calls by immutable
   identity; hand payloads/clients retire at zero callers.
2. MCP tools generated from the same operation definition, consumed
   through the one gateway, never in-process.
3. UI consumes generated client, forms, navigation, and Ctrl+K entries;
   designed experience composes generated contracts (§6.2).
4. Copilot actions are generated operations with human-approval declared
   in the definition (§8).

**Patterns.** Proxy (generated client), Adapter (surface projections),
Facade (SDK entry point), Iterator (pagination/streaming), Composite
(capability composition).

**Proof.** Consumer census: every consumer binds by generated contract;
hand-client count zero; Scalar try-it exercised live.

### 3.6 Agentic implications per interface family

| Family | Agentic-first implication |
|---|---|
| Creator | Agent authors definitions through the same typed builder/scaffold; coded validator errors are agent-actionable; definition declares deterministic/agentic/hybrid kind (standard §2.5) |
| Generator | MCP tools, annotations, agent docs/examples, and approval/limit wiring generate from the definition like every surface; no hand tool registry |
| Validator | Agent-consumability is validated: tool annotations complete, approval/limits declared, planted agent misuse (scope escape, unapproved mutating call) fails by name |
| Operator | Agent registrations, budgets, approval queues, tool-call audit/proof state are generated operator sections; disabling an agent/capability is declared, audited |
| Consumer | Built-in MCP client (§1.4) is a first-class consumer alongside typed client/UI/Copilot; Copilot actions are generated operations (§8) |

## 4. Design pattern basis

Hexagonal ports-and-adapters is one pattern, not the architecture. The
basis below names, per pattern, where it applies, where it is forbidden,
and how conformance is proven. Pattern soup is a defect: each pattern
earns its place or is not used. Existing repo standards
(`options-gof-grasp-solid-3186.md`, enterprise/agentic/data/security/
observability/QA standards, ADD, `docs/architecture/patterns/`) are
pointed to, not restated; alignment is verified by the census in the
definition standard §9.

### 4.1 Architectural patterns

| Pattern | Applies | Forbidden | Proof |
|---|---|---|---|
| Microkernel / plug-in | Foundation core; capabilities, generators, technology bindings plug in | Plug-in reaching core internals | Deep-import census zero |
| Anti-corruption layer | Every technology binding translating canonical ↔ technology model | Technology types leaking into core/definition | Core-dependency census; type-surface report |
| Dependency inversion / protected variations | Core-owned contracts; declared variation points per concern (§1.3) | Core importing framework/ORM/vendor; undeclared variation point | Dependency rules in CI; compatibility matrix |
| Hexagonal ports-and-adapters | Custom logic behind declared ports; provider adapters | Business logic in adapters; anonymous handlers | Port census; named-service check |
| Layered architecture | Definition → generation → gateway → service → data | Layer skipping (UI to tables) | Dependency rules in CI (dependency-cruiser) |
| Event-driven | Events/webhooks/delivery declared in definition | Undocumented side-effect events | Event schema validation; correlation assertion |
| Pipes-and-filters | Generation and validation pipelines | Pipeline stage with hidden state | Determinism/drift proof |
| Broker/gateway | One ingress gateway registering generated operations | Per-capability ingress, intermediaries | Mount census; gateway-only dispatch test |
| Modular monolith | Capability modules in one deployable, isolated homes | Cross-capability table reads | Residency/dependency census |
| CQRS | Only where read/write models genuinely diverge, named per capability | Default CQRS everywhere | Divergence justification in definition |

### 4.2 SOLID

1. **Single Responsibility** — one capability, one generator, one
   validator rule set per module. Proof: module census, review gate.
2. **Open/Closed** — extension by plug-in registration, never by editing
   core dispatch. Proof: new generator lands without core edit.
3. **Liskov Substitution** — adapters substitutable behind ports.
   Proof: adapter contract tests run against every adapter.
4. **Interface Segregation** — narrow ports per concern; no god port.
   Proof: port surface report (API Extractor disposition, §9).
5. **Dependency Inversion** — capabilities depend on contracts, never
   implementations. Proof: dependency-cruiser rules.

### 4.3 GRASP

Information Expert (definition owns its data), Creator (builder/scaffold
creates definitions), Controller (gateway coordinates dispatch),
Low Coupling / High Cohesion (capability homes), Polymorphism (adapter
boundary via discriminated unions and schema composition), Indirection
(registry/catalogue), Protected Variations (versioned contracts),
Pure Fabrication (generators/validators as fabricated services).

### 4.4 Gang of Four (relevant subset)

Builder, Factory Method, Adapter, Facade, Proxy, Decorator (gateway
middleware), Strategy (policies/providers), Template Method (generator
pipeline), Observer (events), Chain of Responsibility (validation/
gateway pipeline), Mediator (registry), Composite, Iterator. Patterns
not listed (e.g. Singleton, Flyweight, Memento) are not used unless a
named need is recorded with apply/forbid/proof.

### 4.5 Enterprise Integration Patterns

Canonical Data Model (the one definition), Messaging Gateway,
Content-Based Router, Splitter/Aggregator (fan-out/fan-in),
Saga (workflow compensation), Idempotent Receiver, Dead Letter Channel,
Claim Check, Event-Driven Consumer, Service Activator, Circuit Breaker
and Rate Limiting at external connectors. Each maps to a definition
section; none is hand-wired per capability.

### 4.6 Domain-driven design

Bounded contexts per capability/hub, aggregates/entities/value objects in
data sections, domain events in event sections, ubiquitous language from
the naming standard. Definition is compositional declarative data — DDD
informs boundaries and language, not an OOP class hierarchy.

## 5. Definition-to-surface pipeline

Author (creator) → validate (validator, fail-closed) → generate
(generator registry, deterministic) → check (drift) → register (SupraReg
+ gateway) → consume (generated surfaces only) → operate (operator
interface) → prove (generated tests, censuses, authenticated dispatch,
live journey). Current state and gaps are named in the plan; target is
never blended with current.

## 6. Generated surfaces

### 6.1 Surface matrix

| Surface | Generated from | Generator technology (§7/§9) | Hand residue rule |
|---|---|---|---|
| REST API | Operations | Generated binding; current binding Hono + `@hono/zod-openapi` (§9) | Named residue until generator lands |
| OpenAPI document | Operations/schemas | Generated projection; Scalar renders | Never hand-edited |
| MCP tools | Operations | Generated binding; current binding `@hono/mcp` (§9) | No hand tool registry |
| Typed client | OpenAPI/definition | §7 evaluation | Hand clients retire at zero callers |
| CLI | Definition/SDK | §9 evaluation, generated commands | No hand command registry |
| Admin sections | Configuration/catalogue/proof sections | Generated UI sections | No hand panel |
| Forms | Input schemas | §6.2 evaluation | Custom section earned, declared |
| Navigation/Ctrl+K/routes | Surface sections | Generated lists | No hand lists |
| Docs/examples | Definition + TSDoc | Generated stubs/indexes; authored content | Content authored, structure generated |
| Mocks | Schemas | Prism/MSW evaluation | Mock/live equivalence tested |
| Contract tests | Schemas + invariants | Generated suites, Schemathesis evaluation | Invariants authored, tests generated |
| Catalogue | Identity/operations | SupraReg generation | Never hand-edited |

### 6.2 The UX exception

Product experience is designed, not generated wholesale. Generated:
forms from input schemas (evaluate React JSON Schema Form / JSONForms),
navigation, Ctrl+K, routes, operator sections, primitives from the
existing UI component library. Custom: designed screens and interactions,
declared generated-versus-custom per section in the definition, consuming
generated contracts. Generated UX wholesale produces mediocre product;
hand-wired UX produces drift. The boundary is declared, not improvised.

## 7. Typed client and OpenAPI generator evaluation

The typed client is the consumer interface for code. Options are
evaluated against criteria — determinism, drift proof, bundle/runtime
weight, maintenance activity, template burden, multi-language need,
lock-in, cost — by spike with recorded results, never by assertion.

| Option | Character | Disposition |
|---|---|---|
| `openapi-typescript` + `openapi-fetch` | Thin types + fetch wrapper; current draft choice | **Adopted baseline** until spike proves better |
| `@hey-api/openapi-ts` | Fuller client generation, plugin system, active development | **Evaluate** — spike against baseline |
| Orval | Client + React Query hooks + mocks generation | **Evaluate** — if hooks/mocks generation earns it |
| Kubb | Modular generation plugins (client, hooks, mocks, schemas) | **Evaluate** — alongside Orval |
| OpenAPI Generator | Many languages; Java tooling, template maintenance burden | **Reject for internal**; revisit only for multi-language external SDK |
| Fern / Speakeasy / Stainless | Commercial SDK generation, polished external SDKs | **Rejected — commercial, cost** (§9.5). Listed for completeness; not evaluated further, not a dependency, external SDK included |

All options above except the rejected commercial row are free/open
source; licence verification is part of the spike record (§9.4).
Provisional scoring (H/M/L, evidence owed until spike): thin baseline —
performance H, ease H, features M; @hey-api — features H, ease H,
performance evidence owed; Orval/Kubb — hooks/mocks H, bundle/runtime
evidence owed; OpenAPI Generator — multi-language H, ease L, template
burden H. Selection today: **openapi-typescript + openapi-fetch baseline**,
spike decides whether a challenger is best in class.

Open item OI-003: stay thin or spike first (open-items.md). Whichever wins,
the client is generated in CI with drift proof; hand clients are census
residue with an owner and a retirement date.

## 8. CopilotKit and agentic-UI disposition

CopilotKit was absent from v1 because the agentic-UI layer was never
evaluated. That omission is corrected here as a named disposition.

| Option | Character | Disposition |
|---|---|---|
| CopilotKit | React agentic UI, generative UI, human-in-the-loop, AG-UI protocol | **Evaluate** — spike |
| Vercel AI SDK UI | Streaming chat/tool UI primitives | **Evaluate** — same spike |
| assistant-ui | Composable chat UI components | **Evaluate** — same spike |
| AG-UI protocol directly | Protocol without framework commitment | **Evaluate** — lock-in baseline |
| Mastra / LangGraph frontends | Agent-framework-coupled UI | **Evaluate** — coupling risk named |

Free/open-source rule applies: only the open-source form of any option
may be adopted, self-hosted; commercial cloud tiers (e.g. CopilotKit
Cloud, LangSmith, Mastra Cloud) are **rejected on cost** (§9.5). Licence
of each candidate is verified and recorded in the spike.

Spike criteria: MCP consumption through the one gateway only; Cloudflare
runtime fit; permission/human-approval from the definition (paid and
trading actions require approval); generated actions from operations, no
hand action registry; maturity and lock-in; accessibility standard
conformance. CopilotKit belongs to the consumer/Copilot surface, not the
SDK core. Open item OI-004: approve spike or reject with reason
(open-items.md).

## 9. Free/open-source technology disposition — bindings, not core

No custom building of machinery. Every technology is adopted, evaluated
with criteria, or rejected with reason. Nothing enters by assertion;
nothing is omitted silently. **Every technology below is a binding
choice, not a core dependency** (§1.3): "adopted" means adopted as the
current binding for that concern, replaceable through §9.1 without core,
definition, or capability change. The core itself depends only on
§9.2.

| Concern | Technology | Disposition |
|---|---|---|
| Language/runtime | TypeScript, ESM | Adopted — existing stack; core contracts are runtime-neutral within it |
| Schemas/validation | Zod; JSON Schema/OpenAPI 3.1 generated projections | Adopted binding; canonical model is schema-library-neutral, Zod form is generated (§9.2) |
| API/gateway | Hono + `@hono/zod-openapi` | Adopted current HTTP binding — replaceable (§9.1) |
| MCP serving | `@hono/mcp`, Model Context Protocol | Adopted current MCP binding — replaceable (§9.1) |
| API docs/try-it | Scalar | Adopted |
| Typed client | §7 table | Baseline adopted; alternatives evaluate |
| Data contracts | Drizzle + `drizzle-zod` | Adopted current data binding — replaceable (§9.1); canonical entities are ORM-neutral |
| Identity | OAuth 2.0 / OpenID Connect | Adopted where external identity applies |
| Errors | RFC 9457 Problem Details | Adopted |
| Versioning | Semantic Versioning | Adopted |
| API documentation comments | TSDoc | Adopted |
| Property tests | `fast-check` | Adopted |
| Mutation testing | Stryker | Adopted (SupraOps QA stack) |
| Dead-code/dependency rules | Knip, dependency-cruiser | Adopted (SupraOps QA stack) |
| Code transformation/lint patterns | ts-morph, ast-grep | Adopted (SupraOps QA stack) |
| Package build | `tsdown` / `tsup` | Evaluate at package boundary |
| Public API surface report | API Extractor + API Documenter | Evaluate at package boundary |
| Release automation | Changesets | Evaluate at first versioned release |
| Package correctness | `publint`, `arethetypeswrong` | Evaluate before external publication |
| Scaffolding | Plop / Hygen / degit-style templates | Evaluate with creator interface |
| CLI framework | Citty / oclif | Evaluate when CLI sequence arrives; generated commands only |
| Schema forms | React JSON Schema Form / JSONForms | Evaluate for generated forms |
| Mocks | Prism / MSW | Evaluate with mock/test mode |
| Contract fuzzing | Schemathesis | Evaluate with validator completion |
| Agentic UI | §8 table | Evaluate — spike |
| Multi-language generation | OpenAPI Generator | Rejected internal; revisit external |
| Commercial SDK generation | Fern / Speakeasy / Stainless | **Rejected — commercial, cost** (§9.5) |
| MCP client (built-in, §1.4) | Official MCP TypeScript SDK | Evaluate/adopt as client binding — free/open source, licence verified in spike |

### 9.1 Bringing in a new technology (binding plug-in procedure)

1. **Implement:** create a binding package implementing the core
   adapter/provider contract(s) for the concern. No core change, no
   definition change, no capability change. If the contract cannot be
   implemented without leaking technology concepts, stop: that is a
   core-contract change through SemVer versioning, decided explicitly —
   never a silent leak.
2. **Prove:** pass the Technology Compatibility Kit (TCK) for that
   concern — the identical contract, conformance, security, and journey
   tests every binding must pass — in CI, failing by name.
3. **Register:** add the binding to the compatibility matrix (§9.3)
   with TCK proof; status starts `candidate`.
4. **Select:** choose the binding per deployment by externalized
   configuration. Run candidate and incumbent side by side (shadow /
   canary by configuration) during migration.
5. **Promote/retire:** promote to `supported` on journey proof;
   deprecate the incumbent only on zero-caller census plus successor
   TCK proof; archive losslessly. Rollback is a configuration change
   back to the incumbent while it remains supported.

### 9.2 Core dependency rule

The core may depend only on: (a) the language standard library;
(b) small, stable, single-purpose contract libraries named here with
justification and a replacement path. Initial named set is deliberately
minimal and is decided at the P1 slice; schema-library types (e.g. Zod)
are treated as a binding concern — the canonical definition model is
plain technology-neutral data, and schema-library forms are generated
bindings — unless the P1 decision records a justified exception with
its replacement path. Proof: core-dependency census in CI; any new core
dependency without a disposition row fails the build.

### 9.3 Compatibility matrix

One generated matrix is the record of technology bindings: concern ×
technology × binding version × core contract versions supported × TCK
status/proof × lifecycle status (candidate/supported/deprecated/
archived). Generated from binding registrations, never hand-maintained;
a binding not in the matrix does not exist for selection.

### 9.4 Best-in-class selection — evaluated alternatives, scoring, evidence

**Goal.** For every concern we select the best in class: latest/greatest,
fastest performance, secure, easy to use — free/open source only (§9.5 is
a pass/fail gate before scoring). We highlight that alternatives were
evaluated and name the selection; we never assert best-in-class without
evidence.

**Criteria and scoring.** Each evaluated alternative is scored
H/M/L (or measured, where a benchmark exists) on: licence/cost (gate),
performance, security posture, ease of use/developer experience,
maturity and release recency (latest/greatest), determinism/drift proof,
lock-in/replaceability behind core contracts, runtime fit (Cloudflare/
Worker where applicable), and maintenance activity. The evaluation table
per concern records: alternatives considered, scores, selection, evidence
(spike/benchmark/security review) or **evidence owed** with owner and
slice. Provisional scores are labelled provisional.

**Current selections (evidence status honest):**

| Concern | Alternatives evaluated | Selection | Evidence |
|---|---|---|---|
| Typed client | openapi-typescript+fetch, @hey-api, Orval, Kubb, OpenAPI Generator; Fern/Speakeasy/Stainless rejected-commercial | openapi-typescript + openapi-fetch baseline | Spike owed (§7) |
| HTTP/gateway binding | Hono, Fastify, Express, raw Worker fetch | Hono + `@hono/zod-openapi` (current binding) | Benchmark/security comparison owed at binding slice |
| Data binding | Drizzle, Prisma, Kysely, raw SQL | Drizzle + drizzle-zod (current binding) | Comparison owed at binding slice |
| Schemas | Zod, Valibot, ArkType, TypeBox | Zod (current binding; canonical model neutral) | Comparison owed at P1 |
| MCP serving/client | Official MCP TypeScript SDK, `@hono/mcp` | `@hono/mcp` serving; official SDK client candidate | Spike owed (§1.4) |
| Agentic UI | CopilotKit (OSS), Vercel AI SDK UI, assistant-ui, AG-UI direct, Mastra/LangGraph frontends (OSS forms) | None yet — spike decides | Spike owed (§8) |
| Property/mutation/dead-code | fast-check, Stryker, Knip, dependency-cruiser, ast-grep, ts-morph (SupraOps QA stack) | Adopted stack | In CI use; periodic re-evaluation |
| Package/release | tsdown/tsup, API Extractor, Changesets, publint, arethetypeswrong | Evaluate at package boundary | Spike owed |
| CLI/forms/mocks/fuzzing | Citty/oclif; RJSF/JSONForms; Prism/MSW; Schemathesis | Evaluate at sequence point | Spike owed |

Re-evaluation is periodic: a selection is best-in-class at its evidence
date, and the compatibility matrix (§9.3) records binding versions so a
better alternative can replace it through §9.1.

### 9.5 Commercial options — listed and rejected on cost

Free/open-source only is a hard rule (Venus direction 2026-12-29).
Commercial technologies are listed here so the rejection is explicit,
never silent omission, and none is a dependency in core, bindings,
generation, or operation:

| Commercial option | Concern | Disposition |
|---|---|---|
| Fern | SDK generation | **Rejected — commercial, cost** |
| Speakeasy | SDK generation | **Rejected — commercial, cost** |
| Stainless | SDK generation | **Rejected — commercial, cost** |
| CopilotKit Cloud | Agentic UI hosting | **Rejected — commercial, cost**; OSS CopilotKit self-hosted remains evaluate (§8) |
| LangSmith | Agent observability/eval | **Rejected — commercial, cost**; OSS alternatives evaluated if needed |
| Mastra Cloud | Agent hosting | **Rejected — commercial, cost**; OSS form only if evaluated |
| Any paid tier of an adopted OSS project | Any | **Rejected — commercial, cost**; free/open-source form, self-hosted, or replace |

A commercial option may be reconsidered only by explicit owner decision
recorded here with cost justification — never by a slice quietly adopting
a paid tier.

## 10. Security and robustness

1. Verified caller context (user, tenant, broker, delegation) resolved by
   the gateway, never client-supplied; permission, approval, entitlement,
   and limits enforced before dispatch to the named service.
2. Generated projection strips undeclared output fields; fallback/derived
   data is labelled wherever it surfaces, never presented as live.
3. Idempotent mutating receivers; bounded retry with jitter; circuit
   breakers and rate limits on every external connector.
4. Events structured, correlation-identified, schema-validated; consumers
   tolerate additive change, reject unknown critical fields by name.
5. Advertised surfaces are implemented surfaces: a documented operation
   that does not answer at runtime is a defect, pinned by runtime tests.

## 11. Acceptance for this solution

Reference capability plus one plug-in built only through the five
interface families; census zero for deep imports/hand contracts in slice;
core-dependency census proving technology independence (§9.2); every
binding TCK-green and in the compatibility matrix (§9.3); drift and
planted-invalid CI proof; world-class criteria §2 each evidenced or
named owed; technology dispositions §9 recorded with spike results where
evaluated; serial merge; live proof named owed until exercised.
Foundation proof owed until demonstrated: one concern re-bound to a
second technology with zero definition/capability change.


## 12. Interface count — how many interfaces really need to exist (OI-026)

### 12.1 Counting clarification

"Interface" is used at three levels: family/plane (Author, Operate,
Consume), contract (independently versionable boundary), and package/entry
point. Counts need not be equal. The five families in §3 contain more than
five contracts already: definition, creator, generator, validator, operator,
consumer, service/port/adapter, registry consumption, test/proof harness,
built-in MCP client, TCK, technology bindings. Five is a documentation
grouping, not a complete contract count.

### 12.2 What world-class SDK developers do — commercial lessons without buying

Commercial API SDKs (Stripe, OpenAI, Twilio) expose mainly the consumer
interface because customers consume, not create capabilities; authoring/
generation/validation stay internal (Stripe OpenAPI feeds SDKs/CLI/docs;
OpenAI/Twilio publish OpenAPI generating SDKs/mocks). Lessons borrowed,
products rejected on cost (§9.5): specification overlays, generated
docs/examples, breaking-change detection, small hand-written veneer over
generated code. Do not copy their public interface count — SupraKit authors
create, extend, and operate.

Cloud platforms (AWS Smithy, Microsoft TypeSpec/Azure, Google GAPIC/AIP)
separate definition, generation (emitters), validation (model validators/
linters, pluggable, organisational standards), management/control plane,
data-plane consumption, and implementation. Azure separates management
libraries from data-plane client libraries — privilege differs. CDK merges
authoring+synthesis in user experience but keeps intermediate artifact
(cloud assembly); creator+generator can share one author journey, contracts
stay separate with canonical definition between them. Pulumi shows
implementer/provider contract is distinct (provider executable + schema +
generated multi-language SDKs). Backstage shows cost of many extension
interfaces (plugin/module/service/extension point proliferation). Kubernetes:
validation is admission/cross-cutting; "operator" naming collision noted —
"operate/control plane" clearer.

### 12.3 Assessment and merge/split candidates

Creator, operator, consumer are audiences/planes; generator is extension
mechanism; validator is cross-cutting quality/evidence; implementer/provider
is a hidden audience/runtime contract that must be named. Creator+generator:
group, do not merge contracts (merging recreates hand seams/second
definitions). Validator: cross-cutting with own contract/authority,
planted-invalid proof, independent review — never ownerless/self-certifying.
Operator vs consumer/tenant admin: separate contracts/privilege, shared
generated-operation mechanism. Implementer/provider: split at contract
level. Agent: no sixth family — agent is author, consumer (MCP), and
operated entity; agent-only family risks back door. Registry/TCK/MCP client:
named subcontracts/profiles, not families.

### 12.4 Options

Option A three families Author/Operate/Consume + cross-cutting conformance
(simplest, matches build/control/data trust boundaries; risk Author dumping
ground — mitigate separate entry points, dependency census, no god barrel).
Option B four families Author/Extend/Operate/Consume (distinguishes few
extension authors; better if independent generator/binding implementers).
Option C five families current (checklist completeness; mixes categories,
hides implementer, encourages five packages/teams by symmetry). Option D
six-plus (visibility; Backstage-like proliferation, governance cost).

### 12.5 Provisional recommendation (not decided, OI-026)

Three top-level families plus cross-cutting conformance: Author (definition,
creator, implementer, generator, binding contracts), Operate (registration,
lifecycle, configuration, health, approvals, budgets, audit, proof),
Consume (typed client, MCP + built-in MCP client, UI/Copilot, tenant admin,
discovery), Conformance/validator cross-cutting (definition validation,
drift/census, contract/property tests, TCK, admission, runtime validation,
proof state). Three families, seven-plus named contracts — never claim only
three interfaces exist. Five current terms remain completeness checklist.
Promotion trigger to four families: independent generator/binding audience,
independent release cadence, or separate security certification. Decision
criteria: audience, trust/privilege, lifecycle, independent implementers,
version cadence, failure consequence, dependency direction, proof authority,
scale. Evidence needed: contract census, author/extension journey tests,
privilege test, validator-independence test, version-change simulation,
audience count.

## 13. Multi-language external SDK consumers — FOSS evaluation (OI-027)

### 13.1 Verdict

Yes, possible with FOSS only. Licence cost zero (MIT/Apache-2.0/BSD-3);
ownership cost not zero — polish, per-language CI matrix, registry
publishing (npm/PyPI/Maven/NuGet/RubyGems/Packagist/Go modules), versioning,
smoke tests become ours. No single FOSS tool best at everything; provisional
hybrid, one best tool per tier, all fed by same OpenAPI projection from the
one definition. TypeScript core; external consumers Python/Java/Go/C#/Ruby/
PHP/etc. consume generated SDKs, never a second definition.

### 13.2 Provisional path (not decided)

TypeScript: hey-api `@hey-api/openapi-ts` (MIT, modern fetch/Zod/TanStack,
pin exact pre-1.0 version). Python/Java/Go/C#/PHP: Microsoft Kiota (MIT,
stable exactly this set, one consistent client model, runtime abstractions
dependency, subset generation). Ruby + long tail: OpenAPI Generator
(Apache-2.0, 50+ generators, fills Kiota preview Ruby). MCP/agentic: own
projection from one definition with allowlist — no SDK generator gives
production MCP; 500 operations must not become 500 tools; SDK and MCP are
sibling projections. Fallback: OpenAPI Generator all non-TS if Kiota fails
spike.

### 13.3 Evaluated alternatives

OpenAPI Generator: all languages, OpenAPI 3.1 beta, uneven per-generator
quality, Mustache templates, Java CI runtime, avoid template fork.
Kiota: stable C#/Go/Java/PHP/Python, preview TS/Ruby/Dart, consistent not
branded, predictable for agents. NSwag: MIT, C#/TS only, OpenAPI 3.0 only,
niche fallback. TypeSpec: MIT, client emitters preview, no Ruby/PHP, second
definition language — rejected as SDK layer. Smithy: Apache-2.0, uneven
external maturity, Python unstable/Ruby preview/no mature C#/PHP, second
IDL — rejected. protobuf/gRPC: BSD/Apache, binary RPC replaces OpenAPI
projection, transcoding burden — rejected for external REST SDKs. Apache
Thrift: Apache-2.0, 28 languages, dated/uneven, no REST/OpenAPI — rejected.
hey-api: TS best-in-FOSS, Python initial development. openapi-typescript:
MIT types-only, maintenance-mode report to verify, internal/minimal only.
Commercial Fern/Speakeasy/Stainless: listed, rejected on cost (§9.5).

### 13.4 Constraints and spike criteria

OpenAPI version constraint: hey-api/openapi-typescript handle 3.1, OpenAPI
Generator 3.1 beta, NSwag 3.0 only — emit 3.0-compatible SDK projection or
prove 3.1 per generator, pin in CI. Generated-code licence clean; audit
runtime dependencies consumers inherit. Publishing is hidden programme:
start languages with named external consumer, generate-on-demand rest.
Spike pass/fail in CI: representative slice (auth, pagination, unions,
nullable/optional, enums, dates/decimals, multipart, streaming, structured
errors, idempotency) generates+compiles clean, contract smoke per language,
no silent field loss, deterministic regeneration/drift, licence/dependency
audit, agent task test (LLM writes working call from SDK+README first-try),
publish dry-run, generator upgrade blast radius. Decision rule in OI-027.

## 14. Success criteria — architecture measures

Success criteria are defined once in suprakit.md §9 (dependency on
existing work, value measures V1–V10, co-evolution stages, census
metrics, adoption/retirement, SC-1–SC-9, failure criteria). Architecture
proof obligations from this solution: core dependency census zero
framework/ORM/runtime/vendor types (SC-2); deterministic generation with
planted-drift CI failure (SC-3); TCK-green bindings and independence
re-bind with zero definition change (SC-4); built-in MCP client agent
journey proof (SC-6); licence census commercial count zero at every gate
(SC-9). "SupraGate" is not an architecture component on main: verified
mechanisms are Policy Gate (merge enforcement) and the one gateway
(runtime ingress); name/owner/home is open item OI-031.


## 15. Agentic SDLC — automatic verification, autonomy, adaptation (OI-032–OI-034)

Venus direction 2026-12-29: approval must be an automatic verification
process that adds value; manual approval only where needed; no wasting
cycles waiting on approvers. Question asked: in an agentic software
development lifecycle what is the best way, are there standards for an AI
SDLC, and is the lifecycle itself autonomous and adaptive? This section
is the one home for the answer in this package. SupraOps executes it
(`docs/supra/supraops.md`, Policy Gate); this section does not create a
second pipeline, gate, or process.

### 15.1 Census — what already exists, no duplicate

Verified on origin/main `982cc805` 2026-12-29:

| Home | Already carries | Gap this section closes |
|---|---|---|
| `suprahub-solution.md` §5, §8, §12 | One definition incl. human-approval requirement; generation pipeline; SupraOps delivery, Policy Gate/drift/required checks, serial merge queue, different-author approval for sensitive evidence (§12.3) | No AI-SDLC standards map, autonomy levels, adaptive loop, or risk-tiered approval rule |
| `fully-generative-ai-sdlc-plan.md` §4.4, §5–§7 | AI in lifecycle with deterministic generation and mechanical proof; gap register; acceptance before "fully generative" may be claimed | Approval still click-based in practice; no autonomy/adaptation model |
| `docs/supra/supraops.md` + `supraops-solution.md` | Policy Gate checks, census ratchets, zero-approval superseded closure (#8818), preflight = local same commands, CI confirms never discovers | Owner-review check (ab) requires manual APPROVED per touched domain — the cycle waste Venus named |
| `ADD.md` §1, §3.3, §5.1 | Agent proposes, deterministic services validate/authorize/execute; agent identity/intent is not authority; approval tied to exact proposal version, revalidated before execution | Runtime principle exists; SDLC application of it (who approves a change) not stated |

Origin of the manual gate, confirmed by CISO-bhdm 2026-12-29: CISO
introduced the all-relevant-owner correction in PR #9007 (review-owner
registry in SupraReg generating CODEOWNERS + owner-reviews, Policy Gate
check (ab), exact-head APPROVED, author excluded). Ownership: SupraReg
definition + SupraOps generation/Policy Gate are technology/CTO; CISO
owns security invariants, not the process. CISO accepts the value
verdict: a click gate costs cycles without adding proof (#9007 itself
merged with zero reviews). The fix below is CISO's proposal, adopted
here as provisional architecture pending OI-032 decision recording.

### 15.2 Standards for AI / agentic SDLC — census and disposition

There is no single "agentic SDLC standard". The best way is a composed
stack: lifecycle process standard + AI risk/governance framework +
agent-security taxonomy + supply-chain provenance + delivery metrics,
each mapped to a mechanism that already exists here. FOSS-only rule
(§9) applies: free frameworks are adopted; paid texts are cited/mapped
only, never a dependency; commercial frameworks are listed and
rejected on cost.

| Standard / framework | Cost | What it governs | Disposition here |
|---|---|---|---|
| NIST AI RMF 1.0 (AI 100-1) + Generative AI Profile (AI 600-1) | Free | Govern/Map/Measure/Manage across AI lifecycle; 12 GenAI risks incl. confabulation, human-AI configuration, value chain | **Adopt as governance map.** Govern = owner/roster + this register; Map = capability definition §5 risk/approval fields; Measure = generated tests/evals/census in CI; Manage = adaptive loop §15.5, incident/retirement |
| ISO/IEC 42001:2023 (AI management system) | Paid text/certification | Certifiable AIMS: policy, roles, risk + impact assessment, controls, continual improvement | **Map only, do not buy/certify now.** Structure mirrors NIST Govern/Manage; revisit only if a customer/regulatory requirement names it (OI-034) |
| ISO/IEC 23894:2023 (AI risk guidance) | Paid text | AI risk identification/treatment guidance | **Map only.** Risk treatment realized as definition-declared approval tier + Policy Gate checks |
| ISO/IEC 5338:2023 (AI system life cycle processes) | Paid text | AI lifecycle processes layered on 12207/15288 | **Map only.** Our lifecycle stages §15.4 align; no text dependency |
| ISO/IEC/IEEE 12207 (software) + 15288 (system) life cycle processes | Paid text | Canonical SDLC process vocabulary | **Map only.** Stage names in SupraOps already cover plan/build/verify/deliver/release/operate/retire |
| IEEE 7000-2021 (ethical concerns in system design) | Paid text | Values → traceable requirements → verification, continuous re-evaluation | **Map only.** Traceability realized as completeness checklist + definition-to-proof chain; values conflicts are sensitive approvals §15.6 |
| OWASP Top 10 for LLM Applications + Top 10 for Agentic Applications (ASI01–ASI10) | Free | Prompt injection, excessive agency (excess functions/permissions/autonomy), tool misuse, identity abuse, memory poisoning, rogue agents, human-trust exploitation | **Adopt as threat taxonomy.** Controls §15.3: least agency, authorization outside the model, scoped identity, human approval for high-impact actions, kill switch, audit |
| SLSA (Supply-chain Levels for Software Artifacts) + in-toto attestations | Free | Build/source provenance, verifiable metadata, automatic verification against policy | **Adopt as provenance model.** Every change/artifact carries generated evidence bundle; verification is automatic policy evaluation, not a click |
| OpenSSF Scorecard / Security Baseline / S2C2F | Free | Automated repo/supply-chain security heuristics | **Adopt as census input.** Scorecard-style checks join SupraOps QA census; heuristics never replace planted-proof gates |
| NIST SSDF (SP 800-218) | Free | Secure software development practices | **Adopt as practice checklist map** for SupraOps verify stage |
| DORA metrics (deployment frequency, lead time, change failure rate, restore time) | Free (research) | Delivery performance measurement | **Adopt as outcome metrics** §15.7; approval wait time is a lead-time defect to drive to zero for low-risk |
| SAFe (Scaled Agile Framework) | **Commercial — rejected on cost** | Scaled agile ceremonies/roles/certification | **Rejected:** paid training/certification/licensing, ceremony-heavy, adds manual gates — opposite of automatic verification. Learn only: portfolio-level flow visibility, already covered by census/dashboard |
| Commercial AI-governance / SDLC platforms (paid tiers) | **Commercial — rejected on cost** (§9.5) | — | Rejected; FOSS policy/attestation tooling below covers the mechanism |

FOSS mechanism candidates (evaluate in OI-033 spike, licence-verify
before adoption): Open Policy Agent (OPA/Rego) for policy-as-code
evaluation of evidence bundles; Sigstore (Cosign/Fulcio/Rekor) +
in-toto/Witness for signed attestations and verification summary;
existing in-repo Policy Gate remains the one gate — these are
implementation options inside it, never a second gate.

### 15.3 Best architecture — verification replaces approval

Principle, from ADD and OWASP alike: **the agent proposes;
deterministic mechanism verifies and authorizes; humans decide only
what mechanism cannot prove.** Authorization lives outside the model.

1. **Risk tier declared in the definition.** Every capability/change
   class carries a tier in its one definition (standard §2.5/§3.8
   execution kind + approval fields): `low` (documents, generated
   output, reversible, no auth/data/money surface), `standard`
   (deterministic code behind generated contracts), `sensitive`
   (§15.6 list). Tier is data, generated-checked, never hand-claimed
   in a PR body.
2. **Evidence bundle generated, not written.** CI generates the proof:
   exact-head checks green by name, generated census deltas,
   drift/gen:check, planted-fault tests, definition validation,
   licence census, provenance attestation (who/what built it, inputs,
   base/head). Hand prose satisfying a gate is a defect (solution
   §12.5 already states this).
3. **Policy evaluates automatically.** Policy Gate check (ab) is
   reworked: low/standard tier + complete evidence bundle = automatic
   verification PASS, no human click, serial queue enrolls. This is
   the value: proof in seconds, identical locally and in CI
   (preflight), no approver availability in the path.
4. **Manual approval only sensitive.** Sensitive tier requires a
   different approver (author excluded, roster chain lead/co-lead1/
   co-lead2, timeout escalates, never silent approval), attestation
   fields gate-checked (what risk, what evidence reviewed, expiry).
   Author-owner case skips to roster — the #9081 impossible case
   cannot recur.
5. **Head-move rule.** Approval/verification binds to evidence, not
   clicks: unchanged domain tree carries verification forward;
   sensitive tier re-verifies exact head. Approvals dismissed by
   unrelated head movement — cycle waste — end.
6. **Least agency for the agents themselves.** Scoped identity per
   lane/task, tools limited to task, budgets/limits, kill switch,
   full audit of proposals/tool calls/approvals (OWASP ASI02/03/10).
   An agent never approves its own work at any tier; automatic
   verification is mechanism, not self-approval.

### 15.4 Autonomous SDLC — autonomy levels, earned by verification

Yes, the lifecycle is autonomous — by level, per stage, earned only
where verification is strong enough that human review stops finding
what checks miss. Autonomy is never granted by enthusiasm; it is
granted by planted-proof evidence and revoked by failure.

| Level | Name | Who acts | Human role | Entry proof |
|---|---|---|---|---|
| A0 | Human-led, agent assist | Human | Does and approves | — |
| A1 | Agent-drafted, human review | Agent drafts whole artifact | Reviews every output | Spec/definition quality |
| A2 | Agent-executed, automatic verification | Agent executes; mechanism gates | Spot-checks, handles exceptions, sensitive approvals | Generated tests/census/drift catch planted faults in CI |
| A3 | Autonomous within guardrails | Agent runs stage end-to-end inside policy/budget/rollback | Owns guardrails, reviews trends not changes | Sustained A2 metrics §15.7, incident-free window, rollback proven |
| A4 | Self-adapting | System proposes changes to its own process/policy from evidence | Approves process/policy changes (always sensitive) | A3 + adaptive loop §15.5 proven; never self-approves its own authority change |

Stages (SupraOps homes): plan → design/define → build/generate →
verify → deliver/merge → release → operate → observe → retire.
Each stage carries its own level per capability family; documents and
generated surfaces are A2/A3 candidates first (tonight's blocked
document PRs are the proof of waste), trading/payment/auth paths stay
A1/A2 with sensitive approval regardless of metrics.

### 15.5 Adaptive SDLC — feedback loops that change the system

Adaptive means evidence changes the next cycle's context, evaluation,
tooling, policy, routing, or authority — durably, in the mechanism,
not in chat memory.

1. **Fast loop (per change):** verification failure → named reason →
   fix same-PR → planted test added so the class cannot recur
   silently. Reviewer/agent corrections become generated checks,
   linters, or definition fields, not repeated comments.
2. **Medium loop (per census):** generated censuses (manual surfaces,
   definitions, reopened closures, approval wait, DORA metrics)
   trend to zero/target; regression stops the line and reopens the
   owning item automatically.
3. **Slow loop (per period):** standards re-evaluation (NIST/OWASP/
   SLSA revisions), autonomy level promotion/demotion per stage from
   metrics, technology re-selection per §9.4, open-items review.
   Process/policy changes are sensitive-tier: human-approved, then
   mechanism-enforced.
4. **Incident loop:** escaped defect → root cause → new planted proof
   + tier/level demotion for the affected family until re-earned.
   Adaptation that only adds manual steps is a defect; adaptation
   must move work from human clicks to mechanism proof.

### 15.6 Sensitive — manual approval retained, exhaustive list

Different approver, author excluded, roster chain, attestation
gate-checked, exact-head: security definition/invariants; auth/
permission widening; human-approval trading/payment paths; credentials/
secrets handling; live-order/money movement; data migration or
deletion; irreversible actions; gate/ruleset/policy changes
(including this mechanism itself); genuine design/values decisions
mechanism cannot prove (IEEE 7000 traceability). Everything else with
a complete evidence bundle verifies automatically. Adding to this list
is itself a sensitive change.

### 15.7 Metrics — value proven, not asserted

Generated, in census: approval wait time by tier (target zero low/
standard); % changes auto-verified; escaped-defect rate by autonomy
level; planted-fault catch rate; reopened-closure count stays zero;
DORA four metrics; manual-surface/manual-test counts falling;
licence census commercial count zero. Autonomy promotion requires
these numbers; demotion is automatic on breach.

### 15.8 Implementation sequence (no new process)

Owner CTO (mechanism), CISO security invariants/proof. One slice
inside existing Policy Gate/SupraOps, file boundaries:
`reviewOwners.ts` registry (tier field), generator, check (ab)
rework, generated planted tests, roles/SupraOps/solution doc pointers
same PR. Planted proof: sensitive blocked without different approver;
documents/low-risk not blocked; roster timeout escalates; author
never approves; head-move carry-forward; evidence bundle incomplete
fails named. Rides the #9007 successor subject to confirmation
(OI-032); code after pr-closure correction per OI-006 sequencing
unless Venus reorders. No parallel gate, no SAFe/commercial adoption.


## Decisions owed by Venus

Open items: see register `docs/plans/suprakit/open-items.md` (solution document).

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.7.1 | 2026-12-29 | Duplicate-stamp correction (PR #9088, Policy Gate check (o)): solution document version bumped; shared evolution/open-items/changelog text kept in at most two homes, pointers elsewhere. |

Full package changelog history: see `docs/plans/suprakit/README.md` (solution document pointer).

Evolution rule: see `docs/plans/suprakit/README.md` (solution document).
