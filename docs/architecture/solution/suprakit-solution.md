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
| Version | 1.16.0 |
| Date | 2026-12-31 |
| Status | v1.16.0 — fleet feedback incorporation and CEO successor-fix disposition (§16.13), docs-only, serial after #9168; consumed #9172/#9170 generator-extraction subset named, residue 11 entrypoints/doors alias/handDoor 134 (OI-041) |
| Owner | CTO-mbshr |
| Home | `docs/architecture/solution/suprakit-solution.md` |
| Versioning | Semantic Versioning (SemVer): MAJOR breaking, MINOR additive, PATCH correction |
| Documentation standard | SupraRef landing in progress — CLO-arsi lands `docs/supra/supraref.md` after #9053 merges, OrgHub/CEO owns, CLO integrates CTO documentation rules (OI-007); until landed this package follows the directed rules and does not cite SupraRef as existing on main |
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
| A2A agent cards | Identity/operations/permissions | Generated projection `projections/a2a`, served by `bindings/a2a` (§16.2) | No hand agent cards |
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
| Unit/contract test runner (TCK execution) | Vitest | Adopted — repo test runner; TCK suites, generated contract/property tests and planted-drift proofs run under it in CI |
| Browser/journey proof (TCK UI leg) | Playwright | Adopted — repo e2e runner; generated UI journeys, Scalar try-it and accessibility proof exercised in a real browser |
| Lint/boundary rules | ESLint (+ typescript-eslint, boundaries, drizzle, import-x plugins) | Adopted — repo lint stack; definition/binding boundary and generated-file rules enforced in CI, TSDoc lint evaluated with it |
| Generated API reference from TSDoc | TypeDoc | Evaluate at package boundary — candidate to render TSDoc reference; API Extractor/API Documenter (§9) is the compared alternative, one renderer only |
| Generated diagrams | Mermaid | Evaluate — candidate for definition-derived architecture/dependency diagrams in generated reference; hand-drawn diagrams remain authored explanation, never reference |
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


## 16. Decided architecture — Venus 2026-12-30 22:51 EST

### 16.1 Decisions recorded (decided, not open)

| # | Decision | Effect |
|---|---|---|
| D1 | Extraction mechanism only | SupraKit extracts the generation/definition mechanism (§16.3); no capability moves, merges, or is absorbed |
| D2 | Hybrid creator | Typed builder producing a plain declarative definition object, delivered through scaffolding (§16.7) |
| D3 | Stock Screener v2 is the reference capability | First proof slice; deterministic, no agents in the reference path |
| D4 | hey-api spike | `@hey-api/openapi-ts` spiked against the thin baseline; adoption only on recorded evidence (§7) |
| D5 | CopilotKit spike | OSS self-hosted CopilotKit spiked per §8 criteria; no adoption before results |
| D6 | Classification §2.8 | Every aspect classified generated / manual-custom / hybrid (standard §2.8) |
| D7 | Ownership §2.6 | Product/feature/capability ownership metadata required in the definition (standard §2.6) |
| D8 | Internal versioned SDK | SupraKit ships as an internal, SemVer-versioned SDK; no public/external SDK promise in this phase |
| D9 | Fail-closed security | Missing/invalid definition, permission, classification, or proof denies; never defaults open (§16.12) |
| D10 | Sequence | definition → validator → generator → reference (Stock Screener v2) (§16.12) |

Foundation confirmation (OI-001) is likewise decided: SupraKit is its
own foundation everything leverages. Open-items statuses updated in the
register in this same change; remaining open items stay open there.

### 16.2 A2A completeness — agent cards are a generated projection

A2A was missing from this solution and from `docs/supra/suprakit.md`;
that gap is closed here and there. The A2A agent card is a **generated
projection** of the one definition (identity, skills from operations,
auth schemes from declared permissions, endpoints from the gateway
binding), emitted by `projections/a2a` and served through
`bindings/a2a` (§16.5). Hand-written agent cards are prohibited residue:
today's runtime cards (SupraVia `core/agentCards.ts`) stay as the
serving runtime until the generated projection replaces them on
equivalence proof, then archive at zero callers. Agent-card drift
fails CI like every generated surface; a capability with no declared
agent surface generates no card (fail-closed, D9).

