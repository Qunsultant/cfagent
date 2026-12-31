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
| Version | 1.11.0 |
| Date | 2026-12-31 |
| Status | v1.11.0 — fleet feedback gate and per-lane slice acceptance (§2.0/§2.9), docs-only, serial after #9168; consumed #9172/#9170 subset named, residue OI-041 |
| Owner | CTO-mbshr |
| Home | `docs/plans/suprakit/suprakit-plan.md` |
| Versioning | Semantic Versioning (SemVer): MAJOR breaking, MINOR additive, PATCH correction |
| Documentation standard | SupraRef landing in progress — CLO-arsi lands `docs/supra/supraref.md` after #9053 merges, OrgHub/CEO owns, CLO integrates CTO documentation rules (OI-007); until landed this package follows the directed rules and does not cite SupraRef as existing on main |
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

### 2.0 Fleet feedback gate — serial after #9168, #9172 consumed

This feedback incorporation is docs-only and ships serially after
pr-closure PR #9168; it is not pushed ahead of it. Every lane item
lands in solution §16.13 (the one disposition home), in this plan's
slice acceptance (§2.9), or in the open-items register with
owner/evidence owed (OI-039 fleet, OI-040 CIO deferred, OI-041
doors-alias/handDoor/11-entrypoint residue code slice). No parallel
documents; no feedback left in chat only. Consumed slices
#9161/#9160, #9164/#9162, and #9172/#9170 (generator-extraction subset:
14/25 engine files, catalogue projection drift-checked) are named as
consumed, never re-claimed.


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

### 2.7 Decided sequence and first code slices (Venus 2026-12-30 22:51 EST)

Sequence is decided: **definition → validator → generator →
reference**. First code slices, in order, each issue+PR with
equivalence/planted proof: (1) definition contract —
`src/supra/suprakit/definition/` with `defineCapability`, ownership
§2.6, classification §2.8, typed-TS authoring + generated JSON Schema;
(2) validator — extracted `validate-definitions` move-as-is, coded
fail-closed verdicts, planted-invalid tests; (3) generator extraction
— `scripts/generate/**` 18 + SupraOps generation 7 + `defineOperation`
move-as-is into `generators/`/`projections/{api,mcp,a2a,catalogue,client}`,
equivalence (empty regenerated diff) + planted-drift proof, old paths
archive at zero callers; (4) reference — Stock Screener v2 end to end
on the kit, deterministic, live proof owed until exercised. Spikes
inside their slices, adoption on evidence only: hey-api typed client,
CopilotKit agentic UI (OSS self-hosted). Internal versioned SDK;
no public SDK in this phase. Extraction census and folder structure:
solution §16.3/§16.5.

