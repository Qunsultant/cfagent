---
type: plan
owner: CTO-mbshr
status: shipped
issue: "#8883"
---

# SupraKit Plan — Foundation Core First, Bindings as Plug-Ins, Minimal CLI/Admin/External Later

## Document control

| Field | Value |
|---|---|
| Version | 1.6.0 |
| Date | 2026-12-29 |
| Status | v1.6.0 shipped — documents shipped to GitHub now (OI-006 decided 2026-12-29, Venus); code after pr-closure correction |
| Owner | CTO-mbshr |
| Home | `docs/plans/suprakit/suprakit-plan.md` |
| Versioning | Semantic Versioning (SemVer): MAJOR breaking, MINOR additive, PATCH correction |
| Documentation standard | SupraRef landing in progress — CLO-arsi lands `docs/supra/supraref.md` after #9053 merges, OrgHub/CEO owns, CLO integrates CTO documentation rules (OI-007); until landed this package follows the directed rules and does not cite SupraRef as existing on main |


| Field | Value |
|---|---|
| Status | Shipped v1.6.0 document (OI-006 decided 2026-12-29, Venus); code after pr-closure correction |
| Capability | `docs/supra/suprakit.md` |
| Solution | `docs/architecture/solution/suprakit-solution.md` |
| Parent programme | Fully-generative plan pipeline modules P1–P10; issues #8116/#8883 |
| Merge discipline | Serial merge queue; generated output + drift-fail + census delta per slice; merged is not live |

## 1. Sequence principles

1. Documents and mechanisms first, so PRs close smaller and easier:
   definition standard singularity (standard §8 census) precedes code
   slices that depend on it.
2. Foundation core contracts land with the pipeline core, dogfooded by
   every later module and by platform capabilities themselves; the
   entire platform, sub-platforms/hubs, capabilities, and products are
   built leveraging the kit. CLI/admin/external SDK only after core
   proof.
3. Technology independence from the first slice: core contracts carry
   no framework/ORM/runtime/vendor dependency; current technologies
   (Hono, Drizzle, …) enter as the first bindings behind core
   contracts, TCK-proven, registered in the compatibility matrix
   (solution §1.3, §9).
4. No shell/placeholder code: code home `src/supra/suprakit/` is created
   with the first P1 contract slice, behind one barrel.
5. Every slice: file-disjoint, owner named, acceptance with CI proof,
   census delta before/after, §15 PASS/BLOCKED gate.

6. **Free/open-source only, best-in-class selection:** no commercial
   dependency in any slice; commercial options listed/rejected on cost
   (solution §9.5); each technology selection shows evaluated alternatives
   with scoring and evidence or evidence owed (solution §9.4).
7. **Agentic-first:** every slice builds toward both agentic and
   deterministic capabilities; deterministic core first in sequence,
   agentic-first as the standing goal. Built-in MCP client contract lands
   with the consumer interface, not as a later add-on (solution §1.4).
8. **No waiting, co-evolution (success criteria suprakit.md §9):**
   existing platform work continues and conforms on touch; SupraKit
   slices run incrementally in the same serial queue with PR-zero
   priority for existing CTO PRs. SupraKit and platform evolve together
   by stages (suprakit.md §9.3); neither freezes for the other.

## 2. Slice sequence

### 2.1 Slice 0 — Definition singularity census (precondition)

Statement-level census and traceability matrix per definition standard
§8–§9. Output: every definition statement classified
move/point/duplicate/conflict; conflicts to owner. No document edit
before this completes.

### 2.2 Slice 1 — P1: canonical definition model, creator, validator contracts (core)

Canonical technology-neutral definition model (standard §2.3) and its
executable form, typed builder, scaffolding evaluation,
validator contract completion (sections denominator,
generated-versus-custom, Ctrl+K, persona/audience, monetization) with
planted invalid-definition tests. Reference capability validates only
through core contracts. Core package boundary created with minimal
dependencies (solution §9.2); build/API-surface
technology dispositions decided by spike (§9 of solution).

### 2.3 Slice 2 — P2: generator interface and registry contract

Generator interface, one registry consumed by `gen:all`/`gen:check`,
existing generators registered through it, first plug-in proves
consumption with deep-import/hand-contract census zero for the slice.

### 2.4 Binding slices — first technology bindings + TCK

Current technologies are brought in as bindings behind core contracts,
one concern per slice: HTTP serving (Hono), data (Drizzle), MCP serving,
identity, typed client, UI. Each slice: binding package, anti-corruption
translation, TCK suite for the concern, compatibility-matrix
registration, selection-by-configuration proof. **Independence proof
slice:** one concern bound to a second technology (or a second binding
implementation) with zero definition/capability change, TCK-green —
scheduled before the foundation is claimed proven, owner CTO.

### 2.5 Slices 3–10 — P3–P10 dogfooding

Every generator module, capability, and plug-in consumes the same SDK
contracts: generated typed client (generator decision, solution §7),
service/port/adapter contracts, SupraReg consumption, operator contracts,
test/proof harness. UI/API/MCP/Copilot dogfood before CLI/admin/external.
CopilotKit/agentic-UI spike (solution §8, open-source forms only) runs in
this window; adoption only on recorded spike results. Built-in MCP client
binding + agent journey proof (solution §1.4) lands in this window:
discover, call deterministic reference capability, approval pause, coded
error, audit — CI-proven before agentic-first is claimed.

### 2.6 Later — CLI, admin, external SDK