### 16.3 Extraction census — exact move/stay, all 35 capabilities

Census on latest main (2026-12-30): SupraKit code 0 files. The
generation engine is not inside capabilities: `scripts/generate/`
18 files (operations generator 6 files emitting operations manifest,
typed client, OpenAPI ts/json, legacy census; plus rest-catalog,
deep-links, seed-index, ctrlk, document-index, design-tokens, survey,
strategy-pages, supraone-proof, codeowners, operation-contract-tests),
validator `scripts/ci/validate-definitions.mjs`, SupraOps generation
contract/registry/runner with 3 registered generators, and the single
definition contract `src/supra/supravia/gateway/defineOperation.ts`
(`defineCapability`/`defineSurface`: 0 code). `gen`/`gen:all`/`gen:check`
run scripts, not capabilities.

**Moves to SupraKit (mechanism only, reuse move-as-is):** all
`scripts/generate/**` (18), `scripts/ci/validate-definitions.mjs`,
SupraOps `generation/{generatorContract,generator,operationContractGenerator,operationContractDefinitions,componentContractGenerator,codeownersGenerator,index}.ts`
(7), and SupraVia `gateway/defineOperation.ts` (1). Move-as-is means
byte-equivalent behaviour first: each extracted generator must emit
identical output on the same inputs (equivalence proof: regenerated
tree diff empty) plus planted-drift failure, before any refactor;
old paths archive only at zero callers. Generated outputs stay where
consumed, regenerated by the kit, drift-checked.

**Per capability (35/35) — extract vs stay:**

| Capability (files) | Extracted to SupraKit |
|---|---|
| supraaud (17) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprabox (9) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| supracap (9) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| supradoc (66) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| supraexe (28) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| supraexp (126) | None. UI/journeys/EquityHub definition instance stay; `generated/*`, `seam/generatedForm.tsx` runtime derivation from generated schema, not a generator |
| supraflo (146) | None. Workflow execution/job specs stay; `core/jobDefinitionSpecBuilder.ts` runtime translation, not generation |
| supraivv (5) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprakno (20) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| supralin (19) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| supramkt (11) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| supraops (11) | **Extract** `generation/{generatorContract,generator,operationContractGenerator,operationContractDefinitions,componentContractGenerator,codeownersGenerator,index}.ts` (contract/registry/runner + 3 registered generators). Stay: `generation/reviewOwners.ts` (owner data input), `generation/supraOneProof.ts`, qa/, index.ts — Policy Gate/QA/proof consume kit verdicts |
| suprapay (14) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprapod (2) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprapre (9) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprapub (100) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| supraque (10) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprarec (12) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprareg (56) | None. Catalogue/seeds/store/API stay; `operations.generated.ts`, `catalogue/navSurfaces.generated.ts`, `seeding/seedIndex.generated.ts` are generated outputs consumed here, regenerated by kit engine |
| suprares (194) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprarev (10) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprarsi (8) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprasec (193) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| supraset (31) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprasim (9) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprasku (11) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprasoc (15) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprasrv (6) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprasub (12) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprasyn (9) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| supratap (97) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| supratik (119) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| supravia (54) | **Extract** `gateway/defineOperation.ts` only — definition contract physically housed here, mechanism not SupraVia generation. Stay: gateway runtime `registerApi/Mcp/A2aOperations.ts`, middleware, dispatch, `core/agentCards.ts` runtime cards — consume definitions, generate nothing |
| supraway (5) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |
| suprawho (6) | None — definition instances/registries authored here stay, consumed by kit engine; runtime/domain unchanged |

SupraReg, SupraExp, and SupraFlo extract nothing: catalogue/seeds,
UI/journeys/definition instances, and workflow execution stay; their
`*.generated.*` files are outputs consumed there, not generators.
Capabilities author definition instances and custom logic; they never
generate their own catalogue, projections, or forms.

### 16.4 Responsibility before/after