**Status (#9162, #9170):** slices (1) definition contract and
(2) validator landed as the first code slice (definitions
1/35 → 2/35). Slice (3) generator extraction landed as a subset:
registry/contract/runner, registered generators and operations
generator in `generators/` (14/25 engine files), catalogue
projection generated from the Screener definition and
drift-checked; 11 script entrypoints are named residue for the
step-3 follow-up under #8116, owner CTO-mbshr. Next: entrypoint
extraction, then (4) reference end to end. Spikes unchanged,
adoption on evidence only.

### 2.9 Fleet-feedback slice acceptance (per lane, exact-head evidence)

Each slice below records the exact head its evidence was gathered on;
evidence does not transfer across heads. Sensitive operations retain
manual approval (§15.6 of the solution). Live proof for every slice:
Docker plus Chrome journey where a surface exists, otherwise the named
no-live-surface reason; merged is not live while deploys are paused.

| Slice | Acceptance evidence owed |
|---|---|
| CAIO projections | A2A agent-card and MCP registration regeneration in CI, drift fails build; CopilotKit spike verdict record (generated/MCP-only, catalogue/Ctrl+K/persona gates, no parallel nav); hey-api spike record; SupraFlo authored once (#8814) binding-only proof; duplicate inventory census, extraction of proven repeats only, zero-caller archive both ways |
| CLO documents/licence | One document-control table per doc, version/status/changelog agreement check; licence census exact licence/version/source/copyleft-SaaS/notice/compatibility per technology and spike; deprecation records in `docs/architecture/adr/deprecations/`; path-mirrored archive; SupraRef OI-007 open until landed and linked |
| COO operator/consumers | Generated operator surfaces; SupraTik one-scheduler port contract test; #9099 generated homes categorized in census; SupraTik/SupraExe reference-consumer port tests named by exact port; reviewOwners vs definition ownership consistency with SupraPub conflict named until reconciled; census includes in-flight PRs |
| CDO data | One generated capability denominator artifact reconciling 35/33/32; 3NF zero-exception ACID baseline regenerated structure-only, declared renames, destructive fail-closed, no hand migration; seedable idempotent seeding, explicit tenant; lineage/retention required-field validator fail-closed; baseline redeploy idempotence and populated-canonical refusal tests |
| CPO experience | UX exception boundary census (digest/charts/KPI/diagnostics/monetization only); Equity matrix 114 = 82/32 regenerated; Fluent binding single importer, swappable; shared catalogue components/forms/tables/charts; dark/light/system tokens; externalized UI text; role-driven persona, nothing stored, no selector, server enforcement, logout/Ctrl+K/user/menus non-regression, unique URL per action; Docker+Chrome Run scanned > 0 with exact coded error; schema-forms presets/tabs from definition, Zod errors; full ScreenerResultsView reference |
| CFO finance | One owner per table, no data projections, 3NF, externalized DML/DDL, drizzle-zod drift CI; owned adapters; ledger double-entry/idempotent/reversal/period-close tests; brokerId/dataProviderId independence (Alpaca broker not provider), no silent fallback; SupraPay/FinHub reserve/commit/refund idempotency, price pinned, delivery audit; measured cost census before/after (generation/CI/quota/defect); journeys debit-once/refund/no-double-charge |
| CISO security | Secrets-by-reference plus generated secret scan; tenant override isolation/caller-disable/precedence/audit, default deny; planted-widening TCK fails closed; identity lifecycle delegation/step-up/revocation/session via SupraSec/Who; A2A agent-card census with expiry; hey-api/CopilotKit supply-chain criteria record |
| CIO deferred | OI-040 registered with owner/evidence; no CIO conformance claimed until closed |
| CEO successor-fix code residue (OI-041, after #9172) | Landed in #9172: kit generators 14/25 and catalogue projection with drift proof. Residue successor slice under #8116: extract the 11 remaining `scripts/generate/` entrypoints; doors alias removal — delete `@supra/*/doors` tsconfig aliases and migrate imports (e.g. `@supra/exp/doors`) to generated/definition doors, with census delta showing handDoor movement from the 134 baseline or the exact remaining count; one generated capability denominator artifact proof; fake-generation residue named until drift proof exists for each remaining surface |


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

Open items: see register `docs/plans/suprakit/open-items.md` (plan document).

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.11.0 | 2026-12-31 | Fleet feedback gate §2.0 and per-lane slice acceptance §2.9 (CAIO/CLO/COO/CDO/CPO/CFO/CISO, CIO OI-040, CEO code residue OI-041 after consumed #9172); one document-control table; docs-only serial after #9168. |
| 1.10.0 | 2026-12-31 | Generator extraction subset status (§2.7, #9170): 14/25 files, catalogue proof, residue and next steps named. |
| 1.9.0 | 2026-12-30 | First code slice status (§2.7, #9162): definition+validator landed with reference definition and planted-invalid CI proof; generator extraction next, reference end-to-end after. |
| 1.8.0 | 2026-12-30 | Decided sequence definition→validator→generator→reference and first code slices (§2.7, Venus 2026-12-30 22:51 EST): Stock Screener v2 reference, extraction move-as-is with equivalence proof, hey-api/CopilotKit spikes. |
| 1.7.1 | 2026-12-29 | Duplicate-stamp correction (PR #9088, Policy Gate check (o)): plan document version bumped; shared evolution/open-items/changelog text kept in at most two homes, pointers elsewhere. |

Full package changelog history: see `docs/plans/suprakit/README.md` (plan document pointer).

Evolution rule: see `docs/plans/suprakit/README.md` (plan document).