| Surface | Minimal scope | Non-scope | Gate |
|---|---|---|---|
| CLI | Generated validate/generate/census/conformance/proof | Command system, hand registry, second dispatch | Internal SDK + P1–P10 proof |
| Admin | Generated operator sections in existing UI | Separate console, hand panel, back door | Operator contracts + live proof |
| External SDK | Generated package from same contracts | Hand-written second SDK | Proven external consumer; Changesets/publint/arethetypeswrong gates; free/open-source generator only; commercial rejected on cost (solution §9.5) |

## 3. Owners and collaborators

CTO owns SupraKit (core, TCK, compatibility matrix) and the definition
standard; CDO (data binding/contracts), CISO (identity binding/security
sections), CPO (experience consumption, admin build) collaborate as
builders of file-disjoint slices, including binding slices in their
concerns. Ownership does not move
to the builder. Assignments are filed slices with acceptance/proof, never
chat plans; delivery is not acceptance.

## 4. Proof gates per slice

1. Generated output committed with drift-fail proof.
2. Planted-invalid/planted-drift tests fail by name in CI.
3. Census delta: deep imports, hand contracts, manual surfaces —
   before/after counts generated, never restated from memory.
4. Checks green by name; serial queue enrollment verified from queue
   state; merge verified from PR record and main tree.
5. §15 PASS/BLOCKED; live proof named owed until exercised.
6. Licence census: every dependency free/open source; commercial count
   zero. Selection evidence recorded or named owed (§9.4).
7. Agentic proof where slice touches consumption: MCP tool generation,
   annotations, approval/limits, built-in MCP client journey.

## 5. Risks and named gaps

1. Partial consolidation of definition documents — mitigated by slice 0
   census/traceability precondition.
2. Generator/validator required-check status — validator must block
   merge, not advise; named gap until required.
3. Technology evaluations without spikes — dispositions are criteria
   until spike results are recorded.
4. Package naming/versioning undecided — owner decision (README §5).
5. Ship order decided OI-006 (2026-12-29, Venus): documents shipped
   now; code slices after pr-closure correction.
6. Technology coupling creep — mitigated by core-dependency census,
   anti-corruption rule, TCK, and the independence proof slice (§2.3);
   a binding leak into the core is a defect, never a shortcut.
7. Hub/capability concepts leaking into the core — mitigated by
   agnosticism census: core contains no hub/capability/product names or
   domain types.


### 2.7 Implementation slices — document must become implemented

ADD good stuff must come to fruition, not remain document. Slices below are
implementable units with proof gates §4; each slice: issue under owning
programme, TDD/generated red evidence, checks green, serial queue, verify
merge + main tree, §15. No slice claimed done from document alone.

| Slice | Content | Proof gate |
|---|---|---|
| 0 Census | Statement census incl. ADD/guidelines §9.6, traceability, owner confirmation | Counts, unmapped 0, conflicts named |
| 1 Definition core | Canonical definition schema + validator coded errors + residency/deterministic-not-in-DO rules | Planted-invalid fails CI by name |
| 2 Generator registry | Generator plug-in contract, one generator, drift/census | Regeneration deterministic, drift fails |
| 3 Reference capability | One capability + one plug-in via creator/implementer contracts only | Author journey, deep-import census 0 |
| 4 Bindings + TCK | HTTP/data/MCP bindings, compatibility matrix, independence re-bind | TCK green, second binding zero definition change |
| 5 Consumer + MCP client | Typed client, built-in MCP client, agent journey | Agent task test, auth/pagination/error smoke |
| 6 Operator | Registration/lifecycle/config/proof generated admin+CLI minimal | Privilege test operator≠consumer |
| 7 Multi-language SDK spike | Kiota vs OpenAPI Generator, hey-api TS (OI-027 criteria) | §13.4 solution spike pass/fail evidence |
| 8 Enforcement gates | Residency #8117, singularity pin, licence census commercial 0 | Planted violation fails required CI |

### 2.8 First implementable slice definition

Slice 1 is first: canonical definition schema (technology-neutral),
validator with stable coded diagnostics, explicit-none enforcement,
deterministic/agentic/hybrid sections, planted-invalid tests. Acceptance:
reference definition validates, each planted invalid fails by exact code in
CI, no framework type in core (dependency census), definition consumed by
Slice 2 generator without change. Blocked by OI-002 creator form only for
authoring surface; schema/validator contract can proceed as plain typed
object internal form without deciding creator UX.

## 6. ADD implementation traceability

Every ADD/guidelines item in standard §9.6 maps to section, open item
OI-028–OI-030, or slice above. Unmapped 0. Platform migration dispositions
(DO/Workflow classes, ADD §12 phases) are not SupraKit slices; SupraKit
provides validator/generator/binding mechanisms they consume.

## 7. Success measurement and co-evolution gates

Success criteria, value measures V1–V10, co-evolution stages, census
metrics, adoption/retirement gates, and failure criteria are defined once
in suprakit.md §9. This plan adds only sequence measurement:

1. **Baseline census** generated at stage 1 start (definitions, generated
   API/MCP, manual surfaces/tests, hand seams, licence count) — the
   §9.4 table with generated denominators, published in the slice PR.
2. **Per-slice delta:** every slice PR publishes census before/after for
   the metrics it touches; a slice with no metric movement names why.
3. **Per-wave gate:** adoption wave closes only on suprakit.md §9.5
   criteria with §9.6 SC evidence; partial waves named partial.
4. **Failure check:** §9.7 criteria reviewed at every §15 gate; any hit
   halts new kit slices (platform work continues) until mechanism fixed.
5. **Census scope:** every census includes in-flight/local/branch work
   and named integrator (suprakit.md §9.8) before any creation proposal.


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
