---
Client boundary (#8912): pure seed definitions via narrow client entries only (`@supra/res/client`); server barrels never enter the client graph. Allow AND block lists are externalized config (`config/full-verification.json` `clientImports`, block wins, `@supra/*` default-deny); add/remove an entry there — no code change — enforced always by the required `client-graph` full-verification step.
type: plans
hub: exphub
owner: cpo-dhmp
status: active
version: 1.0.0
standards: [TOGAF-10]
links:
  master-entry: ../index.md
  architecture: ../architecture/solution/supraexp-solution.md
  design: ../architecture/solution/supraexp-solution.md
issue: "#7838"
---

# SupraExp — Plan

<!--
Template: docs/documentation/templates/plans.md
Home:     docs/plans/supraexp-plan.md (capability plan, nomenclature
          mirroring docs/architecture/solution/supraexp-solution.md;
          hub plans document is docs/plans/exphub-plans.md per
          docs/agents/document-index.md)
Rules:    ../agents/document-index.md
Process:  ../documentation/process.md
          Standards: ../documentation/standards.md
One plan only: priorities/process changes land here, applied to
existing issues — no new issues for priorities, no second plan in
chat or on a lane disk. Prior plans are combined below and preserved
in archive/docs/plans/ with superseded-by markers; they continue to
exist as records, prioritized here, never deleted away.
Every slice PR updates Sequence status in the same PR that moves
code; a slice that changes the plan updates this document first.
-->

## Purpose

SupraExp is the experience capability of ExpHub: research first,
generated surfaces, individually deployable. Done enables: a consumer
runs research (screener first) on generated Fluent surfaces composed
by persona, from one declaration, deployed as its own Docker
platform, consuming every other capability through doors only.

## Documents to create

| Document                          | Home                          | Status                                        | Tracking issue |
| --------------------------------- | ----------------------------- | --------------------------------------------- | -------------- |
| `supraexp-plan.md` (this file)    | `docs/plans/`                 | active                                        | #7838          |
| `exphub-plans.md`                 | `docs/plans/`                 | planned (hub plans, indexes capability plans) | #7672          |
| `supraexp-design.md`              | `docs/architecture/solution/` | active                                        | #7838          |
| Capability document `supraexp.md` | `docs/supra/`                 | active                                        | #7672          |
| Ways `supraexp-supraway.md`       | `docs/supra/supraways/`       | active                                        | #7672          |

## Census of existing documents

| Existing document                                                                                  | Classification                            | Successor                                                                                              |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `docs/plans/supraexp-platform-plan.md`                                                             | consolidate → plans                       | this file; preserved at `archive/docs/plans/supraexp-platform-plan.md`                                 |
| `docs/plans/exphub-composed-experience-7838.md`                                                    | consolidate → plans + design record       | this file + `supraexp-design.md`; preserved at `archive/docs/plans/exphub-composed-experience-7838.md` |
| `docs/plans/UX/baseline/*`                                                                         | measurements/audits — link, do not absorb | named in design doc                                                                                    |
| `docs/supra/supraexp.md`, `docs/supra/hubs/exphub.md`, `docs/supra/supraways/supraexp-supraway.md` | capability/hub/ways — link, do not absorb | pointers repointed to this plan                                                                        |

## Consolidation plan

Census (above) → this plan first → combine prior plans (below) →
archive path-mirrored under `archive/docs/plans/` with superseded-by
markers → reference sweep (zero stale pointers, grep proof in PR) →
index pointers in skills.md, document-index, hub and capability docs.
Consolidation is mandatory; capability documents are not absorbed.

## Priorities (owner direction 2026-12-23)

1. Research first: InvHub/StockHub/screener/research surfaces before
   brokerage, goals, ads/commercial, Autopilot.
2. Generation + individual deployment: SupraExp individually
   deployable (own Docker build/entry, doors only out); one
   declaration generates doors/catalogue/client/Fluent UX/Ctrl+K/
   persona/entitlement. Frameworks/libraries wrapped once behind
   seams; manual custom code deleted where a library/generator
   covers it, justified in the PR where kept.
3. Residency convergence (SupraOne way): all SupraExp code into
   src/supra/supraexp/**. Baseline 2026-12-23, main 4c59cfc8:
   108 files resident vs 484 in src/client/. Outside-residency census
   goes down every slice, never up; research code moves first.
   Consumers through doors; old path archived only on SupraOne
   evidence (successor named, zero callers both ways,
   consumed-equivalent proven rendered).
4. SupraOps operationalization: automate building the platform as we
   work — generated census, Policy Gate derived invariants,
   related-tests PRs, nightly full suite, doc-sync, closure verifier,
   daily SupraOne duty proof naming plan deviations. A manual step
   repeated twice becomes a mechanism or is deleted.
5. Duplicates out: reuse proof before create, survivor on evidence,
   deprecate only consumed-equivalent. Existing issues that duplicate
   or polish legacy in place are re-scoped to the generated/resident
   surface or closed superseded with proof — not built as written.

## End state

SupraExp ships as its own Docker platform: one core (shell,
primitives, tokens, control plane), one contract (REST sync,
WebSocket async, signed events, MCP behind the API, A2A
server-side, AG-UI/A2UI agent-to-UI), composable products resolved
by the platform-context resolver, deployed and scaled independently
of SupraHub. Full-stack, platform-wide, permanent solutions under
the basic guidelines: SupraPod conformance, tech-stack.md, ADD.md
(AOP/OTEL, nothing hardcoded), SupraHub homes with
barrel/alias/registry and ports-only access, libraries over custom
code, v2 API/MCP/services with field-level Zod (one schema → API +
MCP), Drizzle schema as single source of truth, no deterministic
code in agents or Durable Objects, split-on-touch and move-on-touch,
deprecation in place, agent thins with every slice.

## Sequence (existing issues only, priority order)

| #   | Issue                                                                                                        | Slice                                                                                                                                             | Enables                                                                 | Status                                                                                                                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | #7838, #7788, #3835                                                                                          | Research generated core: Fluent + schema-generated sections + persona, screener first                                                             | Research surfaces generated from one declaration, resident in supraexp/ | #8205/#8211 merged 2026-12-22; Docker/Chrome proof owed, merged != working; residency slice ScreenerResultsView -> supraexp run-report/custom, census 484->483 client files, design updated same PR |
| 2   | #8257, #8258, #8259, #8272, #7972, #7945, #7946, #7947                                                       | Derived census/invariants: URL, exactly-once sections, one picker definition, doc-sync, exact coded errors, persona enforcement, Ctrl+K generated | Generation proven by census, no hand lists/pins                         | Filed native under #7672; build per plan                                                                                                                                                            |
| 3   | #6946, #7960                                                                                                 | Individual deployment: standalone SupraExp Docker platform                                                                                        | Independent deploy proof; standalone build is the residency test        | Plan written; build awaits owner go                                                                                                                                                                 |
| 4   | #7793, #7950, #7016, #7011                                                                                   | Doors/gates: remote MCP, command-registry retirement, first-attempt gate                                                                          | Consumption through doors only; first-attempt merge                     | Open                                                                                                                                                                                                |
| 5   | #6951 re-scoped, #7048/#7610, #7320, #7494, #4625, #7046/#4738, #7002-#7006, #6991-#6997, #6151/#6152, #5268 | Residency moves riding slices 1-4: src/client -> supraexp, URL/inset/Tabs/WCAG/nav contract on generated surfaces                                 | Outside-residency census 484 -> 0, research first                       | Open; legacy polished only as it moves                                                                                                                                                              |
| 6   | #4634, #5105-#5108, #4923, #4929-#4940, #4571, #6097/#4487, #6973, #3082/#3831/#3832                         | Lower: brokerage/order, Autopilot, goals, ads/commercial, agentic                                                                                 | Product breadth after research/generation/deployment                    | Wait for generated shell                                                                                                                                                                            |

Proof per slice: generated census delta (outside-residency down),
related tests green, standalone Docker build, rendered in owner's
Chrome (research Run scanned > 0, exact coded error), SupraOne
identification and doc-sync in the same PR.


Plan status (#8602): slice 8's first sub-slice moves the two security panels and their two API modules home (record: `docs/supra/supraexp.md`, Residency convergence); it does not close #8602. Next in sequence are the remaining client-seam convergences (`components/ui`, `identityDisplay`, `apiFetch`, `v2/apiClient`) and the other security screens/APIs, each moving on touch with consumers repointed in the same PR. Proof for this sub-slice is the repointed pin/contract suites in CI plus rendered Platform Admin / IAAA admin surfaces after merge; merged alone is not working proof.

Plan status, batch (#7666/#8602, PR #9090): the security
screen/API family (21 files) moved home in one batch;
`src/client` top-level census 304 -> 283. Remaining in sequence:
generate `iaaaEndpointCatalog.ts` from the capability definition
(#8116/#7925) and move it home in that slice; converge the named
client seams (`components/ui`, `identityDisplay`, `apiFetch`,
`v2/apiClient`); owner Chrome proof of Security Hub tabs after
merge. #8602 stays open until the remainder lands.

## Combined from prior plans (preserved, not lost)

- `archive/docs/plans/supraexp-platform-plan.md` — end state and
  maintenance rule carried above; sequence reprioritized 2026-12-23.
- `archive/docs/plans/exphub-composed-experience-7838.md` (#7838,
  2026-12-16/17) — measured inventory and foundation design, carried
  forward: 114 sections, 82 generated / 32 custom; reuse existing
  mechanisms before building; CTO stock-screener door contract
  (#7835); schema-renderer recommendation; coarse 3-slice shape
  (foundation, generated screener surface, persona composition);
  canonical SupraReg pickers everywhere; singularity — one home for
  everything; EquityHub structure-first. Its inventory/design detail
  remains the record in archive and in
  `docs/architecture/solution/supraexp-solution.md`; this plan owns
  priority and sequence only.

Priorities above re-order that combined work; they do not cancel it.
As discussions change priorities, this file is updated in the same PR
as the work — one plan, maintained, never a second plan in chat or
on a lane disk.

## Maintenance rule

Plan changes land here first, in the PR that changes them. Design
changes land in the design doc the same way. Capability and ways
docs update in the same PR. Anyone reading these three documents
knows how SupraExp is being built, what is done, and what is next —
without asking the lane.

## Capability list

| Capability                         | Owner             | Capability document    | Chapter status |
| ---------------------------------- | ----------------- | ---------------------- | -------------- |
| SupraExp                           | cpo-dhmp (ExpHub) | `../supra/supraexp.md` | linked         |
| SupraSku (consumed)                | BizHub/CBO        | `../supra/suprasku.md` | linked         |
| SupraTap (consumed, one data door) | CTO lane          | `../supra/supratap.md` | linked         |
| SupraReg (consumed, catalogue)     | platform          | `../supra/suprareg.md` | linked         |

## Open decisions

- RJSF/JSON Forms exit from product UX (recommendation recorded;
  owner decision pending) — generator #8116 / consumption #8157.
- Standalone deployment shape proof (#6946) before wider migration.
- EquityHub vs `?tab=stock-screener-v2` survivor: consumed-equivalent
  proof in owner Chrome decides; archive headers are claims.

## Risks and dependencies

- Docker/Chrome proof owed for #8205/#8211: merged != working.
- CTO #8244 legacy exit overlaps screener files: sequence, do not
  parallel-edit.
- CISO generator #8116 is on the generation critical path.
- Residency baseline 2026-12-23: 108 files in
  `src/supra/supraexp/` vs 484 in `src/client/`; census must converge
  down every slice, research code first.

---

#cpo-dhmp — Issue #7838

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 3 file(s) under `src/supra/supraexp/`
(hubs/exphub, seeds/index.ts). Seed definitions live in `src/supra/supraexp/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Plan dependency: EquityHub definition (#8823) — see `docs/supra/supraexp.md`.

Unique URLs generated platform-wide from nav-config one definition; census scripts/ci/unique-url-census.mjs duplicateCanonical=0 (#8823).

- Plan status: generated-client consumption merged in #8928; next step is Docker rebuild plus Chrome proof (Run scanned>0 or exact coded error) before any working claim — merged is not working.

## Surface definition sequence

The one surface definition for menus, sub-menus, tabs, sub-tabs, actions,
URLs and Ctrl+K is documented in
`docs/architecture/solution/supraexp-solution.md` (Surface definition).
Sequence: build the definition and generator, migrate the hand-authored
navigation registry onto it, then retire the hand-maintained copies on
generated-equivalence proof. Until then the registry remains hand-authored
and only the Ctrl+K and deep-link indexes are derived from it.
