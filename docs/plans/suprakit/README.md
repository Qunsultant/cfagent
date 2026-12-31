# SupraKit v1.7.1 — Shipped Documents

## Document control

| Field | Value |
|---|---|
| Version | 1.8.0 |
| Date | 2026-12-29 |
| Status | v1.7.1 — duplicate-stamp correction, one home + pointers (PR #9088); v1.7.0 — agentic SDLC automatic verification (solution §15); v1.6.0 shipped — documents shipped to GitHub now (OI-006 decided 2026-12-29, Venus); code after pr-closure correction |
| Owner | CTO-mbshr |
| Home | `docs/plans/suprakit/README.md` |
| Versioning | Semantic Versioning (SemVer): MAJOR breaking, MINOR additive, PATCH correction |
| Documentation standard | SupraRef landing in progress — CLO-arsi lands `docs/supra/supraref.md` after #9053 merges, OrgHub/CEO owns, CLO integrates CTO documentation rules (OI-007); until landed this package follows the directed rules and does not cite SupraRef as existing on main |


**Status:** Version 1.6.0 shipped — documents shipped to GitHub now per
OI-006 decided 2026-12-29 (Venus); code slices after pr-closure correction.
**Date:** 2026-12-29
**Supersedes for review:** `~/workspace/your_files/suprakit-drafts/` (v1)
**Revision:** v2.1, 2026-12-29 — Venus direction incorporated: SupraKit is
its own foundation; the entire platform, its sub-platforms/hubs,
capabilities, and products are built leveraging SupraKit; SupraKit is
hub/capability-agnostic and its core is technology-independent, with
technologies as replaceable adapter/provider plug-in bindings.

## 1. Why v2 exists

Venus reviewed v1 on 2026-12-29 and found it undefined: no value case, no
artifact, no author journey, generator/validator interfaces only, no
creator/operator interfaces, no world-class SDK criteria, no OpenAPI
generator evaluation, no CopilotKit disposition, hexagonal ports-and-adapters
named as if it were the whole pattern basis, and no guarantee that the
capability-definition standard is complete rather than partially combined.
Her questions were gap indicators; the answers belong in the documents, not
in chat. This package puts them in the documents.

## 2. Documents in this package

| # | Document | Home on GitHub | Purpose |
|---|---|---|---|
| 1 | `suprakit.md` | `docs/supra/suprakit.md` | Capability definition: value, artifact, scope, boundaries, acceptance |
| 2 | `suprakit-solution.md` | `docs/architecture/solution/suprakit-solution.md` | Architecture: five interface families, patterns, technology disposition, generation surfaces, CopilotKit |
| 3 | `suprakit-plan.md` | `docs/plans/suprakit/suprakit-plan.md` | Sequence, slices, owners, proof gates |
| 4 | `suprakit-supraway.md` | `docs/supra/supraways/suprakit-supraway.md` | Governing ways |
| 5 | `capability-definition-standard.md` | `docs/architecture/standards/capability-definition-standard.md` | The one normative definition standard; singularity method; census of documents to update |
| 6 | `open-items.md` | `docs/plans/suprakit/open-items.md` | Consolidated Open Items register OI-001–OI-034; creator-interface options analysis §4 |
| 7 | `completeness-checklist.md` | `docs/plans/suprakit/completeness-checklist.md` | Chat-to-document mapping, 0 unmapped |
| 8 | `README.md` | `docs/plans/suprakit/README.md` | Package index (this document) |

## 3. What changed from v1

1. Professional numbered heading structure throughout (1, 1.1, 1.1.1).
2. Value case, produced artifact, consumption model, and the existence
   test as quality gate (v2.1: keep-as-foundation provisional recommendation, open item OI-001).
3. Author journey step by step, from scaffold to conformance proof.
4. Five interface families: creator, generator, validator, operator,
   consumer — each with purpose, contract, patterns, proof.
5. World-class SDK criteria derived from Stripe/AWS/Azure/Google/Twilio/
   OpenAI practice, as conformance criteria, not aspiration.
6. OpenAPI generator evaluation: openapi-typescript+openapi-fetch,
   @hey-api/openapi-ts, Orval, Kubb, OpenAPI Generator, Fern/Speakeasy/
   Stainless — with adopt/evaluate/reject disposition and criteria.
7. Generated surfaces matrix, with the UX exception stated explicitly.
8. CopilotKit and alternatives (Vercel AI SDK UI, assistant-ui, AG-UI,
   Mastra/LangGraph frontends) with disposition and spike criteria.
9. Full pattern basis: architectural patterns, SOLID, GRASP, Gang of Four
   subset, Enterprise Integration Patterns — each with where it applies,
   where it is forbidden, and how conformance is proven.
10. Open-source technology disposition table: adopt / evaluate / reject,
    with reason. No custom building of machinery.
11. Capability-definition singularity: census + traceability method,
    additive-only consolidation, pointer rule, CI pin; census of repo
    documents carrying definition fragments (origin/main, 2026-12-29).
12. **Foundation position (v2.1):** SupraKit is its own thing — the
    foundation layer everything else is built leveraging: the entire
    platform, all sub-platforms/hubs (SecHub, InvestHub, ExperienceHub,
    TechHub, and any future hub), all capabilities, and all products.
    It is specific to no hub, capability, or product (doc 1 §1.3, §3.4).
13. **Technology independence (v2.1):** the SupraKit core depends on no
    framework, ORM, runtime, or vendor technology (no Hono, no Drizzle,
    no framework types in core contracts). Technologies enter only as
    replaceable adapter/provider plug-in bindings behind core contracts,
    proven by a Technology Compatibility Kit (TCK) and recorded in a
    compatibility matrix (doc 2 §1.3, §9.1–§9.3).
14. **Free/open-source only (v1.2.0):** every technology leveraged is free
    and open source. Commercial options are listed explicitly and
    **rejected on cost** — Fern, Speakeasy, Stainless, commercial cloud
    tiers — with no commercial dependency anywhere in core, bindings,
    generation, or operation (solution §7, §9.4–§9.5).
15. **Best-in-class selection (v1.1.0):** selection goal is best in class —
    latest/greatest, fastest performance, secure, easy to use — proven by
    evaluated-alternatives tables with criteria scoring; where a spike has
    not run, evidence is named owed, never asserted (solution §9.4).
16. **Agentic-first (v1.1.0):** SupraKit and every capability built with it
    are agentic-first. The kit builds both agentic and deterministic
    capabilities; agents consume MCPs through the built-in MCP client;
    the deterministic core is built now, the goal remains agentic-first
    always (suprakit.md §1.4; solution §1.4; standard §2.5).
17. **Open items register (v1.2.0):** every decision asked in chat is an
    open item in `docs/plans/suprakit/open-items.md` (OI-001–OI-034), not decided in chat;
    discussed one by one; creator-interface deep options analysis
    open-items §4 with no decision recorded.
18. **Canonical definition (v2.1):** the capability definition is a
    technology-neutral canonical model; generators emit technology
    bindings from it — bindings never leak back into the definition
    (doc 5 §2.3).

## 4. Gaps that remain (named, not hidden)

1. Census in document 5 §9 is file-level, from `git grep` on origin/main
   `982cc805`. Statement-level census with traceability matrix is the
   precondition work before any consolidation edit.
2. No technology marked "evaluate" has been spiked; dispositions and
   §9.4 scores are criteria/provisional, not results. Performance/security
   evidence is owed per selection before adoption is claimed best-in-class.
3. Package name, entry points, and versioning start point are proposed,
   not decided.
4. Current-state counts (definitions, generated surfaces) are not restated
   here; they must be generated at ship time, never copied from memory.

## 5. Decisions owed by Venus — open items register

All decisions are open items OI-001–OI-034 in `docs/plans/suprakit/open-items.md`:
question, options, provisional recommendation, evidence needed,
owner, status. OI-006 decided 2026-12-29 (Venus): ship documents now,
code after pr-closure correction; remaining items discussed one by one;
closed only in the register plus owning document.

## 6. SupraRef documentation standard — landing in progress (OI-007)

Venus directed SupraRef as the one documentation standard, improved with
the agentic fleet. Census 2026-12-29, origin/main `982cc805`: SupraRef
was not on main (0 hits) — and the census was incomplete: **CLO-arsi was
already working on it**, draft local, which a main-only census cannot
see (lesson recorded suprakit.md §9.8: census includes in-flight/local
work and named integrator before any creation proposal). Corrected
record: CLO-arsi lands `docs/supra/supraref.md` after #9053 merges;
OrgHub/CEO owns the capability; CLO is landing/integration; existing
CISO-owned documentation standard reconciles into SupraRef, not parallel;
CTO contributes tonight's documentation rules (professional numbered
headings, version/changelog, open-items register, completeness mapping)
as attributed input — CLO confirmed integration, no separate CTO file.
Integrated is not landed: link back when the landing PR exists. Until
landed, this package follows the directed rules and does not cite
SupraRef as existing on main. SupraDoc is report generation, a different
capability. Status: OI-007 open awaiting landing.