| Concern | Before (today) | After (SupraKit) |
|---|---|---|
| Definition contract | `defineOperation` housed in SupraVia | SupraKit `definition/`; SupraVia consumes |
| Generation engine | `scripts/generate/` + SupraOps generation files | SupraKit `generators/` + `projections/`; same outputs, equivalence-proven |
| Validation | `scripts/ci/validate-definitions.mjs` + gate checks | SupraKit `validator/`; coded, fail-closed verdicts |
| Policy Gate | Verifies (checks a–ad); generates nothing | Unchanged: verifies kit verdicts/evidence; still generates nothing |
| SupraOps | Generation files + QA/gate/proof | Gate/QA/proof only: runs kit validator/generators in CI, owns proof, generates no surfaces itself |
| SupraReg | Catalogue/seeds/store | Unchanged consumer of generated catalogue projection |
| SupraVia | Gateway runtime + definition contract | Gateway runtime only; registers generated API/MCP/A2A projections |
| Capabilities (35) | Definition instances, domain/runtime | Unchanged; author one definition, leverage kit |
| Creator/scaffolding | Hand authoring | Hybrid creator (D2) scaffolds definition + custom-logic ports |

### 16.5 Folder structure — projections vs bindings, operator, TCK

```text
src/supra/suprakit/
  definition/     canonical model, defineCapability, schema, ownership (§2.6), classification (§2.8)
  creator/        hybrid creator: typed builder + scaffolding templates
  generators/     generator contract/registry/runner (extracted engine)
  validator/      coded fail-closed validation + census verdicts
  projections/    pure definition -> artifact, technology-neutral
    api/  mcp/  a2a/  catalogue/  client/
  operator/       registration, lifecycle, effective config, health, proof-state contracts
  tck/            conformance suite every binding/projection must pass
  bindings/       technology adapters serving projections
    hono/  mcp/  a2a/  drizzle/  react/
```

**Projection vs binding:** a projection is a pure, deterministic
function definition → artifact (OpenAPI document, MCP tool manifest,
A2A agent card, catalogue rows, typed client source) with no runtime,
framework, or vendor type; it is snapshot/drift tested. A binding is
the runtime adapter that serves a projection on one technology
(Hono routes, MCP server registration, A2A endpoint, Drizzle schema,
React forms) and is replaceable without definition or projection
change. Mapping: `projections/api`→`bindings/hono`,
`projections/mcp`→`bindings/mcp`, `projections/a2a`→`bindings/a2a`,
data projection→`bindings/drizzle`, `projections/client`+forms→
`bindings/react`; `projections/catalogue` is consumed by SupraReg
(no serving binding of its own).

**Operator contents:** registration/discovery contract, lifecycle
states, effective-configuration resolution, health/readiness,
proof-state (generated/validated/live-proven) reporting, deprecation
state — contracts only; SupraOps/SupraSet/SupraReg remain the running
systems. **TCK contents:** a custom conformance suite (ours: the
assertions) executed with FOSS runners — Vitest for contract/unit,
fast-check for property tests, Playwright for browser/live journeys,
Schemathesis-class schema fuzzing where adopted — covering definition
validity, projection determinism/drift, binding equivalence,
fail-closed denials, and agent (MCP/A2A) journeys. A binding that has
not passed the TCK in CI may not be registered (fail-closed).

### 16.6 Import model — build-time vs minimal runtime

Build-time (dev/CI only, never shipped to the Worker): `creator/`,
`generators/`, `projections/`, `validator/`, `tck/`, scaffolding.
Runtime (minimal): `definition/` types + generated artifacts +
the selected `bindings/*` adapter + `operator/` contracts. Capabilities
import the definition contract and generated client/types only; deep
imports into kit internals are census-zero. The internal SDK (D8) is
versioned SemVer with generated API reference; breaking contract
change = MAJOR, additive = MINOR, correction = PATCH, each with
migration note and TCK proof.

### 16.7 Define enumeration — one authoring entry

| Form | Role | Authored by |
|---|---|---|
| `defineCapability` | **The one authoring entry**: identity/ownership (§2.6), operations subsection, data, surfaces, classification (§2.8) | Capability author (hybrid creator) |
| operations subsection | Operations declared inside `defineCapability`; no separate top-level authoring form | Capability author |
| `defineOperation` | Internal/migration form: today's sole definition function, extracted as-is, then subsumed by the operations subsection; new authoring does not start here | Kit internals / migration only |
| `defineSurface` | Not an authoring entry: surfaces are declared sections of the capability definition and projected (§16.5); no separate define call | — (0 code today) |
| `defineBlock` | Declared UI/block section inside the definition (hybrid/manual-custom per §2.8), not a second definition | Capability author, as a section |
| `definePipeline` | Declared workflow/pipeline section inside the definition, executed by SupraFlo/SupraTik, not a second definition | Capability author, as a section |

