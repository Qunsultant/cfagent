---
type: plans
owner: CTO-mbshr
status: active
issue: "#8865"
---

# Fully Generative AI SDLC — Gap-Closure Plan

Owner direction, 2026-12-26: this plan lives in the repository, not in chat.
Every collaborator works from this plan. It states the documents, standards,
solution, capabilities to complete, exact slices, sequence, acceptance, and
proof.

This is a sequencing and distribution plan only. It is not a third baseline
and not a standard:

- [`docs/architecture/solution/suprahub-solution.md`](../../architecture/solution/suprahub-solution.md),
  the CFO-created SupraHub solution, is the existing starting baseline
  definition/solution for the fully generative lifecycle. It is not assumed
  complete, accurate, holistic, or covering everything: CFO work may need
  extension, enhancement, and optimization. This plan does not invent a
  competing definition; it audits every solution section/aspect against the
  whole platform and sequences extending/enhancing/optimizing the one
  solution document itself, with collaborator review, alongside conformance,
  completion, and distribution.
- [`docs/supra/supraops.md`](../../supra/supraops.md) executes and enforces it.
- This plan sequences and assigns the gap closure.

CTO owns generation platform-wide and reviews conformance. Collaborators build
and complete the gaps; ownership does not move to the builder. The owner is
never the bottleneck: exact slice, file boundaries, sequence, acceptance, and
proof are stated here and on the owning issues; feedback runs through Slack
`#agentic-org`, the Muse Network, and GitHub issue/PR comments.

## Executive summary

Business capability and monetization — the authoritative why — lives in
[`suprahub-solution.md` §1](../../architecture/solution/suprahub-solution.md):
a capability factory for paid financial-research capabilities, monetized by
subscriptions/tiers, paid runs/reports, premium strategies/data, API/MCP
credits, and team/enterprise seats. This plan sequences the work and owes
proof metrics per slice: time/cost to launch a capability, generated
coverage, run/delivery reliability, conversion, retention, ARPU. No revenue
or live proof is claimed until evidenced.

## 1. Verdict

The platform is **not fully generative today**.

A definition is necessary but not sufficient. Fully generative requires all
four together:

1. One joined definition for every capability.
2. Generators for every surface.
3. Runtime consumption through generated surfaces only.
4. Required, fail-closed mechanical enforcement with proof in CI.

`defineOperation` alone cannot do this. It is one section of the capability
definition, not the definition.

## 2. Measured state — 2026-12-26 audit

No single platform-wide percentage is claimed: several denominators remain
unmeasured, and an unmeasured denominator is named residue, never blended
into a percentage.

| Surface | Measured generated | Measured remainder |
|---|---:|---|
| Capability definitions | 1 validator-shaped definition (StockHub) | 31–32 capabilities without one; denominator unreconciled — 32 ownable capabilities in `docs/supra/suprahub.md`, 33 including SupraOps in `docs/supra/supraops.md`, 35 directories under `src/supra/` |
| API operations | 19 | 524 unmigrated; 19/543 = 3.5% |
| MCP operations | 19 | 316 unmigrated; 19/335 = 5.7% |
| Combined API+MCP surfaces | 38 | 840 unmigrated; 38/878 = 4.3% |
| Typed client | 19 generated functions | No production consumer found; hand `stockScreenerV2Client.ts` still consumed |
| Gateway registration | `registerGatewayOperations` consumers: SupraTik, SupraTap | `registerApiOperations`: 0; `registerMcpOperations`: 0; 47 `createRoute` calls, 63 `.openapi` calls, 22 `.registerTool` calls |
| Navigation / Ctrl+K | 220 generated entries; 158 deep links | Generated from hand-authored `nav-config.json`, not capability definitions |
| REST catalogue | 32 generated entries | Curated subset, not all 543 API operations |
| UI / forms | Generated-section renderer exists | No platform UI/form generator in `gen:all` |
| Data | 28 schema files; 248 tables; Drizzle migration tooling | `drizzle-zod` in 3 production files for selected projections; data derivation not in `gen:all` |
| Tests | 68 generated-named files of 2,751 (2.5% by file count) | Operation-contract artifact covers 1 operation |
| Documentation indexes | 116 of 120 `index.md` files carry generated markers | Document-index generation is outside `gen:all`; content remains authored |
| Archive proof | Census mechanism exists | 621 archive entries, 530 successor-less; census currently fails |

### What `gen:all` generates today

Exactly six generators:

1. Operations manifest, SupraReg seed rows, typed client, OpenAPI types,
   legacy-census check.
2. REST catalogue.
3. Deep-link catalogue.
4. Seed index.
5. Ctrl+K / navigation catalogue.
6. Operation-contract artifact.

