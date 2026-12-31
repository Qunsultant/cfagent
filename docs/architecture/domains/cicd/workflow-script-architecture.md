# CI/CD Workflow & Script Architecture — Target Structure (#8758)

Promoted into the repo 2026-12-26 (slice 1, Markdown tracked on
GitHub; no PDF). CI/CD is its own architecture domain: this
document and [`machinery-reference.md`](machinery-reference.md)
are the single home; `docs/architecture/domains/infrastructure/cicd.md`
is deprecated/archived, no duplicate. Slice 1 (pr_closure package
+ thin pr-closed.yml + machinery-reference move) lands first;
slices 2-5 follow the delivery split below.

PR closure process — one home: [`docs/supra/supraops/verify.md`](../../../supra/supraops/verify.md). This document does not restate it.

## Principles
- Modularized: one responsibility per module, ≤300 lines target, hard review above 400.
- Externalized: policy/thresholds/paths in `config/ci/*.json`, never literals in code/YAML.
- Parameterized: every entrypoint takes typed args/env (PR, successor, base, window, target); no hard-coded PR/branch/lane.
- YAML = trigger, permissions, concurrency, env wiring, one entrypoint call. No decision logic, no embedded `${{ }}` beyond env passing.
- Bash = process glue only; JSON/data logic in typed Python/TypeScript. No Bash JSON assembly.
- Behavior-identical per PR; replay fixtures prove verdicts unchanged.

## Current census (2026-12-26)
- 12 active workflows, 3,757 YAML lines, 354 embedded expressions.
- 83 script files, 23,768 lines. Largest: policy_gate.py 2,646; verify_pr_closure.py 1,261; watchdog.yml 1,052; deploy.yml 793; superseded_proof_bundle.sh 780; ci.yml 685; governance-scorecard.mjs 658; wcag-audit.mjs 656; superseded_classify.py 538.

## Target tree
```
.github/workflows/            # thin: trigger+permissions+env+entrypoint only
  ci.yml  deploy.yml  watchdog.yml  pr-closed.yml  policy-gate.yml
  auto-merge-trusted.yml  auto-ready-drafts.yml  conflict-label-workflow.yml
  codeql.yml  gitleaks.yml  cobit-scorecard.yml  supraops-qa.yml

config/ci/                    # externalized policy, schema-validated
  policy-gate.json  pr-closure.json  watchdog.json  deploy.json
  enrollment.json  quality-gates.json

scripts/ci/
  pr_closure/   parsers.py proof.py disposition.py diff.py bundle.py classify.py __main__.py
  policy_gate/  checks/ (one module per check a–t) registry.py __main__.py
  watchdog/     targets/ (run-failures, stale, security, audit, closed-pr, deletion) __main__.py
  enrollment/   verdict.mjs queue.mjs auto-merge.mjs __main__.mjs
  selection/    affected-tests.mjs lint-changed.mjs playwright-routes.mjs
  reporting/    vitest-summary.mjs coverage.mjs release-notes.mjs changelog.mjs
  deploy/       worker.mjs secrets.mjs live-proof.mjs
  shared/       gh.mjs git.mjs config.mjs logging.mjs   # one way, reused everywhere
scripts/qa/       smoke/ wcag/ parity/ tokens/          # split >300-line audits
scripts/metrics/  scorecard/ startup/
scripts/generate/ operations/ ctrlk/                    # generated output marked, drift-gated
scripts/docker/   entrypoint modules
tests/ci/         mirrored per package, replay fixtures for verdicts
```

## Delivery (owner-approved split)
1. pr_closure package + thin pr-closed.yml
2. watchdog targets + thin watchdog.yml — landed (#8758 slice 2): `scripts/ci/watchdog/`, `config/ci/watchdog.json`, replay fixtures `tests/ci/watchdog/`
3. ci selection/reporting + policy_gate checks
4. deploy package + thin deploy.yml
5. remaining workflows/scripts (qa, metrics, generate, docker, scaffold)
Each: local checks fully first, behavior-identical fixtures, enroll on green.

## Documentation register (full name, full path)
Updated in the slice PR that touches its subject; not all documents every PR.
- Repository agent pointer file — `AGENTS.md`
- Git operations process — `docs/agents/gitops.md`
- Engineering process — `docs/agents/engineering-process.md`
- Agent process index — `docs/agents/process-index.md`
- Operations process index — `docs/operations/process-index.md`
- SupraOps capability document — `docs/supra/supraops.md`
- SupraOps solution architecture — `docs/architecture/solution/supraops-solution.md`
- CI/CD domain overview — `docs/architecture/domains/cicd/README.md`
- CI/CD domain index — `docs/architecture/domains/cicd/index.md`
- GitHub platform policies — `docs/architecture/domains/cicd/github-platform-policies.md`
- Selective testing strategy — `docs/architecture/domains/cicd/selective-testing-strategy.md`
- Workflow/script architecture (this document, promoted) — `docs/architecture/domains/cicd/workflow-script-architecture.md`
- Documentation synchronization map — `config/doc-sync-map.json`
- Changelog fragment per slice — `changelog.d/8758-<slice>.md`

Owner ruling 2026-12-26: CI/CD is its own domain, not infrastructure.
`docs/architecture/domains/infrastructure/cicd.md` machinery reference moves
into `docs/architecture/domains/cicd/`; infrastructure copy deprecated/archived.
Markdown on GitHub is the tracked form; no PDF.
