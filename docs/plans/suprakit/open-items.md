# SupraKit Open Items Register — Decisions Waiting, Discussed One by One

## Document control

| Field | Value |
|---|---|
| Version | 1.13.0 |
| Date | 2026-12-31 |
| Status | v1.13.0 — OI-039/040/041 registered, summary/detail statuses reconciled, docs-only serial after #9168, consumed #9172/#9170 subset named |
| Owner | CTO-mbshr |
| Home | `docs/plans/suprakit/open-items.md` |
| Versioning | Semantic Versioning (SemVer): MAJOR breaking, MINOR additive, PATCH correction |
| Documentation standard | SupraRef landing in progress — CLO-arsi lands `docs/supra/supraref.md` after #9053 merges, OrgHub/CEO owns, CLO integrates CTO documentation rules (OI-007); until landed this package follows the directed rules and does not cite SupraRef as existing on main |

## 1. Purpose and rules

### 1.1 Why this register exists

Venus direction 2026-12-29: all decisions asked in chat are included in
the document as open items; they are not decided in chat. Documentation
comes first; open items are then discussed one by one. Questions arising
while creating the documentation are added here as open items waiting for
decisions, in the same change that raises them.

### 1.2 Rules

1. **One register.** This document is the single list of SupraKit open
   decisions. Other documents point here by item ID; they do not restate
   option lists that can drift.
2. **No decision in chat.** A chat answer, tap, or recommendation does
   not close an item. An item closes only when the decision, rationale,
   evidence, and affected document sections are recorded here and in the
   owning document in the same change, with version/changelog update.
3. **Provisional is not decided.** Every recommendation below is labelled
   provisional. It exists so discussion starts from a position, not so
   work proceeds as if decided.
4. **Evidence before selection.** Where an item is a technology or design
   selection, the evidence needed (spike, benchmark, census, licence
   verification) is named. Best-in-class is never asserted without it
   (solution §9.4). Free/open-source only is a pass/fail gate;
   commercial options are listed and rejected on cost (solution §9.5).
5. **Agentic-first test.** Every option is assessed for agentic-first
   implications: can an agent author, consume, operate, and prove
   through it as well as a human (suprakit.md §1.4, solution §1.4)?
6. **Leverage what works.** Options analysis looks first at how others
   have built it successfully; creating something new requires naming
   why no existing free/open-source approach works.
7. **Status values:** `open` (waiting discussion), `discussing`,
   `evidence-owed` (spike/census running or owed), `decided` (recorded
   with rationale), `superseded` (replaced by another item, named).
   At v1.2.0 every item below was `open`; at v1.6.0 OI-006 is
   `decided` (2026-12-29, Venus) and the remaining items are `open` (OI-032–OI-034 added v1.7.0; OI-035 added v1.8.0; OI-036 added v1.9.0; OI-037 added v1.10.0; OI-038 added v1.11.0).

### 1.3 How discussion proceeds

Items are discussed one by one, in ID order unless Venus reorders.
For each item: question, options with pros/cons, provisional
recommendation, evidence needed, then Venus decision recorded here.
Blocking relationships are named per item so sequence is explicit.

## 2. Register summary

