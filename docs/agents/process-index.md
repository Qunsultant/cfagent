# Process Index — master index of agent process documentation

> Owner: SupraPod (base platform), #7724. This index points to `gitops.md` and every process document in `docs/agents/`.
> `gitops.md` is scoped to GitHub activity only and wins GitHub-delivery conflicts; each process document wins its own domain.
> SupraOne — one implementation, the operating model every process below implements — is defined in [`../supra/supraone.md`](../supra/supraone.md) (programme #8287 under SupraPod #7697); SupraOne identification is required on every issue and PR from 2026-12-23, and proving SupraOne today is the sole agentic duty (operating plan). Ownership, contribution, scored merge priority, independent slices, and no noop/no manual step are defined in supraone.md section 1A; Policy Gate check (am) and the SupraOps QA noop-manual census enforce the last rule mechanically. Duty roster schedule anchor, order, and dated lead/co-lead table are in supraone.md section 5 generated from config/ci/duty-roster.json; duty process is in roles-and-review.md.
> No document stays in `docs/agents/` unless it is a process definition. A process defined inline in gitops, an unindexed process document, or a non-process document in `docs/agents/` is a daily-governance failure class (see `governance-checklist.md`).
- [`fleet-memory-consolidation.md`](fleet-memory-consolidation.md) — temporary working document: fleet goal, platform model, and work discipline seeded from lane memory; every lane updates it from its `MEMORY.md`, then it is combined into the owning process documents above and removed.
- [`fleet-memory/cio-aimp.md`](fleet-memory/cio-aimp.md) — temporary per-lane input to the fleet memory consolidation: CIO lane role, decisions, lessons and mistakes seeded from its `MEMORY.md`; folded into the owning process documents and removed with the consolidation document.
- [`fleet-memory/clo-arsi.md`](fleet-memory/clo-arsi.md) — temporary per-lane input to the fleet memory consolidation: CLO-arsi lane role, daily process, platform rulings and lessons seeded from its `MEMORY.md`; folded into the owning process documents and removed with the consolidation document.
- [`fleet-memory/cto-mbshr.md`](fleet-memory/cto-mbshr.md) — temporary per-lane input to the fleet memory consolidation: CTO-mbshr lane role, programmes, boundaries and lessons seeded from its `MEMORY.md`; folded into the owning process documents and removed with the consolidation document.

## Local deployment

- Pristine local reset (#8407): `scripts/docker/reset-pristine.ps1` (Windows) / `scripts/docker/reset-pristine.sh` — anyone deploying locally runs one command from any directory (repo root resolved from the script path) to remove containers+volumes, pull latest main, rebuild, and wait for health. Migrations are CDO Drizzle Kit only on the fresh database; no legacy adoption or convergence.

## GitHub delivery

- [`gitops.md`](gitops.md) — GitHub activity only: issues, branches, PRs, CI, merge queue, releases, lane labels, Policy Gate enforcement. Non-GitHub sections are pointers to their process documents below.
- Pre-merge review gate process + native Merge when ready (protectmain approval + required green + merge queue; custom enqueue retired/archived, queue.mjs label/summary only) + generated 162-criteria approval table: [`../supra/supraops/verify.md`](../supra/supraops/verify.md) "Pre-merge review gate" (one home, pointer only).

## Process documents

- [`agent-execution-checklist.md`](agent-execution-checklist.md) — agent execution checklist.
- [`anti-work-loss.md`](anti-work-loss.md) — anti work loss.
- [`../architecture/domains/cicd/machinery-reference.md`](../architecture/domains/cicd/machinery-reference.md) — CI/CD machinery reference (single home, #8758); target architecture [`workflow-script-architecture.md`](../architecture/domains/cicd/workflow-script-architecture.md).
- [`authorization-and-external-actions.md`](authorization-and-external-actions.md) — authorization and external actions.
- [`docs/supra/supraone.md`](../supra/supraone.md) — collaboration and exceptions (claiming, parallel streams, exception record); collaboration substance lives in [`../collaboration/`](../supra/supraone.md), communication cadence in [`../communication/`](../supra/supraone.md), documentation impact in [`../documentation/impact-and-synchronization.md`](../documentation/impact-and-synchronization.md).
- [`deprecation-process.md`](deprecation-process.md) — deprecation process.
- [`roles-and-review.md`](roles-and-review.md) — owner, builder, collaborator, approver roles; automatic proof first, manual-approval gate OFF; duty-roster approval where a manual approval is required; code-owner approval rules (one home).
- [`documentation-promotion.md`](documentation-promotion.md) — documentation promotion.
- [`engineering-process.md`](engineering-process.md) — engineering process: TDD, reuse, derived invariants and generated census over hand-maintained lists (legacy pins being retired, issue 8168), framework vs product vs capability.
- [`fleet-memory-consolidation-review-plan.md`](fleet-memory-consolidation-review-plan.md) — temporary review/combine plan for the fleet memory consolidation working document; removed with it in the combine PR.
- [`governance-checklist.md`](governance-checklist.md) — governance checklist.
- [`../architecture/cicd/github-platform-policies.md`](../architecture/cicd/github-platform-policies.md) — GitHub platform policies register: every GitHub-side policy the repo depends on, verified daily (governance row 13).
- [`process-decisions.md`](process-decisions.md) — process decisions.
- [`regression-discipline.md`](regression-discipline.md) — regression discipline.
- [`repository-reconnaissance.md`](repository-reconnaissance.md) — repository reconnaissance.
- [`skills.md`](skills.md) — skills.
- [`suprahub-development-process.md`](../architecture/solution/suprahub-solution.md) — the one single full-stack full-generation baseline standard (owner direction 2026-12-26, #8773; moved from docs/agents/, originally #8757).

## Classification of former docs/agents documents (#7724)

| Document | Proper home | Reason |
|---|---|---|
| cloudflare.md | docs/technology/ | technology reference, not process |
| adaptive-RSI.md, agentic-RSI.md, agentic-transformation.md | docs/architecture/agentic/ | RSI architecture |
| agentic-architecture.md | docs/architecture/agentic/ | architecture |
| anti-work-loss.md | docs/agents/ (stays) | process definition, indexed |
| copilot-broker-capability.md | docs/architecture/product/ | Stock Copilot product document |
| tech-standards.md | docs/technology/ | technology standards |
| workflow-runs.md | docs/architecture/product/ | product workflow record |
| agentic-fleet-operating-plan.md | docs/plans/ | fleet operating plan (priorities/sequence) |
| supraone.md | docs/supra/ | communication, collaboration, coordination |
| governance-v2.md | merged into governance-checklist.md, original archived | consolidation |
| gitops-checklist.md | merged into governance-checklist.md, original archived | consolidation |
| rca-aapl-bracket-order-3812.md | docs/architecture/survey/application/ | incident survey |
| options-report-inventory.md | docs/architecture/product/ | product inventory |
| product-architecture.md | docs/architecture/product/ | product architecture |
| think-conformance.md, think-roles-decision.md | docs/architecture/agentic/ | architecture decisions |
| skills.md | docs/agents/ (stays) | process router |

## Rules

- One process, one document, defined once, indexed here, never duplicated.
- New process: create its document in `docs/agents/`, add its index line in the same PR.
- Documentation created is promoted to GitHub the same day (`documentation-promotion.md`).
- Daily governance runs `governance-checklist.md` within existing token quota; no additional expenditure.


Documentation process: [document-index.md](document-index.md) and [docs/documentation/](../documentation/index.md) (#8003). #CISO-bhdm

Legacy batch #8142 (2026-12-23): canonical-home cutover of the final 20 deprecated-in-src files (import rewires only in this capability's surfaces; bodies unchanged, deprecated copies archived path-mirrored, pin 20 -> 0).

Conformance gates (SupraOps QA run-all): dependency-cruiser,
knip, jscpd, syncpack, ast-grep run automatically on every PR
(#8163); solution docs/architecture/solution/supraops-solution.md.
