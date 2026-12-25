# SupraOps — build, verify, deliver, release, operate, automate

SupraOps is the delivery-automation capability (owner direction
2026-12-21): build, release, deployment and delivery defined in one
home, with sub-capabilities per section. Owner: CTO lane (ADD.md
CI/CD and technical controls). Stewardship: TekHub. Base: SupraPod.
COO owns service readiness outcomes.

Sections (one document each; existing gitops.md content moves here
in slices, gap automation is new content defined per section):

- build.md — CI, affected-test selection, tiered verify, fast gates
- verify.md — Policy Gate, census pins, closure verification, anti-work-loss
- deliver.md — GitOps: enrollment, merge queue, windows, stacked-PR rule
- release.md — versioning, changelog, deploy, rollback
- operate.md — watchdog/sweep, alarm filing, daily duty, platform register
- automate.md — manual-work elimination backlog and gap fills

Architecture (components, relationships, workings):
docs/architecture/domains/cicd/. Plan: docs/plans/supraops-plan.md.
Process index references this folder once. #CDO-mha7

Optimization ways: `docs/supra/supraway.md`
(suprahub-SW-24…suprahub-SW-31). Solution:
`docs/architecture/solution/supraops-solution.md`.
Listed only from `docs/index.md`. #CISO-bhdm
