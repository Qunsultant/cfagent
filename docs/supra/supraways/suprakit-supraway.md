# SupraKit — SupraWays

## Document control

| Field | Value |
|---|---|
| Version | 1.10.0 |
| Date | 2026-12-29 |
| Status | v1.7.1 — duplicate-stamp correction, one home + pointers (PR #9088); v1.7.0 — agentic SDLC automatic verification (solution §15); v1.6.0 shipped — documents shipped to GitHub now (OI-006 decided 2026-12-29, Venus); code after pr-closure correction |
| Owner | CTO-mbshr |
| Home | `docs/supra/supraways/suprakit-supraway.md` |
| Versioning | Semantic Versioning (SemVer): MAJOR breaking, MINOR additive, PATCH correction |
| Documentation standard | SupraRef landing in progress — CLO-arsi lands `docs/supra/supraref.md` after #9053 merges, OrgHub/CEO owns, CLO integrates CTO documentation rules (OI-007); until landed this package follows the directed rules and does not cite SupraRef as existing on main |


| Field | Value |
|---|---|
| Status | v1.7.1 document (v1.6.0 shipped) (OI-006 decided 2026-12-29, Venus); code after pr-closure correction |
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


### 2.9 Spec-first, fail-closed, mechanism extraction (suprakit-SW-9)

Author one definition through `defineCapability` (hybrid creator);
validator verdicts fail-closed; generators project API/MCP/A2A/
catalogue/client; bindings serve projections; SupraOps/Policy Gate
verify and generate nothing. Extraction is mechanism only — no
capability moves (solution §16).

**Intent:** how capabilities are developed going forward, one way.
**Determinism:** equivalence + planted-drift/invalid proof in CI.
**Evidence:** Stock Screener v2 reference definition validates
in CI (#9162); generator registry/contract/runner and operations
generator now live in SupraKit `generators/` with equivalence and
planted-drift proof, and its catalogue entry generates from the
definition (#9170). Entrypoint residue (11 files) and end-to-end
reference proof remain owed in sequence.

## Decisions owed by Venus

Open items: see register `docs/plans/suprakit/open-items.md` (SupraWay document).

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.10.0 | 2026-12-31 | Evidence updated (#9170): generators extracted subset, catalogue projection drift-checked, residue named. |
| 1.9.0 | 2026-12-30 | Evidence updated (#9162): reference definition + validator landed, CI planted-invalid proof; generator/reference residue named. |
| 1.8.0 | 2026-12-30 | SW-9 spec-first fail-closed mechanism extraction (Venus 2026-12-30 22:51 EST, solution §16). |
| 1.7.1 | 2026-12-29 | Duplicate-stamp correction (PR #9088, Policy Gate check (o)): SupraWay document version bumped; shared evolution/open-items/changelog text kept in at most two homes, pointers elsewhere. |

Full package changelog history: see `docs/plans/suprakit/README.md` (SupraWay document pointer).

Evolution rule: see `docs/plans/suprakit/README.md` (SupraWay document).