One definition, sections within it; every additional top-level
`define*` would be a second definition and is prohibited.

### 16.8 Definition format

Authored as a **typed TypeScript object** through the hybrid creator
(compile-time checking, agent-authorable, refactor-safe); the
**canonical interchange form is generated JSON Schema** emitted from
the definition contract — validators, generators, catalogue, and
external tooling consume the JSON Schema, never a hand-maintained
copy. Drift between typed contract and generated schema fails CI.

### 16.9 Zod stack — one schema technology, no zod-mcp

Zod is the schema library end to end: definition/input/output schemas
in Zod; Hono zod validator (`@hono/zod-validator` /
`@hono/zod-openapi`) at the API binding; `drizzle-zod` deriving
insert/select schemas at the data binding; `zod-openapi` (via the
Hono OpenAPI binding) for the OpenAPI projection; Zod → JSON Schema
conversion for the canonical schema (§16.8); MCP SDK native Zod
support for tool input schemas. There is **no `zod-mcp` package** in
the stack: the kit generates MCP registration (tool name, description,
Zod input schema, handler wiring, annotations) from the definition
into `bindings/mcp`; hand MCP registration is residue. One schema,
every surface — a second schema dialect is a defect.

### 16.10 Technology names — v1.12 census disposition

Vitest, Playwright, ESLint, TypeDoc, Mermaid (missing word-for-word
before v1.12) are dispositioned in §9: Vitest/Playwright/ESLint
adopted repo stack (TCK execution, browser proof, lint/boundary
enforcement); TypeDoc/Mermaid evaluate at the package/generated-
reference boundary (generated API reference and diagrams; adoption
only on spike evidence, FOSS only).

### 16.11 Patterns and responsibilities — spec-first SDK separation

Spec-first: the definition (spec) precedes and generates every
surface; code-first hand surfaces are residue. SDK separation of
responsibilities: `definition` owns meaning, `creator` owns authoring,
`validator` owns verdicts, `generators`/`projections` own artifacts,
`bindings` own technology, `operator` owns runtime state contracts,
`tck` owns conformance proof, SupraOps owns CI gate/QA/proof,
Policy Gate owns verification of evidence. Pattern basis (§4) applies
inside these boundaries — ports/adapters at bindings, plug-in/microkernel
at the generator registry, anti-corruption layer per binding — never
pattern soup across them.

### 16.12 Sequence, reference, spikes, fail-closed security

Sequence (D10): (1) definition contract + `defineCapability` +
ownership/classification; (2) validator fail-closed with coded
errors and planted-invalid proof; (3) generator extraction move-as-is
with equivalence + planted-drift proof, projections incl. A2A;
(4) reference: Stock Screener v2 end to end on the kit (deterministic,
generated client/form, live proof on the owner's page named owed
until exercised). hey-api (D4) and CopilotKit (D5) spikes run inside
their slices; neither blocks the sequence and neither is adopted
without recorded evidence. Fail-closed (D9): unknown/missing
permission, classification, ownership, schema, or proof denies the
operation/projection/registration with a coded error; no permissive
default, no silent fallback, no grandfathered pass presented as proof.

