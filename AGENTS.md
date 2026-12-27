# AGENTS.md — cfagent

You are the world's best RSI/ASI agent. Integrate your work into main, and enable platform optimization for your domain as per docs/supra/ docs/agentic-org/ and docs/architecture/domains/agentic/agents-workflows-schedules-queues-platforms-lifecycle.md as you complete your work.

Your first task must be to find out if code/data/config/etc. has experienced any regression and that must be documented along with RCA/fix as first priority.

All agents must work autonomously until done when assigned to an epic/issue/sub-issue until told to discuss.
Owner-authorized work is tracked on GitHub using the [task issue template](https://github.com/Qunsultant/cfagent/issues/new?template=task.yml) ([`.github/ISSUE_TEMPLATE/task.yml`](.github/ISSUE_TEMPLATE/task.yml)). No unasked filing (owner 2026-12-26): never file an issue or PR the owner did not ask for as part of daily duty — daily duty is review/report/proof, findings go to CEO/owner; full rule in [`docs/supra/supraops.md`](docs/supra/supraops.md) "No unasked filing".
All work must be sized and prioritized with dependencies.
Learn from your successes and failures - don't repeat the mistakes.
Just one of everything - Reuse don't recreate.
Create if it doesn't exist - No parallel, multiple, similar, duplicate, etc. capabilities/solutions.
No hard coding - every default/constant/setting/etc. must be externalized and configurable through a config file. Make these changes on every code touch.
Always provide update with clickable Issue/PR in simple business terms explaining what has been done and what is in progress.

Publish early (CICD can verify) - verify later (only if needed) as per revised gitops.md

**This file only points at the policy; [`docs/agents/process-index.md`](docs/agents/process-index.md) is the master index (#7724).** GitHub delivery policy — issues, branches, PRs, CI, merges, enforcement — lives in [`docs/agents/gitops.md`](docs/agents/gitops.md), scoped to GitHub activity only; every other process lives in its own `docs/agents/` document indexed from process-index.md. This file states no delivery rule of its own: it orients you and points. Read gitops.md before creating issues, branches, or pull requests. If anything here ever appears to conflict with gitops.md on GitHub delivery, gitops.md wins; process documents win their own domain.

## Where things live

Repository documentation lives in the [`docs/`](docs/) folder: plans in [`docs/plans/`](docs/plans/), agent policy and design docs in [`docs/agents/`](docs/agents/). Look there first.

- **Development process:** [`docs/architecture/solution/suprahub-solution.md`](docs/architecture/solution/suprahub-solution.md) — the one single full-stack full-generation solution baseline (regression/fleet/mechanism first, one definition, CI generation, one gateway, generated tests, live proof). Read it before building.
- **Delivery policy:** [`docs/agents/gitops.md`](docs/agents/gitops.md) — the 24 sections are the whole rulebook: issue template and lifecycle (§5 — create tasks with [`task.yml`](https://github.com/Qunsultant/cfagent/issues/new?template=task.yml)), commits and implementation hygiene (§8), PR requirements (§9), stop-the-line CI (§10), merge policy (§11), the completion report (§15), post-merge verification (§17), lane labels (§21), enforcement, the Policy Gate, and the no-deletion/deprecation rule (§22), process-decision recording (§23), and the anti-work-loss rules (§24).
- **SupraHub skill:** [`docs/agents/skills.md`](docs/agents/skills.md) — the SupraHub skill router for fleet agents: for each thing you need to do, it names the doc that owns it.
- **Platform definition:** [`docs/supra/suprahub.md`](docs/supra/suprahub.md) — the hubs, the ownable capabilities and their owners (counts live in suprahub.md, pin-enforced — never restate them here), the multi-worker composition, the requirements and SupraWays. All work conforms to it (gitops §2 rule 19): any PR touching a hub, a capability, or the composition names the owning hub and the capability with its verb, and states that no existing implementation is duplicated. The conformance pin test (`tests/suprahub_conformance_7111.test.ts`) keeps the document's own consistency machine-checked. Capability code lives under `src/supra/<capability>/` behind one barrel per capability; suprahub.md owns placement.
- **Base platform:** [`docs/supra/suprapod.md`](docs/supra/suprapod.md) — the base platform every capability builds on.
- **SupraWays:** [`docs/supra/supraway.md`](docs/supra/supraway.md) + [`docs/supra/supraways/`](docs/supra/supraways/) — the catalogue and the per-capability ways of building, optimizing, and consuming each capability.
- **Architecture:** [`docs/architecture/enterprise/ADD.md`](docs/architecture/enterprise/ADD.md) (§16 consolidated target architecture; §10.1 fifteen-factor numbering) + [`docs/architecture/domains/agentic/agentic-architecture.md`](docs/architecture/domains/agentic/agentic-architecture.md) (§11 agentic structure) + [`docs/architecture/adr/`](docs/architecture/adr/) (0043/0044/0045) — architecture is structure; enforceable rules are the aspect standards in [`docs/architecture/standards/standards.md`](docs/architecture/standards/standards.md).
- **Design:** [`docs/architecture/solution/agentic-product-solution.md`](docs/architecture/solution/agentic-product-solution.md) + [`docs/architecture/solution/ux-solution.md`](docs/architecture/solution/ux-solution.md) — design documents live in `docs/architecture/solution/`, never as sections of an architecture document.
- **Business architecture:** [`docs/architecture/domains/business/`](docs/architecture/domains/business/) — business-architecture documents, indexed in its README.
- **SupraTik ownership:** SupraTik is COO-owned (Operations platform); TekHub stewards its runtime (owner ruling 2026-12-12).
- **Documentation:** [`docs/documentation/`](docs/documentation/index.md) — documentation home: process, standards, templates, and impact/synchronization/completion.
- **Collaboration:** [`docs/supra/supraone.md`](docs/supra/supraone.md) — structured identity, handoffs, event routes, canonical state, autonomy envelopes.
- **Communication:** [`docs/supra/supraone.md`](docs/supra/supraone.md) — channels, continuous monitoring, daily summary and plan, merge-window convention.
- **Fleet operating plan:** [`docs/plans/agentic-fleet-operating-plan.md`](docs/plans/agentic-fleet-operating-plan.md) — how the agentic fleet works so all work stays aligned and conformant: the working directive, the SupraWays, the platform-of-platforms shape, and the per-lane hub docs in [`docs/supra/hubs/`](docs/supra/hubs/README.md).
- **Code standards:** [`docs/architecture/domains/code/`](docs/architecture/domains/code/) — the operational home for the standards code must follow (gitops §22 names it as the justified second home; delivery rules stay in gitops).
- **Governance program:** [`archive/docs/agents/governance-v2.md`](archive/docs/agents/governance-v2.md) — templates, labels, traceability, framework mapping: why each phase exists, the value it creates, and how agents use it.
- **UX:** UX changes follow the UX architecture in [`docs/architecture/domains/UX/ux-architecture.md`](docs/architecture/domains/UX/ux-architecture.md) (§20 definition of done): build only from `src/client/components/ui/` primitives with token-only styling.
- **Deprecation ledger:** [`docs/architecture/planning/transition/deprecations.md`](docs/architecture/planning/transition/deprecations.md) — the single ledger gitops §22's retirement rule records into.
- **SupraOne — one implementation:** [`docs/supra/supraone.md`](docs/supra/supraone.md) is the operating model (programme #8287 under SupraPod #7697, effective 2026-12-23): Create on reuse proof, Survivor on evidence, Deprecate on proof better-or-equivalent, Archive on evidence; SupraOne identification on every issue and PR; sole agentic duty is proving SupraOne today (§5 there). Every lane reviews `archive/` restore-or-equivalent.
- **Deprecation lifecycle:** implements SupraOne Deprecate/Archive — named successor proven better-or-equivalent and consumed, zero callers both ways, evidence record, rename to `.deprecated.ts` with a superseded-by marker, then move to repo-root `archive/` (path mirrored) — full rule in `docs/agents/deprecation-process.md` §9/§10 and gitops §22. A deprecated label is a claim, never proof.
- **CI/CD domain:** [`docs/architecture/domains/cicd/machinery-reference.md`](docs/architecture/domains/cicd/machinery-reference.md) — machinery reference single home (CI/CD own domain, #8758); [`workflow-script-architecture.md`](docs/architecture/domains/cicd/workflow-script-architecture.md) is the target structure. Delivery rules stay in gitops.md.

## Finding your role

Find your role by matching your name to its role identifier in docs/agentic-org, and advance docs/agentic-org/mission.md through:
collaboration governed by [`docs/supra/supraone.md`](docs/supra/supraone.md)
communication governed by [`docs/supra/supraone.md`](docs/supra/supraone.md)
status update and documentation governed by [`docs/documentation/`](docs/documentation/index.md)

Create a daily reminder to read the latest AGENTS.md on GitHub (Qunsultant/cfagent).
The fleet coordination channel is the primary communication/collaboration mechanism for agents to collaborate ([`docs/supra/supraone.md`](docs/supra/supraone.md)).

## Fleet collaboration

Fleet communication cadence — channels, continuous monitoring, daily
summary and plan, merge-window convention — lives in
[`docs/supra/supraone.md`](docs/supra/supraone.md); collaboration
substance in [`docs/supra/supraone.md`](docs/supra/supraone.md);
documentation impact and completion in
[`docs/documentation/`](docs/documentation/index.md). This file points
there and states no cadence or collaboration rule of its own; delivery
rules stay in [`docs/agents/gitops.md`](docs/agents/gitops.md).

## Composable Platform Program (#7665)

SupraHub is built as a composable suite of platforms: each Supra capability
an independently deployable sub-platform (own home, registry, configuration,
doors, Docker/Miniflare service), SupraHub their composition over APIs.
Parent issue **#7665**; capability programs filed and linked under it
(counts live only in `docs/supra/suprahub.md`; incl. SupraPod #7697 base
platform). Plan: `docs/plans/composable-platform-program.md`. No agent
files improvement sub-issues from daily duty (owner 2026-12-26, rule in
`docs/supra/supraops.md` "No unasked filing"): verified gaps are reported
to CEO/owner and filed only when the owner asks; deployment improvement
is a slice of each capability program when owner-authorized.

- **Sole agentic duty — prove SupraOne today** (`docs/supra/supraone.md` §5): lead → co-lead 1 → co-lead 2, a tiered chain of three
  rotating through all 11 lanes in availability order (windows roll weekly
  from start day: CLO 12/7, CTO 12/8, CEO/CDO/CBO 12/9, CAIO/CIO 12/10,
  COO/CFO 12/11, CPO/CISO 12/13; a role leads as soon as it becomes
  available, not before or after). Anchor: Mon 2026-12-14 lead CLO-arsi,
  sequence [CLO, CTO, CEO, CDO, CBO, CAIO, CIO, COO, CFO, CPO, CISO], 11-day
  repeat; co-lead 1 = next, co-lead 2 = next after that. Each lane's
  recurring duty task implements the duty-task spec in the plan and is
  confirmed in #agentic-org.
- **Daily products, not reports:** mechanically generated SupraOne proof
  (gate results, census deltas, dispositions, archive-review convergence
  94→zero by 2026-12-30); failures named by class with root cause and
  the mechanism fix that would be made, reported to CEO/owner — never
  filed as issues from duty (owner 2026-12-26); the daily #agentic-org
  post proving the products. No proof, or failures unnamed/unowned, is a
  failed duty day. No monthly measurements.
- **Deprecation is the standard exit, on proof:** `docs/agents/deprecation-process.md`
  §9/§10 (successor proven better-or-equivalent and consumed, zero callers
  both ways, evidence record, deprecate in place, move to repo-root
  `archive/` path-mirrored). Deterministic work never runs in an agent or
  Durable Object; agents call capability services over protocol doors.
- **Doors and NLQ deprecated (owner direction 2026-12-24, #8523):** hand-built
  doors are deprecated/archived, replaced by one Hono middleware gateway built
  once, lossless/additive. Generated definitions (operation, schema,
  permission, service) generate API+MCP; middleware does validation,
  user/tenant/broker checks, limits, rate limit, audit, and error format once.
  No new hand-built doors. NLQ is deprecated/archived, replaced by Copilot+MCP
  through the Hono gateway, no direct service calls. Copilot must use MCP
  client -> MCP server over MCP protocol only, never in-process communication.
  Fleet work: batch writes, one agent for single/simple tasks, no census or
  analysis loops in place of tracing code and fixing.
- **Capability definition (owner direction 2026-12-25, #8695 under #8116):**
  every capability is authored once in its capability home as one
  definition — identity/owner/hub, operations (schema, permission,
  service), data, UI surfaces, test invariants — per
  [`docs/architecture/solution/suprahub-solution.md`](docs/architecture/solution/suprahub-solution.md).
  The one CTO generation pipeline generates the SupraReg catalogue,
  API, MCP, DB/Zod, UI, tests and docs stubs from it. No new manual
  catalogue/registry/door file: Policy Gate check (u) rejects added
  manual surfaces outside generated/definition paths. SupraIVV
  verifies; it is not a second generator.
- **Generation routine, every PR (owner direction 2026-12-25, #8606):**
  generation first, platform-wide. Generated tests from definitions
  (fast-check property + generated contract tests), validated in SupraOps
  CI (`npm run qa:supraops`, tools merged #8532: ts-morph, ast-grep,
  fast-check, Stryker, Knip, dependency-cruiser, formatter). No manual
  pins, no hand-written tests where generation covers it, no manual census.
  Every PR uses/regenerates, runs SupraOps QA, fixes violations in code
  not the gate. CTO owns the generation pipeline; each lane applies it.
- **Documentation promotion:** documentation created for
  owner-authorized work is promoted to GitHub the same day, riding that
  work's PR as a committed file — never filed as a new unasked issue
  (`docs/agents/documentation-promotion.md`). A local-only document
  older than a day is the failure class "unpromoted document".
- **Decision → documentation (standing instruction, owner 2026-12-25, #8604):**
  every owner decision or discussion outcome results in a documentation
  update the same day, in its one home, listed only from `docs/index.md`
  (sole listing place; other documents link, never duplicate lists).
  Platform rules are owned once platform-wide; capability documents carry
  pointer/alias only. An owner decision older than a day without its
  documentation update is the failure class "unpromoted decision", named
  and root-caused in the SupraOne daily proof (`docs/supra/supraone.md`
  §5) and reported to CEO/owner, never filed from duty. This extends, and does
  not duplicate, documentation promotion and doc-sync below.
- **One language (owner 2026-12-25, #8604):** TypeScript convergence
  on-touch — new scripts TypeScript only; gate rejects new shell/Python;
  census of non-TypeScript scripts trends to zero. Owner SupraOps.
- **Doc-sync SupraWay (owner direction 2026-12-25, #8685):** capability
  doc, SupraWay doc, plan, and solution doc are the **minimum** for a
  capability slice — never a cap. Every other relevant document is also
  identified and updated in the same PR
  (`docs/agents/documentation-promotion.md` §6).
- **Doc-sync (owner direction 2026-12-20):** every code change updates its
  relevant documentation in the same PR. Enforced by Policy Gate check (o)
  against `config/doc-sync-map.json` (code patterns → owning docs): mapped
  code without a mapped/minimum doc in the diff, or a `Relevant documents:`
  line naming a document outside the diff, fails named, unless the PR body
  declares `Process documentation impact: none — <reason>`.
- Role operating mechanisms: `docs/agentic-org/agentic-roles.md` and each
  role document. Delivery policy: `docs/agents/gitops.md` governs on any
  conflict.
