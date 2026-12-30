# SupraKit — SupraWays

## Document control

| Field | Value |
|---|---|
| Version | 1.6.0 |
| Date | 2026-12-29 |
| Status | v1.6.0 shipped — documents shipped to GitHub now (OI-006 decided 2026-12-29, Venus); code after pr-closure correction |
| Owner | CTO-mbshr |
| Home | `docs/supra/supraways/suprakit-supraway.md` |
| Versioning | Semantic Versioning (SemVer): MAJOR breaking, MINOR additive, PATCH correction |
| Documentation standard | SupraRef landing in progress — CLO-arsi lands `docs/supra/supraref.md` after #9053 merges, OrgHub/CEO owns, CLO integrates CTO documentation rules (OI-007); until landed this package follows the directed rules and does not cite SupraRef as existing on main |


| Field | Value |
|---|---|
| Status | Shipped v1.6.0 document (OI-006 decided 2026-12-29, Venus); code after pr-closure correction |
| Numbering | Capability-scoped `suprakit-SW-<n>` |
| Capability | `docs/supra/suprakit.md` |
| Catalogue index | `docs/supra/supraway.md` |

## 1. Governing ways

Cross-cutting ways in the catalogue index, plus SupraHub solution §2.1
pluggable tenets: one definition, generated surfaces, registry discovery,
versioned contracts, capability isolation, externalized configuration,
deterministic core, security/audit by construction, deprecation/archive,
conformance proof. Definition rules are owned once by the
capability-definition standard; this document points, never restates.

## 2. Capability ways

### 2.1 Plug in through contracts only (suprakit-SW-1)

A capability/plug-in plugs in by authoring one definition through the
creator interface plus custom logic behind declared ports, consuming
SupraKit SDK contracts. No deep imports, hand registries, intermediaries,
command systems, or back doors.

**Intent:** everything plugs in the same way; conformance is mechanical.
**Determinism:** definition validator + generation drift + census.
**Evidence:** reference capability + one plug-in built only via SDK
contracts, deep-import/hand-contract census zero for the slice. Proof owed
until P1/P2 slices land; merged is not live.

### 2.2 No custom machinery (suprakit-SW-2)

Generation, validation, serving, client, forms, mocks, and tests use
adopted open-source technology with recorded disposition
(adopt/evaluate/reject). Ours is the definition, business logic, and
composition.

**Intent:** world-class SDK on proven technology, not hand-built plumbing.
**Determinism:** technology disposition table in the solution; spike
results recorded before adoption.
**Evidence:** disposition census — every machinery concern has a named
technology or a named evaluation; custom machinery count zero.

### 2.3 Patterns with proof, not pattern soup (suprakit-SW-3)

Architectural patterns, SOLID, GRASP, Gang of Four subset, and Enterprise
Integration Patterns apply per solution §4, each with apply/forbid/proof.
A pattern without a named need and proof is not used.

**Intent:** pluggable, maintainable, robust architecture — demonstrably.
**Determinism:** dependency rules, censuses, and contract tests in CI.
**Evidence:** pattern conformance census per slice.

### 2.4 Foundation for everything, specific to nothing (suprakit-SW-4)

SupraKit is its own foundation thing: the entire platform, all
sub-platforms/hubs (SecHub, InvestHub, ExperienceHub, TechHub, future
hubs), all capabilities, and all products are built leveraging
SupraKit. The core contains no hub, capability, product, or domain
concept; hubs are composition and configuration over the kit, never
forks of it.

**Intent:** one foundation, every hub/capability/product built the same
way; no per-hub platform drift.
**Determinism:** agnosticism census — core names/types contain no hub,
capability, or product concepts.
**Evidence:** platform capabilities and first hub composition built only
via kit contracts, census zero. Proof owed until slices land.

### 2.5 Technology-independent core, replaceable bindings (suprakit-SW-5)

The core depends on no framework, ORM, runtime, or vendor technology.
Technologies are adapter/provider plug-in bindings behind core
contracts (dependency inversion, anti-corruption layer, protected
variations), brought in by implementing the contract, passing the TCK,
registering in the compatibility matrix, and selecting by configuration
(solution §1.3, §9.1). Replacing Hono, Drizzle, or any technology must
require zero definition/capability/core change.

**Intent:** the kit outlives every technology it binds to.
**Determinism:** core-dependency census; TCK per binding; compatibility
matrix generated, never hand-maintained.
**Evidence:** independence proof — one concern re-bound to a second
technology, TCK-green, zero definition/capability change. Proof owed
until demonstrated; independence is not claimed before then.

### 2.6 Free/open-source only, best in class (suprakit-SW-6)

Only free/open-source technologies are leveraged, in core, bindings,
generation, and operation. Commercial options are listed and rejected on
cost (solution §9.5); paid tiers of adopted projects are rejected, OSS
form self-hosted or replace. Selection goal is best in class —
latest/greatest, fastest performance, secure, easy to use — shown by
evaluated alternatives with criteria scoring and evidence or evidence
owed (solution §9.4).

**Intent:** no licence cost or vendor lock-in; quality chosen by evidence.
**Determinism:** licence census in CI, commercial count zero; evaluation
table per concern.
**Evidence:** disposition/scoring tables with spike results; proof owed
where marked evaluate.

### 2.7 Agentic-first, deterministic core (suprakit-SW-7)

SupraKit and every capability built leveraging it are agentic-first: the
kit builds both agentic and deterministic capabilities from one
definition; agents consume MCPs through the built-in MCP client through
the one gateway; deterministic core is built now, goal remains
agentic-first always (solution §1.4, standard §2.5).

**Intent:** agents are first-class consumers/authors, never a bolt-on;
deterministic operations are agent-consumable by construction.
**Determinism:** execution kind declared and validated; MCP annotations,
approval, limits generated; agent journey proof in CI.
**Evidence:** built-in MCP client journey test; proof owed until landed.

### 2.8 No waiting — conform on touch, co-evolve (suprakit-SW-8)

Existing development work never waits for SupraKit. New work is
definition-first today; existing code conforms on touch, slice by slice;
PR-zero priority stands; SupraKit and the platform co-evolve by stages
with census-measured adoption (suprakit.md §9). A freeze, a big-bang
rewrite, or a parallel track violates this way. Census before creation
includes in-flight/local work and the named integrator — join existing
work, never duplicate it (suprakit.md §9.8).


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