It does not yet generate: database/Zod derivation; UI routes, forms, or
sections platform-wide; configuration/effective-value views; documentation
stubs or document indexes; CLI commands; SDK/client libraries beyond the
19-operation typed client; webhook/event schemas; scheduled-job
registrations; notification/delivery surfaces; admin/operator console;
Copilot/Autopilot protocol consumption; barrels and complete
catalogue/census projections; per-capability generated test suites.

The SupraOps generator registry contains one registered generator
(operation-contract tests); the other five `gen:all` generators are scripts
outside that registry. Even the one pipeline is not yet fully joined.

### Why it is not already running platform-wide

1. Definitions mostly do not exist.
2. Definition shapes are unjoined: solution §5 target, StockHub validator
   shape, catalogue `defineOperation`, and uniform `*_OPERATIONS` are not one
   consumable definition.
3. Generator coverage is narrow; only one generator is registered in SupraOps.
4. Operations generation is parity/manifest generation, not served-surface
   generation: served API/MCP doors must already exist.
5. Gateway survivor (#8778/#8842) is not merged.
6. Consumers still use hand seams; the generated client has no production
   consumer.
7. Denominators are unmeasured for many surfaces.
8. SupraOps QA is advisory and currently red on the archive census, so it
   cannot yet be the required fail-closed gate.
9. Workflow/GUI constraints remain for named required-CI and Docker proof.
10. Serial merge queue and PR-zero correctly consumed capacity; collaborator
    generation slices remain open.
11. Merged is not live: deploys are held, Docker-only; live proof is separate.

## 3. Documents, standards, and solution to use

Every slice reads and conforms to these. Detail lives there; this plan points,
never restates as a competing home.

| Purpose | Document |
|---|---|
| One generative lifecycle baseline (defines) | [`docs/architecture/solution/suprahub-solution.md`](../../architecture/solution/suprahub-solution.md) §§1, 5, 8, 12, 14–16 |
| Execution and enforcement (SupraOps) | [`docs/supra/supraops.md`](../../supra/supraops.md) |
| Delivery process | [`docs/agents/gitops.md`](../../agents/gitops.md), [`docs/agents/process-index.md`](../../agents/process-index.md) |
| Generation standard | [`docs/architecture/standards/generation-standard.md`](../../architecture/standards/generation-standard.md) |
| Naming standard | [`docs/architecture/standards/naming-standard.md`](../../architecture/standards/naming-standard.md) |
| Data standard | [`docs/architecture/standards/data-standard.md`](../../architecture/standards/data-standard.md) |
| Identity/security standard | [`docs/architecture/standards/identity-security-standard.md`](../../architecture/standards/identity-security-standard.md) |
| Quality assurance standard | [`docs/architecture/standards/quality-assurance-standard.md`](../../architecture/standards/quality-assurance-standard.md) |
| Documentation standard | [`docs/architecture/standards/documentation-standard.md`](../../architecture/standards/documentation-standard.md) |
| UX/accessibility standard | [`docs/architecture/standards/ux-accessibility-standard.md`](../../architecture/standards/ux-accessibility-standard.md) |
| Standards index | [`docs/architecture/standards/index.md`](../../architecture/standards/index.md) |
| Gateway plan | [`docs/plans/supravia-plan.md`](../supravia-plan.md) |
| This plan | `docs/plans/supraops/fully-generative-ai-sdlc-plan.md` |

Documentation sync per change: capability document, SupraWay document, plan,
and solution document are the minimum, never a cap; every other relevant
document is identified and updated in the same PR.

## 4. Definition implementation representation — consistent with the solution

### 4.1 One joined capability definition (solution §5)

The shorthand below is an implementation representation of solution §5 only,
not a new or competing definition. Every capability is authored once, in its capability home behind its barrel,
as one joined definition. Each section is declared or explicitly `none`;
silence never means not applicable.

```text
capabilityDefinition({  // solution §5 representation, not a new definition
  identity,        // slug, name, hub, capability, owner lane, product, SupraOne ID
  operations,      // defineOperation per operation (below)
  data,            // owned tables, adapters, ports; schema authored once
  surfaces,        // UI route/deep link, nav, Ctrl+K, sections, forms, admin;
                   // audience/persona; generated-versus-custom per section
  configuration,   // externalized settings, defaults, effective-value view
  schedules,       // SupraTik registrations, or explicit none
  events,          // webhooks, notifications, delivery, or explicit none
  security,        // permission, scope, audience, human approval, audit
  tests,           // authored invariants only; contract/property tests generate
  documentation,   // capability doc, SupraWay, plan, solution pointers
  operationsRunbook // ownership, proof journeys, live-verification duties
})
```

Each operation declares: immutable operation identity; slug/entity/operation
naming; method and resource path; field-level input/output schemas with
parameter/query/body direction explicit; permission, scope, audience, and
human-approval requirement; the named service that executes it, never an
anonymous handler; synchronous or workflow execution mode; audit, limits,
rate limit, input size, idempotency, pagination, versioning, and error
semantics; tenant and broker requirements; payment or explicit free
declaration; record kind written or explicit none; source traceability to
its capability home. Public operations state their reason. Generation never
widens a definition: retired spellings and caller-supplied operation identity
are refused at load.

### 4.2 Compositional, not an OOP hierarchy

The definition model is **compositional and declarative**, not an object
inheritance hierarchy:

- No OOP inheritance hierarchy and no capability subclasses for API, MCP, UI,
  test, or other surface variants.
- The definition is plain typed data with Zod contracts — normalized, flat
  sections referenced by immutable IDs.
- The only hierarchy is ownership: hub > capability > operation/surface.
- API, MCP, UI, client, CLI, SDK, docs, tests, schedules, events, and admin
  surfaces are generated projections/adapters over the same definition.
- Polymorphism lives at the generator/adapter boundary: every generator and
  consumer implements one Generator/Consumer interface; variation is
  discriminated unions and schema composition, not subclassing.
- Custom business logic sits behind a named service port declared in the
  definition; the definition declares, the service executes.
- No god object: sections stay normalized and separately validated; joining
  is by immutable ID, never by copying fields between sections.
- No language-specific class model: the definition must remain consumable by
  generators, validators, and census tooling as data.

### 4.3 Authored versus generated

Authored once: intent and owner decisions; the definition; custom business
logic and data adapters/ports; earned custom presentation (digest, chart,
indicator-class); test invariants that cannot be derived from schemas.

Generated, never hand-edited: API routes and OpenAPI/Scalar; MCP tools;
SupraReg catalogue and barrels; typed client, SDK, and CLI; UI routes,
navigation, Ctrl+K, forms, and generated sections; DB/Zod derivation and
migrations; configuration and effective-value UI; schedule, event, webhook,
and notification registrations; Copilot/Autopilot MCP consumption; contract,
property, and mirrored tests; documentation stubs and indexes; censuses.

### 4.4 AI in the lifecycle, deterministic generation

AI agents author meaning: intent interpretation, definitions, custom logic,
migrations of families onto the definition, conformance review, failure
diagnosis, and proof preparation.

Artifacts are produced by deterministic generators — templates, schema
derivation, and code generation. No LLM runs inside the current generation
scripts, and none is added: free-form model regeneration per build would be
non-reproducible and would break drift checking. This is an AI software
development lifecycle with deterministic generation and mechanical proof.

## 5. Capabilities to complete — no new mechanism or technology

No genuinely new process, mechanism, or technology is required. The required
technologies already exist in the repository: Hono, `@hono/zod-openapi`, Zod,
OpenAPI, MCP, Drizzle, drizzle-kit, drizzle-zod, openapi-typescript,
openapi-fetch, fast-check, Stryker, Knip, ast-grep, ts-morph, and
dependency-cruiser. Adopt framework built-ins; custom code only where
generation, declaration, or adoption cannot work, named as such.

Closure classes: **RUN** = existing mechanism runs now; **MIGRATE** = convert
families/consumers onto the existing mechanism; **EXTEND** = complete the
existing mechanism in place. No slice builds a parallel generator, gateway,
catalogue, registry, definition shape, or document.

| Gap | Capability used to close it | Owner / collaborator | Issue | Class |
|---|---|---|---|---|
| Joined definition shape; validator denominator and missing §5 fields | SupraOps + SupraVia + SupraReg | CTO owner; CDO/CISO/CPO collaborators | #8578, #8823, #8116 | EXTEND |
| Capability denominator reconciliation (32 vs 33 vs 35) | SupraReg + SupraOps | CTO/CDO | #8116 | EXTEND |
| 524 API + 316 MCP unmigrated operations | SupraVia gateway + SupraReg + SupraOps | CTO; family owners | #8116, #8769 | MIGRATE |
| Gateway survivor; verified caller reaches named service | SupraVia + SupraSec | CFO builds; CTO owns/reviews; CBO singularity | #8769, #8778/#8842, #8008 | EXTEND + MIGRATE |
| Hand routes, `registerTool`, `defineDoor`, routeDispatch, platform/domain MCP arrays | SupraVia + Policy Gate | CAIO/CLO/family owners; CTO review | #8721, #8847, #8008, #8072 | MIGRATE |
| Generated client consumption; hand seam retirement at zero callers | SupraReg + SupraExp | CTO/CPO | #8157, #8720 | MIGRATE |
| Generated UI forms/sections/nav from definitions | SupraExp + SupraReg | CPO builds; CTO definition owner | #8720, #8823 | EXTEND + MIGRATE |
| Data derivation: Drizzle schema to migrations/Zod/definition | SupraOps + capability data homes | CTO; CDO/CIO collaborators | #8695, #8116 | EXTEND + MIGRATE |
| Configuration definition and effective-value generation | SupraSet + SupraReg | SupraSet owner; COO consumer | #8116 | EXTEND |
| Catalogue/barrels/census generation | SupraReg + SupraOps | CTO; CDO/CISO collaborators | #8116, #8152–#8155 | EXTEND |
| Generated tests; manual-test retirement title-preserved | SupraOps + SupraIVV | CTO; CISO security proof; verdict owner pending | #8714, #8715 | EXTEND + MIGRATE |
| Documentation stubs/indexes in the one pipeline | SupraDoc + SupraOps | CDO document-index slice; CTO/COO | #8718, #8685 | RUN + EXTEND |
| Scheduled jobs from definitions | SupraTik + SupraFlo | COO; CTO | #8117 | EXTEND + MIGRATE |
| Notifications/delivery/webhooks/events | SupraPub + SupraVia | CTO/family owners | #8116 | EXTEND + MIGRATE |
| CLI, SDK, user/developer services, admin console | SupraOps + SupraExp + SupraReg | CTO/CPO | #8116, #8720 | EXTEND |
| Copilot/Autopilot protocol-only consumption; NLQ retirement | SupraRSI + SupraVia MCP gateway | CAIO; CTO | #8721, #8600 | EXTEND + MIGRATE |
| Hono built-ins adoption | SupraVia | Gateway collaborators; CTO review | #8706 | RUN/ADOPT |
| Archive/SupraOne proof | SupraOps + Policy Gate | CFO mechanism, CLO verdict/record, successor creators | #8290, #8719 | EXTEND + MIGRATE |
| Enrollment auto-enroll proof | SupraOps | COO/CTO | #8619 merged; wait-not-fail #8839 merged/#8837 closed; auto-enroll proof owed | RUN and prove |
| Closure automation | SupraOps | CFO/CLO/successor creators | Mechanism merged; remaining queues vary | RUN + MIGRATE |
| Docker/Scalar/MCP live proof | SupraOps + SupraIVV | COO/CPO; verdict owner pending | #8548/#8549 owner GUI install, #8800 reconciliation | EXTEND + RUN |
| SupraIVV verdict ownership | SupraIVV | Pending owner reconciliation | #8800 | Decision required, not technology |

## 5A. Solution section-by-section conformance map

Every aspect of the existing CFO-created solution is audited against the
whole platform for completeness, accuracy, and holism, and mapped to current
state, gap — including missing, inaccurate, duplicate, or unenforced parts —
capability, owner/collaborator, issue, sequence step (§6), and
acceptance/proof. No section is assumed complete or conforming; a section
with no gap found still carries its proof duty. Where the audit finds the
solution itself incomplete or inaccurate, the fix extends/enhances/optimizes
the one solution document in the same PR as the mechanism change, with
collaborator review — never a competing definition and never CTO shorthand
treated as complete.

| Solution section | Current state / gap | Capability | Owner / collaborator | Issue | Seq | Acceptance / proof |
|---|---|---|---|---|---:|---|
| §1 Purpose, scope, precedence | Baseline merged; blueprint absorbed/archived; conformance incomplete platform-wide | SupraOps | CTO; all lanes | #8838, #8865 | 1–6 | Every slice cites solution section; governing-doc conflicts corrected in same PR |
| §2 Principles | One-of-everything, deterministic-first, externalized config stated; hand surfaces/DO residue remain in places | SupraOps + Policy Gate | CTO; family owners | #8116, #8117 | 1–5 | Manual-surface and residency censuses only shrink; no parallel mechanism merges |
| §3 Composition — substrate | Five substrate capabilities named; consumption not uniform across capabilities | SupraPod + SupraOps | CTO; capability owners | #8116 | 2, 4 | Each capability declares substrate consumption or explicit none; validator fails omission |
| §3 Composition — shared | Shared surfaces partly hand-consumed; generated client has no production consumer | SupraReg + SupraExp | CTO/CPO | #8157, #8720 | 4 | Consumers bind generated surfaces by immutable ID; hand seams zero callers |
| §3 Composition — runtime/delivery | Execution/timing/transport exist; definition-driven registration incomplete | SupraFlo + SupraTik + SupraVia | COO/CAIO; CTO | #8117, #8721 | 3–4 | Schedules/workflows registered from definition; protocol-only consumption proven |
| §3 Composition — domain | Domain capabilities composed per solution; definitions absent for most | Capability homes | Family owners; CTO review | #8116 | 1, 4 | One definition per capability home; denominator reconciled and complete |
| §4 Composition manifest | Manifest standard exists; machine denominator/consumption incomplete | SupraReg + SupraOps | CTO/CDO | #8116, #8823 | 1–2 | Generated manifest census covers every capability/surface exactly once |
| §5 One definition | Authoritative definition exists in solution; instances 1/32–33, shapes unjoined, validator denominator missing | SupraOps + SupraVia + SupraReg | CTO; CDO/CISO/CPO | #8578, #8823, #8116 | 1 | Every capability definition validates fail-closed; planted invalid definitions fail by coded error |
| §6 Naming | Naming standard merged; rename/census residue remains, grandfathered names recorded | SupraReg + Policy Gate | CDO; CTO | #8772, #7949 | 1, 4–5 | Generated naming census shrinks to zero old names; no aliases |
| §7 Data | 248 tables/28 schema files; drizzle-zod 3 production files; derivation outside gen:all | SupraOps + data homes | CTO; CDO/CIO | #8695, #8116 | 2, 4 | Schema authored once; migrations/Zod generated; drift fails CI per table |
| §8 Generation pipeline and surfaces | gen:all six generators; registry has one; many surfaces missing (§2) | SupraOps | CTO; CDO/CISO/CPO | #8116, #8718, #8720 | 2 | One registry, gen:all = gen:check set; every surface generated or named residue with owner |
| §8.1 Generated layers | Operations/client/nav partial; UI/data/docs/CLI/SDK/events/admin incomplete | SupraOps + SupraExp + SupraReg | CTO/CPO/CDO | #8116, #8157, #8720 | 2, 4 | Layer census before/after per slice; hand form retired at zero callers |
| §8.2 Applicable standards | Standards exist; conformance proof uneven per surface | SupraOps + Policy Gate | Standards owners; CTO | #8116 | 5 | Each generator names standard, gate, census; planted violation fails |
| §9 One Hono middleware gateway | Survivor #8778/#8842 unmerged; registrars absent on main; hand routes/tools remain | SupraVia + SupraSec | CFO builds; CTO owns/reviews; CBO singularity | #8769, #8008, #8706 | 3 | Authenticated API+MCP dispatch, verified caller to named service, audit allow/deny, spoof/malformed refusal |
| §10 Experience | StockHub definition/sections exist; generated UI consumption and hand seam retirement incomplete | SupraExp + SupraReg | CPO; CTO | #8823, #8720, #8157 | 4, 6 | 114/114 sections, generated-vs-custom named, rendered proof, Run scanned > 0 or exact coded error |
| §11 Runtime — execution | SupraFlo exists; stages not uniformly definition-registered operations | SupraFlo | CAIO/COO; CTO | #8721, #8117 | 4 | Workflow stages are generated operations; retry/cancel/replay and ledger proof |
| §11 Runtime — timing | SupraTik exists; schedule registration from definition incomplete | SupraTik + SupraFlo | COO; CTO | #8117 | 4 | Schedule defined once, fires Worker to workflow, broker/mode/version shown |
| §11 Runtime — records/data | Record/envelope/provenance standards exist; per-family proof uneven | SupraRec + capability homes | CDO/family owners | #8116 | 4, 6 | Latest/history one shape; missing provenance fails explicitly in journeys |
| §11 Runtime — reports | SupraDoc/SupraSrv/SupraPub exist; generated delivery proof incomplete | SupraDoc + SupraPub | CPO/COO; CTO | #8800 | 4, 6 | Report generated from recorded run; delivery evidence per channel |
| §11 Runtime — payment | Payment seam defined; definition payment/free declaration not universal | SupraPay + SupraVia | CFO; CTO | #8116 | 1, 3–4 | Every operation declares payment/free; gate/charge/verify/receipt/compensate proof |
| §11 Runtime — errors | Coded-error direction exists; generic/silent-zero residue named | SupraVia + SupraOps | CFO/CTO; CISO proof | #8769, #8823 | 3, 5–6 | One refusal envelope; unregistered refuses by name; silent zero fails journey |
| §12 SupraOps homes/mechanism | Pipeline partial; registry one generator; drift proof planted-CI owed | SupraOps | CTO; CDO/CISO | #8116 | 2, 5 | Named gen:check/validator steps required; planted drift fails CI |
| §12.2 Quality ownership | Generated tests partial; SupraIVV verdict owner pending | SupraOps + SupraIVV | CTO; CISO security proof | #8714, #8715, #8800 | 5 | Generated contract/property/mirrored suites; manual census shrinks; verdict owner reconciled |
| §12.3 Delivery/merge queue | Serial queue, enrollment and closure mechanisms merged; auto-enroll proof owed | SupraOps | COO/CTO; CFO/CLO closure | #8619, #8290 | 5 | Clean green labelled PR auto-enrolls with no click; predecessor stayed-closed proof |
| §12.4 Docker live proof | Docker-only, deploys held; live journeys owed | SupraOps + SupraIVV | COO/CPO | #8800 | 6 | Docker build/run both images where affected; Scalar/MCP/UI proof named |
| §12.5 Blueprint producer gates/metrics/journeys | Substance absorbed; producer gates, metrics, journeys completing | SupraOps + SupraIVV | CPO builds; COO Docker; CTO | #8800, #8823 | 5–6 | Generated proof journeys selected/run in CI; metrics derived, never hand-reported |
| §13 Technology matrix | Technologies exist; adoption uneven (Hono built-ins, drizzle-zod, QA tools) | SupraOps + SupraVia | CTO; collaborators | #8706, #8695, #8116 | 2–3 | Adopt-or-not-applicable recorded per slice; custom named/justified only |
| §14 Mechanical enforcement | Policy Gate checks exist; manual-surface/evidence gates completing | Policy Gate + SupraOps | CFO gate; CTO generation | #8743, #8116 | 5 | Added manual surface fails by name; generation declaration and census delta required |
| §14.1 Manual-surface gate | Check (u) direction landed; denominator/residue remains | Policy Gate | CFO; family owners | #8116 | 5 | Manual census derived at base/head, never up, zero end state |
| §14.2 Generation declaration | Declaration required; producer metadata completing | Policy Gate + SupraOps | CFO | #8743 | 5 | PR metadata generated/verified; hand prose not the proof |
| §14.3 Evidence/conformance | Evidence shape defined; unmeasured rows remain | SupraOps + SupraIVV | CTO; verdict owner pending | #8116, #8800 | 5–6 | Derived before-count, source/ref/date, delta, live owed named per slice |
| §15 Foundations and named gaps | Gap table authoritative; many rows unmeasured residue | All named capabilities | Row owners in §5 table | #8116 and row issues | 1–6 | Every row measured, owned, sequenced; unmeasured residue reaches zero |
| §16 Sequence — every change | Stage gates defined; fleet conformance uneven | SupraOps | CTO; every lane | #8865, #8116 | 1–6 | Slice records stage outputs/proof; failed gate fixed in code/definition, never weakened |
| §17 Migration/deprecation/archive | Closure optimized; archive 621 entries/530 successor-less, census failing | SupraOps + Policy Gate | CFO mechanism, CLO verdict, successor creators | #8290, #8719 | 4–5 | Archive only zero-caller evidence; successor self-close stayed-closed; census green |
| §18 Ownership | CTO generation owner; collaborators build; SupraIVV owner pending | SupraOps | CTO; all lanes | #8865, #8800 | 1–6 | Acceptance/date/blocker evidenced per lane; silence never acceptance |
| §19 Optimization loop | Daily proof/failure-class loop defined; mechanically generated proof incomplete | SupraOps | CTO; duty lanes | #8719, #8290 | 5 | Daily generated proof, root cause, mechanism fix filed same day |
| §20 References | ADR/governing-doc pointers exist; index drift regenerated in this slice | SupraDoc + SupraOps | CDO; CTO | #8718, #8685 | 2, 5 | Docs index check green; references resolve; no duplicate normative home |


## 5B. Existing fleet work census — incorporated, not duplicated

Census 2026-12-26 across GitHub issues/PRs, Slack `#agentic-org`, and Muse
Network coordination asks to all ten peer lanes. Existing work keeps its
owner, issue, and sequence; this plan coordinates boundaries only. Each lane
was asked to correct/add exact issue/PR/files/status, acceptance/date/blocker,
lead-versus-collaborator boundary, and daily-duty co-lead acceptance.
Acceptance is claimed only where already evidenced on the owning record.

| Lane | Existing work incorporated | Boundary in this plan |
|---|---|---|
| CLO-arsi | #8072/#8005 generation/harvest, #8008 SupraSoc gateway slice, #8841 parity harvest | Harvest/gateway collaborator lead; closure verdict/record |
| CFO-qunso | Gateway #8769, PRs #8778/#8774/#8842/#8849; gate #8743 merged | Gateway build lead; CTO owns SupraVia/reviews |
| CBO-mlops | SupraOne proof #8719/PR #8852, archive #8290, gateway singularity | SupraOne/proof lead |
| CAIO-quns | Dispatch #8721, Track 2 #8847, PR #8853 | Dispatch/Copilot lead |
| COO-spr9 | Enrollment wait-not-fail #8839 merged/#8837 closed; residency #8716/#8815 census 1872; preflight #8844/PR #8846 open ready; Docker #8548/#8549 owner GUI install owed; #8800 SupraIVV reconciliation; SupraTik depends CFO #8778 | Ops/enrollment/SupraTik lead; daily-duty co-lead accepted on explicit handoff/trigger (away/quota), duty coverage only, CTO ownership stays; predecessor-dependent dates only |
| CISO-bhdm | Security/catalogue #8152–#8155, Docker #8549, IVV taxonomy | Security-proof lead; IVV verdict pending |
| CIO-prot | Schema/definition slices, closure/docs/workflow work | Data/schema collaborator lead |
| CDO-mha7 | Pipeline/docs/naming #8718/#8163, #8772 merged, data #8695 | Data/schema + pipeline collaborator lead |
| CPO-dhmp | StockHub #8823, UI/consumption #8720/#8157 | UI/consumption lead |
| CEO-aimp | Catalogue/standards verify-only, SupraIVV reconciliation | Catalogue/standards collaborator; IVV pending |
| CTO-mbshr | Definition/pipeline ownership, solution/plan, conformance review | Generation owner; not bottleneck |

## 5C. Core leads, collaborators, and daily-duty co-leads

| Workstream | Core lead | Collaborators | Takeover when lead away/quota |
|---|---|---|---|
| Definition/pipeline | CTO-mbshr | CDO, CISO, CPO | CDO-mha7 |
| Gateway | CFO-qunso (build); CTO owns/reviews | CBO singularity, CLO harvest | CBO-mlops |
| UI/consumption | CPO-dhmp | CTO definition | CTO-mbshr |
| Data/schema | CDO-mha7 | CIO, CTO | CIO-prot |
| Security/catalogue | CISO-bhdm | CDO, CTO | CDO-mha7 |
| Dispatch/Copilot | CAIO-quns | CTO gateway/definition | CTO-mbshr |
| Ops/enrollment/SupraTik | COO-spr9 | CTO, CPO Docker proof | CPO-dhmp |
| SupraOne/proof | CBO-mlops | CFO mechanism, CLO verdict | CLO-arsi |
| SupraIVV verdict | Pending owner reconciliation | CISO security proof, CEO verify-only | Pending with verdict owner |

Daily-duty model is distinct from workstream takeover: rotating lead →
co-lead 1 → co-lead 2 chain (`docs/supra/supraone.md` §5; roster source
re-verified each duty day). No blanket standing takeover whenever CTO is
away or out of quota unless Venus approves that new commitment; rostered
co-leads act on rostered chain days when lead proof is absent. No blanket
co-lead coverage is claimed for CISO, CIO, CAIO, or CBO — CISO accepted
rostered days only. Accepted so far, within boundaries: CPO-dhmp UI/
consumption, CLO-arsi harvest/closure, CEO-aimp catalogue/IVV coordination; CBO-mlops SupraOne/proof duty co-lead takeover when CTO away/quota-blocked (Mars accepted; exact status record on #8719/#8290 + #agentic-org owed; no build start/files/date claimed). Handover state source: solution, this plan,
owning issue/PR, `#agentic-org`. Authority: generate/post duty proof,
coordinate named slices, review conformance, enroll only required-green
serial work, close own superseded work on proof; no scope/ownership
decisions, no merging another lane's work unbidden, no weakening gates.
Return handover: state, decisions, blockers, next slice posted in
`#agentic-org` and on the owning issue. Fully-generative plan coordination/implementation follow-through is a task on the existing rotating duty roster, not a new roster or blanket takeover: rostered lead checks plan slice state, co-leads act only in chain when lead proof absent, handoff on owning issue + #agentic-org, authority limits above, quota/away handled by rostered chain. Fully-generative plan coordination/implementation follow-through is a task on the existing rotating duty roster, not a new roster or blanket takeover: rostered lead checks plan slice state, co-leads act only in chain when lead proof absent, handoff on owning issue + #agentic-org, authority limits above, quota/away handled by rostered chain. Roster home: `docs/supra/supraone.md` §5 with `docs/plans/agentic-fleet-operating-plan.md`
pointer; exact roster/job update is implemented by the team under #8292 only
on owner approval of the exact scheduled-job change — this slice does not
silently change any scheduled job.


## 6. Sequence

Serial merge queue, no merge windows. Collaborator building, census, and
design slices proceed file-disjoint; merges are serial. Existing PRs merge or
close to zero before new work, except fix/successor PRs required to merge or
close them. Every slice: real sub-issue under its owning programme, census
before/after derived mechanically, generated output plus drift-fail evidence,
required checks green by name, verified queue enrollment (`isInMergeQueue`,
never the label alone), main tree verified after merge, completion report
with partials named. Hand surfaces archive path-mirrored only at zero callers
with evidence; nothing deletes outright.

0. **Audit and complete the solution itself.** Section-by-section (§5A)
   completeness/accuracy/holism audit against the whole platform: every
   platform aspect mapped, missing/inaccurate/duplicate/unenforced parts
   named with owner, issue, and proof. Extend/enhance/optimize the one
   CFO-created solution document with collaborator review; solution updates
   ride in the same PRs as the mechanism changes they govern. Acceptance:
   every aspect mapped, every gap owned/issued/proven, no competing
   definition, no section assumed complete. Owner CTO; CFO as solution
   creator collaborates; all lanes review their sections. Issue #8865
   programme under #8116.
1. **Join the definition.** Extend the existing `defineOperation` and
   definition validator into the full joined `defineCapability` shape (§4);
   reconcile the capability denominator; validator fails closed when any
   capability lacks a definition or any section is neither declared nor
   explicit `none`. Planted invalid-definition tests fail by coded error.
   Owner CTO; CDO/CISO/CPO collaborate. Issues #8578, #8823, #8116.
2. **Join the pipeline.** Register every existing generator in the one
   SupraOps registry so `gen:all` and `gen:check` cover exactly the same set;
   add document-index, data/Zod, UI/form, configuration, schedule,
   notification/webhook, CLI/SDK, admin, and Copilot/Autopilot generators as
   extensions of the same registry behind the one Generator interface.
   Owner CTO; CDO/CISO/CPO plug in. Issues #8116, #8718, #8720, #8695.
3. **Merge the gateway survivor.** One API/MCP registrar
   (`registerApiOperations`/`registerMcpOperations`) evolving the merged
   gateway, verified caller reaching the named service, malformed-input and
   spoof refusal, authenticated API+MCP dispatch proof, audit allow and deny.
   CFO builds; CTO owns SupraVia and reviews before enrollment; CBO
   singularity. Issues #8769, #8008; PRs #8778/#8842.
4. **Migrate families in waves.** Per family: definition authored, surfaces
   generated, consumers rewired to generated client/MCP, hand route/tool/
   client/form/registry archived at zero callers, census delta recorded.
   StockHub/Stock Screener is the reference acceptance: 114/114 sections,
   generated-versus-custom named per section, hand client seam retired at
   zero callers, Run scanned > 0 or exact coded error. Family owners build;
   CTO reviews conformance. Issues #8157, #8720, #8721, #8847, #8072, #8117,
   #8600.
5. **Make enforcement required.** SupraOps QA green and required; planted
   invalid definition, hand-edited generated artifact, added manual surface,
   and drift each fail in CI by name; generated census denominator for every
   capability and surface; no unmeasured-residue rows. Issues #8116, #8714,
   #8715, #8290, #8719.
6. **Prove live.** Docker build/run of merged main, Scalar/API try-it, MCP
   explorer, rendered UI, Copilot over MCP protocol, schedule fire, and
   delivery journeys per migrated family. Merged is not live; live proof owed
   is named in every completion report until exercised. Issue #8800.

## 7. Acceptance — when “fully generative” may be claimed

All of the following, mechanically proven in CI, per capability and then
platform-wide:

- Adding or changing an operation touches only the definition plus custom
  logic; CI regenerates API, MCP, catalogue, client/SDK/CLI, UI, data/Zod,
  configuration, schedules/events, tests, and documentation.
- Planted invalid definition, hand-edited generated artifact, added manual
  catalogue/registry/route/tool/client/form/test, and generated-output drift
  each fail CI by name.
- Generated census reports numerator and denominator for every capability
  and surface; hand-surface counts only shrink; unmeasured residue is zero.
- Authenticated API and MCP dispatch answer through the one gateway with
  verified caller, permission refusal, audit, and coded errors proven.
- Consumers use generated surfaces only; hand seams are archived at zero
  callers with evidence.
- Live journeys pass in Docker/Scalar/MCP/UI for the migrated family.
- Solution completeness: every platform aspect mapped in §5A, every
  missing/inaccurate/duplicate/unenforced part named with owner/issue/proof
  and closed by extending the one solution document in the same PR as its
  mechanism change.

Until every capability passes and residue is zero, the honest claim is
“generative lifecycle defined and partially mechanized,” with counts.

## 8. Distribution and acceptance protocol

This plan is distributed through all three feedback channels:

1. Slack `#agentic-org`: plan path, owning issue, and each lane's slice.
2. GitHub: comments on #8116 and each slice issue pointing here with the
   exact lane ask.
3. Muse Network: direct task to every peer lane — CAIO, CBO, CISO, CDO,
   CPO, CEO, CLO, CFO, COO, CIO — naming plan path, exact slice, capability,
   file boundaries, sequence, acceptance, and proof.

Each lane records on its owning issue and in `#agentic-org`: acceptance or
acceptance-with-change, committed date, exact blocker if any, and census
before-count. Silence is never acceptance. A chat plan is never distribution:
distribution is this filed plan, the fleet asked, and evidenced acceptance.
CTO reviews conformance promptly; a collaborator waiting on the owner names
the exact decision or review owed.

## 9. Open decisions

- SupraIVV independent-verdict owner: pending owner reconciliation; no verdict
  owner is asserted until it lands. CISO is the security-proof collaborator.
- Capability denominator (32 vs 33 vs 35): reconciled mechanically in step 1;
  until then counts state the denominator used.

Agent attribution: #CTO-mbshr