## 7. Completeness checklist

`docs/plans/suprakit/completeness-checklist.md` maps every 2026-12-29 evening discussion item to its
exact document section (97 items at v1.6.0). Unmapped items: 0. Any future
question must add an open item (open-items §5), a checklist row, and a
document section in the same change.

## 8. Technology listing reference

Venus direction 2026-12-29: `technology-listing.pdf` is kept on GitHub at
`docs/architecture/foundations/technology/technology-listing.pdf`, merged
into the one listing home `docs/architecture/foundations/technology/tech-stack.md`
(Technology listing version 1.0.0, issue #9083). SupraKit leverages and
refers to that listing for relevant technologies for building, consuming,
maintaining, and commercializing SupraKit. Pointer only — SupraKit carries
no second technology list; commercial options there are rejected on cost.

## 9. Success criteria

Defined once in suprakit.md §9: dependency on existing development work
(no waiting — work continues, conform on touch, incremental adoption,
PR-zero priority), what SupraKit brings to the table (value measures
V1–V10), co-evolution of SupraKit and platform by stages 0–7, census
metrics (definitions/generated/manual counts), adoption gates and
retirement, measurable success criteria SC-1–SC-9 and failure criteria.
Plan §7 adds sequence measurement; solution §14 adds architecture proof
obligations; supraway SW-8 governs. SupraGate name/owner/home: OI-031.


Decided 2026-12-30 22:51 EST (Venus), solution §16: extraction mechanism only, hybrid creator, Stock Screener v2 reference, hey-api spike, CopilotKit spike, classification §2.8, ownership §2.6, internal versioned SDK, fail-closed security, sequence definition → validator → generator → reference; A2A agent cards generated projection. Completeness rows 122–132, unmapped 0.

## Decisions owed by Venus

Open items OI-001–OI-034 in `docs/plans/suprakit/open-items.md` — the consolidated register
(question, options, provisional recommendation, evidence needed, owner,
status). OI-006 decided 2026-12-29 (Venus): ship documents now, code
after pr-closure correction; remaining items are discussed one by one
and closed only in the register plus owning document.

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.8.0 | 2026-12-30 | Decided direction pointer (Venus 2026-12-30 22:51 EST, solution §16): extraction mechanism only, A2A projection, hybrid creator, Stock Screener v2 reference, spikes, fail-closed, sequence; completeness 132 mapped unmapped 0. |
| 1.7.1 | 2026-12-29 | Duplicate-stamp correction (PR #9088, Policy Gate check (o)): package README version bumped; shared evolution/open-items/changelog text kept in at most two homes, pointers elsewhere. |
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

Evolution rule: every future change increments SemVer, adds a changelog row in the same change, and updates the completeness checklist mapping. Chat discussion is not documentation — agreed content lands here first.
