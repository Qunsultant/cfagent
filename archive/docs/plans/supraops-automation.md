# SupraOps automation plan — full automation of GitOps and CI/CD

Owner direction 2026-12-21. Capability: SupraOps
(docs/agents/supraops/). Architecture: docs/architecture/domains/cicd/.

## Existing issues brought under SupraOps (no new programme)

Enrollment/queue: #7447, #7725, #7938, #7942. Stacked PRs: #5176.
GitOps core: #7061, #6578, #6409 (reconcile to one parent), #7724.
Process rules: #4073, #4089, #4079, #4052, #4087, #4081, #4083.
CI selection: #7748. Anti-work-loss: #3437.

## Gaps (new sub-issues under SupraOps parent)

1. Baseline/pin re-derivation when main moves.
2. Completion-report (§15) drafting from merged PR.
3. Superseded close after replacement merges, with proof.
4. Known-class red-CI auto-fix (stale baseline, census doc, barrel import).
5. Daily-duty evidence collection automation.
6. Trusted-enrollment diagnosis (why green PRs were not enrolled).

## Sequence

Enrollment first, windows, stacked-PR rule, process rules, CI
selection, then gap fills. Each reuses watchdog/auto-merge
machinery; no new system. #CDO-mha7

## Root reorganization (#8667/#8698)

Scripts first (#8669/#8682), then root folders/files (#8698):
allowlist + named residuals in `config/root-layout.json`, check (t)
ratchet, generated mirrored contract. Residual sequence:
changelog.d/e2e real-git renames, tmp + default-discovery tool
configs via workflow GUI under CTO #8516.
Generation pipeline (#8163/#8645): one gen:all/gen:check
generator set, required build fails on drift; explicit ci.yml
step via web-UI packet on #8645.
EOL-normalizing drift compare landed #8737 (CRLF checkout safe).

## Docker npm install resilience (#8735)

One install pattern both Dockerfiles/stages: BuildKit npm cache
mount (locked sharing), prefer-offline, fetch retries/timeout,
bounded install retry from cache. CISO #8548/#8549 Docker CI gate
consumed when its workflow install lands; no parallel gate.
Retry loop runs directly in the RUN shell (no inner `sh -c`,
no escaped dollars) after the #8738 syntax regression.
