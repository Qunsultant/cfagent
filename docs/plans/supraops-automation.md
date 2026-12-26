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
configs via workflow GUI under CTO #8516. Residuals finish (#8708): eslint/playwright/drizzle-sechub configs in `config/` with explicit callers, workflow templates in `config/workflows/`, strays archived; remaining residuals only `changelog.d/` + `e2e/` baseline PNGs (real-git rename) and `.gitleaks.toml` + `drizzle.config.ts` (workflow default-discovery, GUI edit CTO #8516).