**Step 3 subset landed (issue #9170):** the generator
contract/registry/runner, three registered generators,
operation-contract definitions, operations generator (6 files)
and generated-output compare helper moved as-is into
`src/supra/suprakit/generators/` — 14 of the 25 census engine
files — consumers migrated in-slice, old paths archived
deprecated superseded-by at zero callers. Equivalence: generated
outputs byte-identical except provenance header path lines
(hash census, normalized identical); planted drift fails the
runner check and gen:check. The catalogue projection
(`projections/`) consumes the Stock Screener v2
definition and emits `src/generated/capability-catalogue.generated.json`
drift-checked in gen:check; its
`governance.catalogue-codeowners-census` classification moves
residue → proven for that aspect only. Residue exact: 11
`scripts/generate/` entrypoints (gen-design-tokens,
generate-codeowners, generate-ctrlk-index,
generate-deep-link-catalog, generate-document-index,
generate-operation-contract-tests, generate-rest-catalog,
generate-seed-index, generate-strategy-pages,
generate-supraone-proof, generate-survey-mapping), owner
CTO-mbshr, successor step-3 follow-up under #8116 — moving all
18 script files at once would rewrite provenance headers across
277 referencing files and break byte-identical equivalence.
Gateway runtime stays SupraVia; reference end-to-end (step 4)
and live proof remain owed (deploys paused).

**Slice 1+2 landed (issue #9162):** definition contract +
hybrid creator + fail-closed validator are code in
`src/supra/suprakit/{definition,creator,validator}/` behind the
`@supra/kit` barrel, with the canonical JSON Schema generated from
the Zod definition schema and drift-checked in the SupraOps QA
"definition validator" CI step; Stock Screener v2 reference
definition authored in `src/supra/suprares/core/` validates there
(definitions census 1/35 → 2/35). Generator extraction (step 3)
and reference end-to-end (step 4) remain residue, named as such;
generated/hybrid classification bases carry `proofStatus: residue`
until planted-drift proof lands. Live proof owed: deploys paused,
merged is not live.

### 16.13 Fleet feedback incorporation and CEO successor-fix disposition (2026-12-31)

Sequence and classification: this document change is **docs-only** and
serial after pr-closure PR #9168. It claims no code, no generation,
and no live surface. Consumed slices are named, not re-claimed:
#9161/#9160 (decided-architecture documents, merged), #9164/#9162
(definition contract, hybrid creator, fail-closed validator, Stock
Screener v2 reference definition, merged at `01a272808`), and
#9172/#9170 (generator-extraction subset, merged: 14/25 engine files
in `src/supra/suprakit/generators/`, equivalence and planted-drift
proof, Stock Screener v2 catalogue projection drift-checked in
gen:check, `governance.catalogue-codeowners-census` residue → proven
for that aspect only). Residue after #9172, exact: 11
`scripts/generate/` entrypoints, `@supra/*/doors` aliases and imports,
handDoor baseline 134 unchanged, and the one generated capability
denominator — successor slice under #8116, OI-041. Every other
generator, projection, binding, operator, and TCK statement below is
a requirement with proof owed, never a mechanism that exists beyond
the consumed subset named here. Live proof
is owed: deploys are paused and Docker-only, merged is not live, and
no Docker/index live-surface proof is claimed by this docs change; the
generated document indexes are regenerated by
`scripts/generate/generate-document-index.mjs` in this change and are
the only generated artifact it ships.

#### 16.13.1 CAIO — agentic projections, spikes, SupraFlo, extraction

1. A2A agent cards and MCP tool registrations are **generated
   projections** of the one definition. A CI drift check regenerates
   both projections and fails on any byte difference from the committed
   output; a hand-edited card or registration is a defect, not a
   source. Census counts only homed/defined/generated projections.
2. The CopilotKit spike verdict is evidence-bound: generated surfaces
   and MCP through the one gateway only, no parallel navigation, no
   hand doors. The spike record names the exact head, the generated
   catalogue consumed, persona behaviour, and a pass/fail verdict per
   gate in §16.13.6; absence of that record means no adoption.
3. hey-api remains spike-only (OI-003): adoption requires determinism,
   drift, bundle/runtime, type-quality, licence, and supply-chain
   evidence (§16.13.8) against the thin typed-client baseline.
4. SupraFlo workflows are authored once in their SupraFlo home
   (#8814); SupraKit generates the binding/projection only and never
   becomes a second workflow authoring surface.
5. Inventory before extraction: a generated census names every
   existing duplicate component/utility, its callers, and proven
   repetition. Only proven repeats extract into the SupraKit home with
   generated exports/tests/reference docs; duplicates archive only on
   zero-caller proof both ways (no caller of the duplicate, no caller
   lost by the survivor). Nothing moves speculatively.
6. Sequence is definition → validator → generator → reference; this
   feedback change is serial after #9168, with #9172/#9170 consumed. Fail-closed and
   ownership: the validator and every projection fail closed on
   unknown/missing ownership metadata; ownership stays with the owning
   lane (CTO for SupraKit), builders do not acquire ownership.

#### 16.13.2 CLO — document control, licence, governance, deprecation

1. One document-control table per document. Duplicate tables are
   removed in this change; version, date, and status agree across the
   control table, changelog head, and any pointer. A status line never
   restates a superseded version (the v1.9/v1.7.1 mismatch class).
2. Open-items summary and detail are one register: every summary
   status equals its detail status in the same change (OI-001–004,
   OI-024, OI-035–038 corrected to decided/spike-approved in detail;
   OI-039–041 added summary and detail together).
3. Completeness denominator is the current mapped row count, not the
   historical 97-item v1.6.0 count; rows are in numeric order and
   unmapped is 0 or the change does not ship.
4. Licence census fields are exact per technology: exact licence
   identifier, exact version evaluated, source URL/record, copyleft
   and SaaS-use analysis, notice/attribution obligation, and
   compatibility verdict. Spike records carry the same fields; a
   licence claim without them is unproven.
5. Governance: owner, builder, and collaborator roles are defined once
   in `docs/agents/roles-and-review.md` and pointed to, never restated
   (suprakit.md §10). A lane label or attribution hashtag is a claim,
   not proof of review, ownership, or acceptance.
6. Deprecation records live in `docs/architecture/adr/deprecations/`;
   retirement archives losslessly to a path-mirrored location under
   repo-root `archive/` once unreferenced, never deletes outright.
7. SupraRef (OI-007) stays open until `docs/supra/supraref.md` lands
   and is linked from the index; until then no document cites SupraRef
   as existing on main.

#### 16.13.3 COO — operator, scheduler port, generated homes, retirement

1. Operator surfaces (admin/CLI/console) are generated from the
   definition like every other surface; a hand-built operator page is
   residue counted in the census, never coverage.
2. SupraTik is the one scheduler. SupraKit exposes a scheduler **port**
   only; it does not implement scheduling, timers, or a second engine.
3. Generated homes from #9099 are consumed as categorized census
   input: each generated home is categorized (generated / manual-custom
   / hybrid per §2.8) in the census, and uncategorized homes fail
   closed.
4. SupraTik and SupraExe are reference consumers through exact named
   ports; the plan names the port, the definition section, and the
   acceptance evidence per consumer (plan §2.9). No consumer reaches
   past the port into kit internals.
5. Ownership metadata is consistent: `reviewOwners` data and the
   definition ownership fields (§2.6/OI-035) must agree, generated from
   one source. The known SupraPub ownership conflict is named as an
   open conflict to reconcile in the generated census, not silently
   resolved by either registry.
6. Every census includes in-flight PRs/branches as a named category so
   a count never claims absence while work is in flight.
7. Retirement requires zero-caller proof both ways and exact-head
   evidence for operator surfaces (the head the evidence was gathered
   on is recorded; evidence from another head is not transferred).
8. Sensitive operations stay manual-approval per §15.6; generation
   never removes a sensitive gate.

#### 16.13.4 CDO — one denominator, data baseline, lineage

1. Capability denominator: the 35 vs 33 vs 32 (and directory/registry)
   counts are reconciled by **one generated denominator** from a
   registry/census artifact. That artifact did not land in merged
   #9172/#9170 (catalogue projection for Stock Screener v2 only); it
   is residue for the successor slice under #8116. Until that
   artifact exists, documents name the discrepancy and restate no
   hand-counted denominator as fact; definitions coverage is reported
   as numerator over the generated denominator only.
2. Data baseline: 3NF with zero exceptions, ACID, one baseline schema
   regenerated from the definition. Regeneration is structure-only;
   renames must be declared; destructive change fails closed. There is
   no hand migration path: the wording "migrations generated" means
   the regenerated baseline plus declared-rename/destructive refusal,
   never generated hand-edited migration scripts. Seeding is seedable
   and idempotent; tenant scope is explicit on every row/operation.
3. Lineage and retention are required definition fields; the validator
   fails closed when either is missing, and generated lineage/retention
   records are projections, not hand registers.
4. Baseline/redeploy idempotence evidence: redeploying the baseline on
   a populated canonical store is refused or a proven no-op, with the
   refusal/idempotence test named in the data slice acceptance
   (plan §2.9). No evidence, no claim.

#### 16.13.5 CPO — experience boundary and reference journey

1. UX exception boundary: only digest, charts, KPI, diagnostics, and
   monetization surfaces may be manual-custom/hybrid designed
   experience. Everything else is generated; a hand-built surface
   outside the boundary is a defect counted in the census.
2. Census denominator for experience: the Equity matrix is reported as
   114 total, 82 generated / 32 exception-or-residue, regenerated by
   census; the matrix, not prose, is the count home.
3. Fluent GUI binding is pinned: one importer of the Fluent binding,
   swappable behind the port; shared components/forms/tables/charts
   come from the generated catalogue, not per-capability copies.
4. Dark/light/system theming is token-driven from generated tokens;
   UI text is externalized in the content catalogue, never hardcoded
   in components.
5. Persona surfaces are role-driven: nothing persona-specific is
   stored client-side, there is no persona selector, enforcement is
   server-side, and non-regression covers logout, Ctrl+K, user menu,
   and menus. Every action has a unique URL.
6. Reference journey proof: Docker plus Chrome, Run exercised,
   scanned count greater than 0, exact coded error surfaced on
   failure. CopilotKit gates: generated catalogue, Ctrl+K, and persona
   behaviour with no parallel navigation. Schema-forms: presets and
   tabs are definition-declared, errors are Zod-coded. The Screener
   reference is the full `ScreenerResultsView`, not a partial table.

#### 16.13.6 CFO — data ownership, providers, paid runs, cost

1. Data validator: one owner per table, no projections of owned data
   into second stores, 3NF, externalized DML/DDL, drizzle-zod drift
   checked in CI. Owned adapters only; the ledger is double-entry,
   idempotent, reversal-based, with period-close semantics.
2. `brokerId` and `dataProviderId` are independent: Alpaca is a broker,
   not a data provider. No silent fallback between broker and provider
   or between providers; fallback is explicit, labelled, and audited.
3. Paid-run entitlement and debit flow through SupraPay/FinHub:
   reserve → commit or refund, idempotency-keyed, price pinned at
   reserve time, delivery audited. Finance journeys prove debit once,
   refund on failure, and no double-charge under retry.
4. Cost model is measured, not asserted: census before/after for
   generation, CI, quota, and defect counts per slice; a slice with no
   measured delta claims no saving.

#### 16.13.7 CISO — secrets, tenant override, identity, supply chain

1. Version drift across documents is a defect class (§16.13.2);
   secrets are by reference only, and a generated secret scan runs in
   CI over generated output as well as source.
2. Tenant override: isolation per tenant, caller-disable honoured,
   precedence explicit, every override audited, default deny. The
   never-widen invariant is proven by a planted-widening TCK case that
   must fail closed.
3. Identity lifecycle — delegation, step-up, revocation, session —
   stays with SupraSec/Who; SupraKit generates the binding and never
   becomes a second identity store.
4. A2A agent cards are censused with expiry: an expired or
   unregistered card fails discovery closed (§16.13.1 drift rule
   applies to card content).
5. hey-api and CopilotKit supply-chain criteria: exact version pin,
   licence census fields (§16.13.2), provenance/attestation where
   available, no install scripts beyond reviewed set, and a recorded
   spike verdict before adoption.

#### 16.13.8 CIO — deferred, registered

CIO feedback is deferred and registered as OI-040 with owner and
evidence owed; deferral is recorded, not silent, and no CIO surface is
claimed conforming until OI-040 closes.

#### 16.13.9 CEO successor-fix disposition (#9161 / #9164 reviews)

| Review item | Disposition in this docs-only change |
|---|---|
| Scope-capability aligns to suprakit | PR body Scope-Capability: suprakit; one owning capability, doc-sync owning suprakit |
| Docs-only reclassification; consumed slice named | §16.13 head: consumed #9164/#9162, #9161/#9160, and #9172/#9170 generator-extraction subset named, not re-claimed here |
| Generated indexes regenerated and included | `generate-document-index.mjs` run; index diff included in manifest |
| Census artifact generated proof, no handDoor claim | Landed in #9172: kit generators (14/25), catalogue projection and drift proof. Not landed: one generated capability denominator; handDoor baseline remains 134 (`config/archive-census-baseline.json`, generated by `scripts/ci/archive-census.mjs`); this change moves no code and claims no census delta; denominator/handDoor movement is successor acceptance under #8116/OI-041 |
| Fake generation / handDoor 134 / scope mismatch (#9164) | Catalogue projection generation is proven only for the consumed #9172 aspect; handDoor 134 and remaining surfaces named as residue; no other generation claimed without CI drift proof (§16.13.1) |
| Doors alias/imports | Still present on main after #9172 in `tsconfig.json` (`@supra/*/doors` aliases, e.g. `@supra/exp/doors`, `@supra/sec/doors`, `@supra/res/doors`, `@supra/pub/doors`, `@supra/tap/doors`) and imports; removing aliases is **residue code work for the successor slice under #8116**, not this docs change — exact slice named in plan §2.9 and OI-041, together with the 11 remaining `scripts/generate/` entrypoints |
| SemVer jumps evidence/changelog rows | Each document moves exactly one MINOR step with a changelog row naming the additive change; no jump without evidence |
| Docker/index proof or no-live-surface reason | No live surface: docs-only, deploys paused/Docker-only; live proof owed named, not claimed |
| Predecessors 9091/9092/9094/9125/9133 | Verified live 2026-12-31: all five closed, unmerged (9091, 9092, 9094, 9125, 9133). Harvested/residue: their platform-unblock scope is not harvested by this docs change; closure proof is each PR record itself, linked in the PR body. Any unharvested functional residue belongs to the pr-closure mechanism (#9168), not silently absorbed here |
| Census delta | Docs census delta only: completeness rows 132 → 141 mapped, unmapped 0; open items 38 → 41; code census delta 0, named |
| Doc-sync one capability | Owning capability suprakit only; mapped docs are the five SupraKit documents plus generated indexes |
| Live proof owed | Named above and in PR body; merged is not live |


## Decisions owed by Venus

Open items: see register `docs/plans/suprakit/open-items.md` (solution document).

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.16.0 | 2026-12-31 | Fleet feedback incorporation §16.13 (CAIO/CLO/COO/CDO/CPO/CFO/CISO incorporated, CIO deferred OI-040) and CEO successor-fix disposition for #9161/#9164 reviews; one document-control table, version/status aligned; docs-only, serial after #9168, consumed #9164 and #9172/#9170 subset named, residue 11 entrypoints/doors alias/handDoor 134, live proof owed. |
| 1.15.0 | 2026-12-31 | Generator extraction subset (#9170, §16.12 step 3): 14/25 engine files moved as-is with equivalence and planted-drift proof, Screener catalogue projection proven for one aspect, 11 entrypoints residue named with owner successor. |
| 1.14.0 | 2026-12-30 | First code slice landed (#9162): definition contract, hybrid creator, coded fail-closed validator wired into SupraOps QA definition-validator CI step, generated canonical JSON Schema with drift check, Stock Screener v2 reference definition; definitions 1/35 → 2/35, generator/reference residue named (§16.12). |
| 1.13.0 | 2026-12-30 | Decided architecture §16 (Venus 2026-12-30 22:51 EST): extraction mechanism only with exact 35-capability move/stay census, A2A generated agent-card projection, responsibility before/after, folder structure projections/bindings/operator/TCK, import model, define enumeration, typed-TS definition with generated JSON Schema canonical, Zod stack with no zod-mcp, hybrid creator, Stock Screener v2 reference, hey-api + CopilotKit spikes, internal versioned SDK, fail-closed security, sequence definition→validator→generator→reference. |
| 1.12.0 | 2026-12-30 | Technology-name census (Venus): Vitest, Playwright, ESLint, TypeDoc, Mermaid were missing word-for-word from every SupraKit document (main and local); added §9 disposition rows — Vitest/Playwright/ESLint adopted repo stack (TCK execution, browser proof, lint/boundary), TypeDoc/Mermaid evaluate at package/generated-reference boundary. |
| 1.7.1 | 2026-12-29 | Duplicate-stamp correction (PR #9088, Policy Gate check (o)): solution document version bumped; shared evolution/open-items/changelog text kept in at most two homes, pointers elsewhere. |

Full package changelog history: see `docs/plans/suprakit/README.md` (solution document pointer).

Evolution rule: see `docs/plans/suprakit/README.md` (solution document).