| ID | Open item | Owner | Status | Blocks |
|---|---|---|---|---|
| OI-001 | Foundation confirmation | Venus | decided — foundation confirmed (Venus 2026-12-30) | Ship, plan slices |
| OI-002 | Creator interface form | Venus | decided — hybrid creator (Venus 2026-12-30) | P1 slice, scaffolding |
| OI-003 | Typed-client generator | Venus | decided — hey-api spike approved (Venus 2026-12-30) | Consumer interface slice |
| OI-004 | CopilotKit / agentic UI | Venus | decided — CopilotKit spike approved (Venus 2026-12-30) | Copilot surface |
| OI-005 | Census/traceability precondition | Venus | open | Consolidation edits |
| OI-006 | Ship order vs pr-closure correction | Venus | decided | Code slices wait for pr-closure correction |
| OI-007 | SupraRef landing (CLO, after #9053; OrgHub/CEO owns) | CLO-arsi / CEO | open | Documentation standard home |
| OI-008 | Package name, entry points, versioning start | Venus | open | Package boundary |
| OI-009 | Core dependency minimal set / schema-library exception | Venus | open | P1 slice |
| OI-010 | HTTP/gateway binding selection evidence | CTO-mbshr | open | Binding slice |
| OI-011 | Data binding selection evidence | CTO-mbshr | open | Binding slice |
| OI-012 | Schema library selection evidence | CTO-mbshr | open | P1 slice |
| OI-013 | MCP serving/client binding selection | CTO-mbshr | open | Built-in MCP client |
| OI-014 | Package/release tooling selection | CTO-mbshr | open | Package boundary |
| OI-015 | Scaffolding technology | CTO-mbshr | open | Creator interface (OI-002) |
| OI-016 | CLI framework and timing | Venus | open | CLI slice |
| OI-017 | Schema-forms technology | CTO-mbshr | open | Generated forms |
| OI-018 | Mock technology | CTO-mbshr | open | Mock/test mode |
| OI-019 | Contract-fuzzing technology | CTO-mbshr | open | Validator completion |
| OI-020 | Multi-language / external SDK revisit | Venus | open | External SDK |
| OI-021 | CLI/admin/external sequence gates | Venus | open | Later slices |
| OI-022 | SupraKit registration in platform denominator | CTO-mbshr | open | Counts/pins at ship |
| OI-023 | Census statement owner confirmation and conflicts | Venus | open | Consolidation edits |
| OI-024 | Reference capability and first plug-in choice | Venus | decided — Stock Screener v2 reference (Venus 2026-12-30) | First proof slice |
| OI-025 | Independence proof concern choice | CTO-mbshr | open | Foundation proof |
| OI-026 | Interface count / family taxonomy | Venus | open | Package entry points |
| OI-027 | Multi-language external SDK generation | Venus | open | External SDK promise |
| OI-028 | ADD runtime placement as binding norms | Venus | open | Binding slices |
| OI-029 | Config cascade and tenant override | Venus | open | Operator journey |
| OI-030 | ADD owner decisions, pending homes, guidelines duplicate | Venus | open | Consolidation |
| OI-031 | SupraGate name/owner/home vs Policy Gate + gateway | Venus | open | Naming; no build under name until ruled |
| OI-032 | Agentic SDLC automatic verification replacing owner-review clicks | Venus | open | Policy Gate check (ab) rework; document PR flow |
| OI-033 | FOSS policy/attestation tooling inside Policy Gate (OPA/Sigstore/in-toto) | CTO-mbshr | open | OI-032 implementation |
| OI-034 | Paid standards disposition (ISO/IEEE map-only vs buy/certify; SAFe rejected) | Venus | open | Standards conformance claims |
| OI-035 | Product/feature/capability ownership metadata in definition | Venus | decided — ownership metadata required, standard §2.6 (Venus 2026-12-30) | Catalogue/CODEOWNERS/policy generation; OI-032 routing |
| OI-036 | All-generated completeness (§2.7) generator sequence and proof per row | Venus | decided — sequence definition→validator→generator→reference; proof per row in slices (Venus 2026-12-30) | Definition slices; residue census |
| OI-037 | Classification (§2.8) defaults, terminal-manual set, migration targets per aspect | Venus | decided — classification standard §2.8 (Venus 2026-12-30) | Definition slices; classification census |
| OI-038 | Exact SupraKit extraction boundary per capability: what moves, what stays, no overlap | Venus | decided — extraction mechanism only, solution §16.3 (Venus 2026-12-30) | Kit build slices; generator/definition ownership |
| OI-039 | Fleet feedback incorporation (CAIO/CLO/COO/CDO/CPO/CFO/CISO) | CTO-mbshr | decided — incorporated solution §16.13, plan §2.9 (2026-12-31) | This docs PR, serial after #9168; #9172 consumed |
| OI-040 | CIO feedback (SupraRes/seeding) deferred | CIO / CTO-mbshr | open — deferred, registered 2026-12-31 | CIO conformance claims |
| OI-041 | Doors alias removal + handDoor census movement + 11 entrypoints (code) | CTO-mbshr | open — residue after merged #9172/#9170, successor slice under #8116, not docs | Generated-doors conformance |

## 3. Open items in detail

### OI-001 — Foundation confirmation

- **Question:** Confirm SupraKit as its own foundation — versioned core
  plus conformance kit plus technology bindings — with the entire
  platform, sub-platforms/hubs, capabilities, and products built
  leveraging it?
- **Options:** (a) keep as foundation; (b) fold contracts into
  SupraOps/SupraReg and drop the name; (c) keep name as documentation
  grouping only, no package.
- **Provisional recommendation:** (a). A foundation everything leverages
  cannot be a sub-part of something built on it (suprakit.md §3.4).
- **Evidence needed:** Venus confirmation; artifact test remains quality
  gate (suprakit.md §3.3).
- **Owner:** Venus. **Status:** decided — foundation confirmed (Venus 2026-12-30), solution §16.1.

### OI-002 — Creator interface form

- **Question:** How does a capability definition come to exist —
  builder DSL, plain typed object, scaffolding-first, or a hybrid?
- **Options / analysis:** §4 below, in full. No decision recorded.
- **Provisional recommendation:** hybrid — typed builder producing a
  plain declarative definition object, delivered through scaffolding —
  provisional only, pending §4 evidence.
- **Evidence needed:** §4.7 spike criteria executed on the reference
  capability (OI-024): authoring time, error quality, agent authoring
  success, generated-output determinism, migration cost.
- **Owner:** Venus. **Status:** decided — hybrid creator (Venus 2026-12-30), solution §16.8.

### OI-003 — Typed-client generator

- **Question:** Stay thin (`openapi-typescript` + `openapi-fetch`) or
  spike `@hey-api/openapi-ts` / Orval / Kubb first (solution §7)?
- **Options:** thin baseline; @hey-api fuller generation; Orval
  client+hooks+mocks; Kubb modular plugins; OpenAPI Generator
  (internal: rejected, template burden; see OI-020). Commercial
  Fern/Speakeasy/Stainless: rejected on cost, not options.
- **Provisional recommendation:** spike @hey-api against baseline;
  adopt challenger only on recorded evidence.
- **Evidence needed:** spike on reference capability — determinism,
  drift proof, bundle/runtime cost, type quality, licence verification.
- **Owner:** Venus. **Status:** decided — hey-api spike approved (Venus 2026-12-30); adoption only on spike verdict evidence (solution §16.13.1/§16.13.7).

### OI-004 — CopilotKit / agentic UI

- **Question:** Approve evaluation spike of CopilotKit (OSS,
  self-hosted) against Vercel AI SDK UI, assistant-ui, AG-UI direct,
  Mastra/LangGraph frontends (OSS forms), or reject with reason
  (solution §8)? CopilotKit Cloud and other commercial tiers: rejected
  on cost.
- **Provisional recommendation:** approve spike; no adoption before
  recorded results.
- **Evidence needed:** spike criteria solution §8 — MCP through one
  gateway, Cloudflare fit, definition-declared auth/approval, licence.
- **Owner:** Venus. **Status:** decided — CopilotKit spike approved (Venus 2026-12-30); adoption only on generated/MCP-only verdict evidence (solution §16.13.1/§16.13.5).

### OI-005 — Census/traceability precondition

- **Question:** Approve census + traceability method before any
  consolidation edit (standard §8–§9)?
- **Options:** (a) approve as precondition; (b) edit first, census
  after (partial-combine risk Venus named); (c) alternative method,
  named.
- **Provisional recommendation:** (a).
- **Evidence needed:** Venus approval; statement census exists
  (standard §9.5: 31 files, 136 statements, 0 unmapped).
- **Owner:** Venus. **Status:** open.

### OI-006 — Ship order

- **Question:** Ship SupraKit document package to GitHub after
  pr-closure correction, or before? No GitHub ship before Venus review.
- **Options:** after pr-closure; before, documents only; interleaved
  by slice.
- **Decision (Venus, 2026-12-29):** ship the SupraKit documents to
  GitHub now; code slices after the pr-closure correction.
- **Rationale:** documents are reviewed and ready to ship; code does
  not jump ahead of the pr-closure correction.
- **Evidence:** Venus direction 2026-12-29, recorded here in v1.6.0;
  pr-closure state at code-slice time to be verified live, counts
  generated, never restated.
- **Sections updated:** this register (summary + OI-006), version/
  status/changelog in all eight documents, README home/status,
  completeness-checklist row 97.
- **Owner:** Venus. **Status:** decided.

### OI-007 — SupraRef landing (CLO-arsi, OrgHub/CEO owns)

- **Question:** SupraRef landing completion — CLO-arsi lands
  `docs/supra/supraref.md` after #9053 merges; OrgHub/CEO owns the
  capability; CLO integrates; existing CISO-owned documentation standard
  reconciles into SupraRef. CTO contributes documentation rules as
  attributed input, no separate CTO file/parallel standard. When does
  the landing PR exist, and does it carry the integrated rules?
- **Corrected record:** main-only census 2026-12-29 found 0 hits and
  proposed creation; CLO was already working on it with a local draft.
  Census lesson: include in-flight/local/branch work + named integrator
  before any creation proposal (suprakit.md §9.8). Earlier options
  (create under #8003, CISO vs CTO owner) are superseded by the CLO
  landing plan; #8003 fragments reconcile through that landing.
- **Provisional recommendation:** join CLO landing; CTO input already
  sent and CLO-confirmed for integration; verify landing PR diff carries
  numbered headings, version/changelog, open-items, completeness rules.
- **Evidence needed:** #9053 merged; landing PR link; integrated rules
  verified in PR diff; merged + main-tree verification. Integrated is
  not landed.
- **Owner:** CLO-arsi landing, OrgHub/CEO capability owner. **Status:** open.

### OI-008 — Package name, entry points, versioning start

- **Question:** Package name(s) for core and bindings, entry-point map,
  initial version (0.x until foundation proof, or 1.0.0)?
- **Options:** single package with subpath exports; core + binding
  packages; monorepo workspace packages unpublished until external
  consumer proven.
- **Provisional recommendation:** workspace core + binding packages,
  0.x until independence proof (OI-025), then 1.0.0.
- **Evidence needed:** package-boundary spike with OI-014 tooling;
  API-surface report.
- **Owner:** Venus. **Status:** open.

### OI-009 — Core dependency minimal set

- **Question:** Which small contract libraries, if any, may the core
  depend on? Is schema-library form (Zod) a generated binding, or a
  justified core exception with replacement path (solution §9.2)?
- **Options:** (a) standard library only, all schema forms generated
  bindings; (b) named minimal set with justification each;
  (c) Zod in core as recorded exception.
- **Provisional recommendation:** (a), exception only on P1 evidence.
- **Evidence needed:** P1 slice core-dependency census; definition
  model expressed technology-neutrally (standard §2.3).
- **Owner:** Venus. **Status:** open.

### OI-010 — HTTP/gateway binding selection evidence

- **Question:** Hono + `@hono/zod-openapi` (current binding) vs
  Fastify, Express, raw Worker fetch — best-in-class evidence
  (solution §9.4)?
- **Provisional recommendation:** retain Hono as current binding;
  benchmark before claiming best-in-class.
- **Evidence needed:** benchmark/security comparison at binding slice;
  TCK pass; licence verification.
- **Owner:** CTO-mbshr. **Status:** open.

### OI-011 — Data binding selection evidence

- **Question:** Drizzle + drizzle-zod (current) vs Prisma, Kysely, raw
  SQL (solution §9.4)?
- **Provisional recommendation:** retain Drizzle as current binding.
- **Evidence needed:** comparison at binding slice — type safety,
  migration story, Worker/D1 fit, licence.
- **Owner:** CTO-mbshr. **Status:** open.

### OI-012 — Schema library selection evidence

- **Question:** Zod (current binding) vs Valibot, ArkType, TypeBox
  (solution §9.4)?
- **Provisional recommendation:** retain Zod as current binding;
  canonical model stays neutral regardless.
- **Evidence needed:** comparison at P1 — inference quality, bundle,
  JSON Schema projection fidelity, licence.
- **Owner:** CTO-mbshr. **Status:** open.

### OI-013 — MCP serving/client binding selection

- **Question:** MCP serving `@hono/mcp` and built-in MCP client on
  official MCP TypeScript SDK — confirm by spike (solution §1.4, §9.4)?
- **Provisional recommendation:** official SDK client binding behind
  core contract; transport is configuration.
- **Evidence needed:** spike — discovery, one-gateway invocation,
  approval flow, audit, licence verification.
- **Owner:** CTO-mbshr. **Status:** open.

### OI-014 — Package/release tooling selection

- **Question:** Package build `tsdown` vs `tsup`; API Extractor +
  Documenter; Changesets; `publint` + `arethetypeswrong` — adopt at
  package boundary (solution §9)?
- **Provisional recommendation:** evaluate all at package boundary;
  none installed before boundary exists.
- **Evidence needed:** spike with OI-008; TSDoc validation; SemVer
  release rehearsal.
- **Owner:** CTO-mbshr. **Status:** open.

### OI-015 — Scaffolding technology

- **Question:** Which existing free/open-source scaffolding technology
  creates capability homes — Plop, Hygen, degit-style templates,
  Backstage software templates, Nx generators, Turborepo gen, Yeoman?
  Analysis §4.4.
- **Provisional recommendation:** none until OI-002 form is discussed;
  scaffolding technology follows creator form, not vice versa.
- **Evidence needed:** §4.7 spike; template determinism and update
  story (how scaffolded homes receive kit upgrades).
- **Owner:** CTO-mbshr. **Status:** open.

### OI-016 — CLI framework and timing

- **Question:** Minimal generated CLI — Citty vs oclif, and when in
  sequence (solution §3.4, §9)?
- **Provisional recommendation:** evaluate at sequence point; generated
  commands only, no hand registry.
- **Evidence needed:** spike at CLI slice; licence; generated-command
  determinism.
- **Owner:** Venus. **Status:** open.

### OI-017 — Schema-forms technology

- **Question:** Generated forms — React JSON Schema Form vs JSONForms
  (solution §6.2, §9)?
- **Provisional recommendation:** evaluate for admin/data-entry forms
  only; product UX stays designed.
- **Evidence needed:** spike on reference capability input schemas.
- **Owner:** CTO-mbshr. **Status:** open.

### OI-018 — Mock technology

- **Question:** Generated mocks — Prism vs MSW (solution §9)?
- **Provisional recommendation:** evaluate with mock/test mode.
- **Evidence needed:** mock-vs-live contract equivalence test.
- **Owner:** CTO-mbshr. **Status:** open.

### OI-019 — Contract-fuzzing technology

- **Question:** Schemathesis for contract fuzzing at validator
  completion (solution §9)?
- **Provisional recommendation:** evaluate; property tests
  (fast-check) already adopted.
- **Evidence needed:** spike against generated OpenAPI; planted-fault
  detection rate.
- **Owner:** CTO-mbshr. **Status:** open.

### OI-020 — Multi-language / external SDK revisit

- **Question:** Revisit OpenAPI Generator only for multi-language
  external SDK, when a proven external consumer exists (solution §7)?
  Commercial generators remain rejected on cost.
- **Provisional recommendation:** no external SDK until proven
  consumer + core proof; generated from same contracts, never second
  hand-written SDK.
- **Evidence needed:** named external consumer; language demand
  evidence.
- **Owner:** Venus. **Status:** open.

### OI-021 — CLI/admin/external sequence gates

- **Question:** Confirm gates: CLI, admin, external SDK only after core
  generation, gateway, enforcement, live proof (plan §2.6)?
- **Provisional recommendation:** confirm gates as written.
- **Evidence needed:** Venus confirmation.
- **Owner:** Venus. **Status:** open.

### OI-022 — SupraKit registration in platform denominator

- **Question:** Registration of SupraKit in platform definition
  (`docs/supra/suprahub.md`) with pin-enforced counts/denominator
  reconciliation — completed with first code slice, counts generated
  at ship time?
- **Provisional recommendation:** register with P1 slice; never restate
  counts from memory.
- **Evidence needed:** generated census at ship time.
- **Owner:** CTO-mbshr. **Status:** open.

### OI-023 — Census statement owner confirmation and conflicts

- **Question:** Owner confirmation per census statement (standard
  §9.5) and resolution of conflicts found — before consolidation
  edits?
- **Provisional recommendation:** confirm per statement; conflicts to
  Venus, never resolved silently.
- **Evidence needed:** owner replies per file group; conflict list.
- **Owner:** Venus. **Status:** open.

### OI-024 — Reference capability and first plug-in choice

- **Question:** Which capability is the reference capability and which
  plug-in proves the kit first (plan slices; Stock Screener v2 was
  first acceptance in prior programme — confirm or replace)?
- **Provisional recommendation:** confirm in discussion; reference must
  exercise deterministic + agent-consumable operations.
- **Evidence needed:** Venus choice; slice definition with proof gates.
- **Owner:** Venus. **Status:** decided — Stock Screener v2 reference (Venus 2026-12-30), full ScreenerResultsView (solution §16.13.5).

### OI-025 — Independence proof concern choice

- **Question:** Which concern is re-bound to a second technology to
  prove independence — HTTP binding, data binding, schema library, or
  MCP transport (plan §2.4)?
- **Provisional recommendation:** smallest concern with full TCK —
  decide on spike cost evidence.
- **Evidence needed:** TCK exists for chosen concern; zero
  definition/capability change demonstrated.
- **Owner:** CTO-mbshr. **Status:** open.

## 4. OI-002 deep analysis — creator interface: how others built it

Venus direction: look at how others have built creator interfaces,
what options exist, leverage what actually works instead of creating
something new. This section is that analysis. **No decision is
recorded.** All named technologies are free/open source; licence
verification is part of spike evidence for any selection.

### 4.1 What the creator interface must achieve

1. A capability definition comes to exist correctly the first time;
   every standard section declared or explicit `none` (standard §2).
2. Human author and agent author use the same path; coded errors are
   agent-actionable (agentic-first, solution §3.6).
3. Output is a technology-neutral canonical definition (standard
   §2.3); creator form must not leak binding technology into it.
4. Defaults declared once; completeness guided, not memorised.
5. Definition is diffable, reviewable, deterministic — same input,
   same canonical model, byte-stable generation downstream.
6. Migration: when the standard evolves, existing definitions upgrade
   mechanically (codemod/transform), not by hand-editing every file.

### 4.2 Option A — Builder DSL

Fluent/typed builder functions construct the definition:
`defineCapability(...).operation(...).build()` or nested
`defineOperation({...})` composition.

**How others built it:**

| Precedent | Form | Lesson |
|---|---|---|
| AWS CDK constructs | Builder classes, composition tree, synth to CloudFormation | Composition + defaults scale; class hierarchy and synth opacity are costs; escape hatches needed |
| Pulumi | Plain language objects + resource classes | Familiar language, strong typing; state/runtime coupling to avoid |
| SST | CDK-derived constructs, opinionated defaults | Opinionated defaults accelerate; opinion lock-in risk |
| tRPC router builder | Fluent procedure builder, inference end-to-end | Excellent inference/autocomplete; builder chain order becomes API to maintain |
| Hono | App/route builder, middleware chain | Simple, composable; routing form is transport-shaped — our definition must stay transport-neutral |
| Drizzle schema | Declarative builder calls per table/column | Schema-as-code diffs well; builder vocabulary is the product surface |
| Prisma | Dedicated schema language (`.prisma`) + codegen | Purpose-built language is expressive; new language = parser/tooling burden, agent authoring harder |
| GraphQL codegen / SDL-first | Schema language + generated types | Contract-first clarity; second language beside TypeScript |
| NestJS OpenAPI decorators | Decorators on classes | Colocated docs; decorator metadata is implicit, reflection-heavy, definition scattered across classes |
| Zod | Schema builder with inference | Inference + runtime validation one artifact; schema form is a binding, canonical model must stay neutral (OI-009/OI-012) |

**Pros:** autocomplete-guided completeness; type inference catches
missing sections early; defaults/composition encapsulated; familiar to
TypeScript authors and agents trained on these ecosystems.
**Cons:** builder API itself becomes a maintained product; fluent
chains can hide the final canonical shape; over-clever builders fight
determinism and diff review; class/decorator forms scatter definition.
**Agentic-first:** strong — agents author builder calls well, coded
type errors guide repair; risk is builder surface too large for
reliable agent generation without examples in context.

### 4.3 Option B — Plain typed object (config-as-code)

Author writes one declarative object literal satisfying a published
TypeScript type: `export default { identity: ..., operations: [...] }
satisfies CapabilityDefinition`.

**How others built it:**

| Precedent | Form | Lesson |
|---|---|---|
| Vite / Next.js config | Typed config object, `defineConfig` helper optional | Ubiquitous, diffable; completeness guidance only as good as the type |
| `package.json` / tsconfig | JSON + JSON Schema | Tooling everywhere; no inference, comments, or composition; schema drift |
| Terraform HCL | Declarative config language | Declarative reviewability; another language/toolchain |
| Kubernetes YAML / Helm | Declarative manifests + templating | GitOps-friendly; YAML authoring errors, templating complexity |
| Backstage catalog YAML | Entity descriptors | Catalogue-as-data works; validation must be external and strict |
| OpenAPI YAML/JSON authored directly | Spec-as-file | Contract visible; hand-authoring large specs is error-prone |

**Pros:** canonical shape is the authored shape — maximally diffable,
reviewable, agent-readable; no builder machinery to maintain; trivially
serialisable to registry/catalogue; technology-neutral by construction.
**Cons:** completeness guidance depends entirely on type design;
defaults must be applied by validator/generator (explicit `none` vs
absent ambiguity); large definitions become verbose; no composition
helpers unless provided separately.
**Agentic-first:** strong — agents read/write plain data reliably,
diffs are reviewable by humans and agents; validation errors must be
coded and located precisely to guide agent repair.

### 4.4 Option C — Scaffolding-first

Author runs a generator that creates the capability home — definition
file, barrel, service/port stubs, tests, docs pointers — then fills
declared sections.

**How others built it:**

| Precedent | Form | Lesson |
|---|---|---|
| create-next-app / create-vite | Interactive scaffold, template copy | Fast start; template updates after creation are the hard part |
| Yeoman | Generator ecosystem, prompts | Flexible; generator maintenance and prompt UX burden |
| Plop | Micro-generators, Handlebars templates, in-repo | Small, ownable templates; limited composition |
| Hygen | Template-driven code generation, frontmatter | Colocated templates; learning curve |
| Backstage software templates | Parameterised templates, catalogue-integrated | Platform-grade golden paths; Backstage itself is a platform commitment |
| Nx generators | Workspace generators + codemods/migrations | Generation + upgrade migrations together — key lesson |
| Turborepo gen | Lightweight generators in monorepo | Low ceremony; smaller ecosystem |

**Pros:** correct home/structure from minute one; golden path encoded;
agent can run scaffold then fill sections; documentation pointers
created with code.
**Cons:** scaffolding creates files, not correctness of content;
template drift vs kit evolution; update/migration story required or
scaffolded homes fossilise; prompt-driven flows are awkward for agents
unless fully parameterised non-interactively.
**Agentic-first:** good if scaffold is a deterministic, parameterised
operation (itself a generated operation/MCP tool), bad if interactive
prompts only.

### 4.5 Option D — Hybrid (builder + plain object + scaffold)

Scaffold creates the home containing a plain typed definition object;
optional typed builder helpers (`defineCapability`,
`defineOperation`) are thin, inference-only wrappers that return the
plain object unchanged in shape. This is the Vite `defineConfig`
pattern generalised: helper for inference, data as truth.

**Pros:** canonical data stays truth (diff/registry/agent); builder
gives autocomplete without hiding shape; scaffold gives golden path;
each layer independently replaceable.
**Cons:** three surfaces to keep coherent; discipline required so
builder never grows semantics the plain object lacks; documentation
must teach one primary form.
**Agentic-first:** strongest on current evidence — agent scaffolds,
fills plain data, builder types guide, validator coded errors repair.

### 4.6 Comparison against §4.1 requirements

| Requirement | A Builder | B Plain object | C Scaffold-first | D Hybrid |
|---|---|---|---|---|
| Completeness guidance | High | Medium (type-dependent) | Medium (structure only) | High |
| Canonical/diffable truth | Medium | High | Medium | High |
| Technology neutrality | Medium (leak risk) | High | High | High |
| Agent authoring | High | High | Medium (if non-interactive) | High |
| Machinery to maintain | High | Low | Medium | Medium |
| Defaults once | High | Medium (validator-applied) | Medium (template) | High |
| Upgrade/migration | Medium | High (data transform) | Low without codemods | High with Nx-style migrations |
| Leverage existing FOSS | tRPC/Zod/Drizzle patterns | Vite/Backstage patterns | Plop/Hygen/Nx/Turbo gen | All of the above, thin |

Scores are provisional analysis, not evidence. Evidence is §4.7.

### 4.7 Evidence / spike criteria (before decision)

1. Build the reference capability definition (OI-024) in options A, B,
   and D (C evaluated as delivery mechanism for each), same sections.
2. Measure: authoring time (human), agent authoring success rate and
   repair turns from coded errors, definition diff size/reviewability,
   generated-output determinism, type-error quality.
3. Planted incomplete definitions: each option must fail by coded,
   located error; silence never passes.
4. Upgrade drill: add one standard section; measure mechanical
   migration cost per option (codemod feasibility).
5. Licence verification for every leveraged technology; commercial
   options excluded by rule, not scored.
6. Record results here; only then Venus decides OI-002 and OI-015.

### 4.8 What is explicitly not proposed

1. No new schema language (Prisma/GraphQL SDL lesson: parser/tooling
   burden, agent authoring cost) unless spike evidence overturns.
2. No decorator-scattered definition (NestJS lesson: implicit,
   scattered, reflection-heavy).
3. No interactive-only scaffolding (agent-hostile).
4. No builder semantics beyond the plain canonical object (hybrid
   discipline, §4.5).


### OI-026 Interface count / family taxonomy

Question: five families, three families + cross-cutting conformance, four
with Extend, or six-plus? Options and analysis solution §12. Provisional:
three families Author/Operate/Consume + cross-cutting conformance, seven-plus
contracts, promotion trigger to Extend. Evidence: contract census, journey/
privilege/validator tests, audience count. Owner Venus/CTO. Blocks package
entry-point design. **Status:** open.

### OI-027 Multi-language external SDK generation

Question: Kiota + OpenAPI Generator + hey-api hybrid, OpenAPI Generator
all non-TS, or defer external SDK? Analysis solution §13. Provisional hybrid.
Evidence: spike criteria solution §13.4 per language, named external
consumer per language, licence/dependency audit, publish dry-run. Owner
Venus/CTO. Blocks external SDK promise. **Status:** open. Supersedes/extends
OI-020.

### OI-028 ADD runtime placement as binding norms

Question: D1/Worker/DO/Queue/Workflow placement, SoR policy, 19-dimension
declarations — binding-layer norms vs core? Provisional binding only,
technology-independent core preserved. Evidence: binding slices + TCK.
Owner Venus/CTO/CISO. **Status:** open.

### OI-029 Config cascade and tenant override

Question: 7-level config cascade from ADD-guidelines changelog normative?
Tenant override rule? Provisional adopt cascade in standard §4.1, tenant
override explicit decision. Evidence: operator journey, security review.
Owner Venus/CTO/CISO. **Status:** open.

### OI-030 ADD owner decisions, pending homes, guidelines duplicate

Question: ADD §13 ten owner decisions, pending homes #7250/#1449/#1450/
#1451/#1454, guidelines duplicate copy point/archive, guideline-vs-standard
classification. Provisional: foundations copy survives, duplicate points/
archives with proof; owners named by Venus, never guessed. Evidence: census
standard §9.6. Owner Venus. **Status:** open.

### OI-031 SupraGate name, owner, and home

Question: is "SupraGate" a named capability somebody is building
(in-flight/local/branch — census per suprakit.md §9.8), a new name Venus
rules into existence, or not needed because the two verified mechanisms
on main cover it — Policy Gate (merge enforcement: linked issue, lane,
hashtag, changelog, doc-sync, manual-surface checks, owner reviews;
blocks every capability PR incl. SupraTik/SupraFlo) and the one gateway
(runtime ingress: generated REST/MCP operations, verified context,
permissions, validation, audit; agents via built-in MCP client)?
Verified 2026-12-29: "supragate" 0 hits on main. Options: (a) no third
name — Policy Gate + gateway are the mechanisms; (b) SupraGate as the
one name for gateway capability, owner/home named, existing gateway
work joins it, no duplicate; (c) SupraGate as new capability, owning
programme + real sub-issue + definition first. Provisional: (a) until
in-flight work or Venus ruling names otherwise; nothing built under the
name before ruling. Evidence: fleet in-flight census answer, Venus
ruling. Owner Venus. Blocks naming only; Policy Gate/gateway work
continues. **Status:** open.


### OI-032 Agentic SDLC — automatic verification, manual approval only sensitive

Question: adopt solution §15 as the agentic SDLC architecture —
risk tier in definition, generated evidence bundle, Policy Gate
check (ab) reworked to automatic verification for low/standard tier,
manual different-approver roster approval only for the §15.6
sensitive list, autonomy levels A0–A4 earned by verification,
adaptive feedback loops §15.5? Venus direction 2026-12-29 already
given: automatic verification process adds value, manual only where
needed, no wasting cycles. CISO proposal incorporated (CISO
introduced check (ab) in #9007; CTO owns mechanism, CISO security
invariants; click gate = cost without proof). Options: (a) adopt §15,
CTO builds one slice inside existing Policy Gate, planted proof
§15.8; (b) keep owner-review clicks and add roster timeout only —
rejected provisional: retains cycle waste Venus named; (c) remove
approval entirely incl. sensitive — rejected provisional: violates
different-approver sensitive rule and OWASP excessive-agency control.
Provisional: (a). Evidence: planted cases §15.8 in CI, approval-wait
metric before/after, document PRs auto-verify. Owner Venus decision,
CTO builds, CISO invariants. Blocks check (ab) rework. **Status:** open
(decision recording pending; direction given 2026-12-29).

### OI-033 FOSS policy/attestation tooling inside the one Policy Gate

Question: implement evidence-bundle evaluation with existing in-repo
gate code only, or adopt FOSS Open Policy Agent (Rego policy-as-code)
and/or Sigstore + in-toto/Witness signed attestations inside Policy
Gate — never a second gate? Options: (a) in-repo TypeScript policy
evaluation + generated bundle, no new dependency; (b) OPA for policy,
in-repo attestation; (c) OPA + Sigstore/in-toto full provenance
(SLSA-aligned). Provisional: (a) first slice, (c) when external
consumers must verify provenance; licence-verify every candidate,
commercial policy platforms rejected on cost (§9.5). Evidence: spike
on §15.8 planted cases, determinism local=CI, performance. Owner
CTO-mbshr. Blocks OI-032 implementation detail only. **Status:** open.

### OI-034 Paid standards disposition — map only, SAFe/commercial rejected

Question: confirm standards disposition solution §15.2 — NIST AI RMF/
GenAI Profile, OWASP LLM/Agentic, SLSA/OpenSSF, SSDF, DORA adopted
(free); ISO/IEC 42001/23894/5338/12207/15288 and IEEE 7000 mapped/
cited only, texts not bought, no certification, until a customer or
regulatory requirement names one; SAFe and commercial AI-governance
platforms listed and rejected on cost? Options: (a) confirm map-only;
(b) buy ISO texts for clause-level mapping; (c) pursue ISO/IEC 42001
certification. Provisional: (a) — FOSS-only rule, no conformance claim
beyond mechanism proof. Evidence: any named external requirement.
Owner Venus. Blocks conformance claims only. **Status:** open.


## 5. Adding new open items

Any question arising in discussion or documentation is added here with
next ID, question, options, provisional recommendation, evidence
needed, owner, status `open` — in the same change. The completeness
checklist gains a mapping row in the same change. Closing an item
records decision, rationale, evidence, date, and sections updated;
the item row remains for traceability, status `decided`.

### OI-035 Product, feature, and capability ownership metadata

- **Question:** Venus correction 2026-12-29: live definition has
  domain/owner/paths only — no product, feature, capability ownership
  metadata. Confirm required `ownership` section (standard §2.6) and
  vehicle: definitions generate catalogue/CODEOWNERS/owner-reviews/
  Policy Gate routing, retiring `reviewOwners.ts` as hand registry?
- **Census (origin/main `0783090e`):** `ReviewOwnerEntry` domain/lane/
  account/sharedAccount/capabilities/extraPaths, 11 domains, 33
  capability slugs, 0 product/feature fields; `defineOperation`
  capability/slug/operation only, 23 callsites/10 files; EquityHub
  identity hub/capability/ownerLane/generationOwnerLane, no
  product/feature.
- **Options:** (a) ownership in each capability definition, registry
  generated/retired (provisional); (b) extend `reviewOwners.ts` with
  product/feature fields, definitions point to it; (c) separate
  product/feature registry joined by capability slug.
- **Provisional recommendation:** (a) — one definition, no duplicate
  registry; (b)/(c) keep a second hand home that drifts.
- **Evidence needed:** Venus decision; migration census generated
  (complete/total per product/feature/capability, baseline 33 slugs
  without metadata); planted-invalid validator proof; CODEOWNERS/
  owner-reviews regeneration drift proof.
- **Owner:** Venus. **Status:** decided — ownership metadata required, standard §2.6 (Venus 2026-12-30); reviewOwners consistency and the named SupraPub conflict reconcile in the generated census (solution §16.13.3). Blocks OI-032 routing precision until generated.
  code after pr-closure correction (OI-006).

### OI-036 All-generated completeness — generator sequence and proof

- **Direction (Venus 2026-12-30, recorded standard §2.7):** API/OpenAPI,
  MCP tools, A2A agent cards; services/ports/adapters/dependencies;
  data schemas/tables/Zod/Drizzle/lineage/retention; identity
  users/tenants/roles/permissions/auth flows; events/jobs/schedules/
  workflows/queues/SLAs; config/deployment env/Docker/health/links;
  UI routes/components/journeys; governance owners/hubs/conformance/
  deprecations — all generated from one definition. Hand-written only
  purpose/guides/explanation; reference always generated.
- **Question:** sequence and proof per row — which generators first,
  reference capability, planted-drift proof, residue census format?
- **Options:** (a) row-by-row in §2.7 order on reference capability
  (provisional); (b) identity/data first (foundations); (c) surfaces
  first (visible value).
- **Evidence needed:** per-row declared/generated/residue census;
  planted-drift CI failure per generator; A2A card generator spike
  (no A2A generation claimed today).
- **Owner:** Venus. **Status:** decided — sequence definition→validator→generator→reference (Venus 2026-12-30); proof per row in slices. Code after pr-closure (OI-006).

### OI-037 Classification defaults and migration targets

- **Direction (Venus 2026-12-30, recorded standard §2.8):** definition
  classifies each and every aspect generated / manual-custom / hybrid
  (generated base + manual enhancement), with delineation per §2.7
  sub-aspect, so nothing is claimed fully custom or fully generated
  at capability level.
- **Question:** confirm §2.8.4 default classifications; which manual
  aspects are terminal vs migration targets custom→hybrid→generated,
  in what sequence, and what generated-coverage threshold (if any)
  gates a capability claiming conformance?
- **Options:** (a) defaults as tabled, migration rides each
  capability slice, census delta proof (provisional); (b) stricter
  defaults (more generated, fewer terminal manual); (c) coverage
  threshold gate per capability before adoption claim.
- **Evidence needed:** classification census on reference capability
  (unclassified zero, proven vs residue, hybrid split); validator
  planted-invalid proof per §2.8.6 code; one custom→hybrid and one
  hybrid→generated migration proven end to end.
- **Owner:** Venus. **Status:** decided — classification standard §2.8 (Venus 2026-12-30). Code after pr-closure (OI-006);
  joins OI-036 generator sequence.

### OI-038 Exact extraction boundary — what moves to SupraKit, what stays

- **Correction (Venus 2026-12-30):** capabilities do not generate their
  own catalogue/projections/forms. Generation is one engine in
  `scripts/generate/` + `src/supra/supraops/generation/`, leveraged by
  capabilities. Earlier wording implying SupraReg/SupraVia/SupraExp/
  SupraFlo generate their own surfaces was wrong and is withdrawn.
- **Census (origin/main 331601a6f, 2026-12-30):** SupraKit code 0 files.
  Engine: `scripts/generate/` 18 files (operations generator 6 files
  emits operations manifest, typed client, OpenAPI ts/json, legacy
  census; rest-catalog, deep-links, seed-index, ctrlk, document-index,
  design-tokens, survey, strategy-pages, supraone-proof, codeowners,
  operation-contract-tests) + `scripts/ci/validate-definitions.mjs`
  validator + SupraOps generation contract/registry/runner, 3 registered
  generators. `gen`/`gen:all`/`gen:check` in package.json run scripts,
  not capabilities. defineOperation 1 file, defineCapability/
  defineSurface 0 code. 35 capability dirs.
- **Extracted into SupraKit (mechanism, not capabilities):** all
  `scripts/generate/**`, `scripts/ci/validate-definitions.mjs`, SupraOps
  generation files and SupraVia defineOperation below. Generated outputs
  stay where consumed, regenerated by kit, drift-checked.
- **Per capability (35/35):**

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

- **Question:** extract mechanism only (provisional, above), extract
  nothing (kit generates nothing — label without artifact), or merge
  SupraReg/SupraVia/SupraOps into kit (destroys capabilities)?
- **Evidence needed:** Venus confirm table; equivalence + planted-drift
  proof per extracted generator; zero-caller census before old paths
  archive.
- **Owner:** Venus. **Status:** decided 2026-12-30 22:51 EST — extract mechanism only (solution §16.3); equivalence + planted-drift proof per extracted generator; zero-caller census before old paths archive.

### OI-039 Fleet feedback incorporation

- **Question:** what does each fleet lane require changed in the
  capability, solution, and plan before adoption?
- **Disposition:** CAIO, CLO, COO, CDO, CPO, CFO, and CISO items are
  incorporated in solution §16.13.1–§16.13.7 with slice acceptance in
  plan §2.9; CIO is deferred as OI-040; CEO successor-fix code residue
  is OI-041. Shared-UI duplicate inventory and extraction conditions
  are solution §16.13.1.
- **Owner:** CTO-mbshr. **Status:** decided — incorporated 2026-12-31;
  evidence per slice remains owed in plan §2.9 and is not claimed by
  this docs change.

### OI-040 CIO feedback deferred

- **Question:** CIO (SupraRes/seeding) requirements on the SupraKit
  definition, catalogue, and seeding contract.
- **Disposition:** deferred by registration 2026-12-31. No CIO surface
  is claimed conforming, and no seeding behaviour is decided here,
  until CIO feedback lands and is incorporated in solution §16.13 with
  a version/changelog update in the same change.
- **Evidence owed:** CIO feedback record mapped to exact sections;
  seeding acceptance (seedable, idempotent, explicit tenant) per
  solution §16.13.4.
- **Owner:** CIO / CTO-mbshr. **Status:** open.

### OI-041 Doors alias removal and handDoor census (code slice)

- **Question:** removal of `@supra/*/doors` tsconfig aliases and
  hand-door imports, movement of the handDoor census from its
  generated baseline of 134 (`config/archive-census-baseline.json`),
  extraction of the 11 remaining `scripts/generate/` entrypoints, and
  the one generated capability denominator artifact.
- **Disposition:** residue code work after merged #9172/#9170 (which
  landed 14/25 kit generator files and the catalogue projection, but
  none of the items above), successor slice under #8116, not this
  docs-only change. Exact slice: migrate imports such as
  `@supra/exp/doors` to generated/definition doors, delete the aliases,
  extract the 11 entrypoints, regenerate the census/denominator
  artifact, and report the census delta with exact-head evidence.
  Fake generation is named residue until CI drift proof exists for
  each remaining surface (solution §16.13.9).
- **Owner:** CTO-mbshr. **Status:** open.


## Decisions owed by Venus

Decided: OI-006 (2026-12-29, Venus) documents now, code after pr-closure correction; and 2026-12-30 22:51 EST (Venus) OI-001 foundation, OI-002 hybrid creator, OI-003 hey-api spike, OI-004 CopilotKit spike, OI-024 Stock Screener v2 reference, OI-035 ownership §2.6, OI-036 sequence, OI-037 classification §2.8, OI-038 extraction mechanism only — recorded in solution §16. Remaining items stay open, discussed one by one. This register is the list.

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.13.0 | 2026-12-31 | OI-039 fleet feedback incorporated, OI-040 CIO deferred, OI-041 doors-alias/handDoor/11-entrypoint residue after consumed #9172/#9170; detail statuses OI-001–004/024/035–037 reconciled to summary (decided/spike-approved 2026-12-30); summary = detail. |
| 1.12.0 | 2026-12-30 | Venus decisions 2026-12-30 22:51 EST recorded: OI-001/002/024/035/036/037/038 decided, OI-003 hey-api spike and OI-004 CopilotKit spike approved; solution §16 is the decision home. |
| 1.11.0 | 2026-12-30 | OI-038 added and corrected: generation engine is scripts/SupraOps, capabilities generate nothing of their own; exact extract-vs-none table all 35 capabilities, origin/main 331601a6f (Venus 2026-12-30). |
| 1.10.0 | 2026-12-30 | OI-037 added: classification §2.8 defaults/terminal-manual/migration targets (Venus 2026-12-30). |
| 1.9.0 | 2026-12-30 | OI-036 added: all-generated completeness §2.7 generator sequence/proof (Venus 2026-12-30). |
| 1.8.0 | 2026-12-29 | OI-035 added: product/feature/capability ownership metadata missing in live definition (Venus correction 2026-12-29); standard §2.6. |
| 1.7.1 | 2026-12-29 | Duplicate-stamp correction (PR #9088, Policy Gate check (o)): open-items register version bumped; shared evolution/open-items/changelog text kept in at most two homes, pointers elsewhere. |

Full package changelog history: see `docs/plans/suprakit/README.md` (open-items register pointer).

Evolution rule: every future change increments SemVer, adds a changelog
row in the same change, and updates the completeness checklist mapping.
Chat discussion is not documentation — agreed content lands here first.
