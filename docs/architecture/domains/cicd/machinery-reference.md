# CI/CD machinery reference

Double-archive retirement on #8936: 20 `archive/archive/**` copies deleted, single-archive homes retained, census successorLess 575 to 519.

SupraOps QA format step: `scripts/supraops/format-check.mjs` runs Prettier `--check` on changed code/config files, applying `config/prettierignore` mechanically. A pre-existing unformatted file touched only for a small defect fix is listed in `config/prettierignore` with its reason (#8682, #8698, #8954) instead of forcing a whole-file reformat that buries the fix and re-adds legacy lines as added lines for trusted Policy Gate checks; the entry is removed in the slice that reformats that file.

Client-graph gate (#8912): required `client-graph` full-verification step runs `tests/client_graph_no_node_8328.test.ts`, reading client import allow/block lists from `clientImports` in `config/full-verification.json` (block wins, `@supra/*` default-deny; add/remove entries config-only, no code change).

**Companion to [`gitops.md`](../../../agents/gitops.md).** gitops.md is the rulebook — what
must happen before, during, and after a merge. This document is the machinery
reference — which workflows implement those rules, what parameters drive them,
and how to change or roll back each piece. Where the two disagree, gitops.md
wins on policy; this document wins on machinery facts (and the census pin,
`tests/cicd_docs_census.test.ts`, fails CI when this document's facts drift
from the files on disk).

**Issue:** #7712 (parameterized delivery machinery, under SupraPod program
#7697). **Last verified:** 2026-12-26 (#8758 slice 1: moved to the CI/CD domain single home; pr-closed.yml thinned to trigger + entrypoint, logic in `scripts/ci/pr_closure/`, policy in `config/ci/pr-closure.json`).

## Purpose

Delivery machinery is parameterized end to end: behavior that used to be
hard-coded in workflow YAML (above all the merge method) lives in config
files under `config/`, read from the default branch so a PR cannot widen its
own eligibility. One config value decides the merge method; one config file
defines every watchdog target; 13 workflow files carry the whole pipeline.
This document records that machinery so a change to any of it starts here,
not from reading 13 YAML files.

## PR-closure package (#8758 slice 1)

`pr-closed.yml` is thin: trigger, permissions, concurrency, env wiring, one entrypoint call per job. Decision logic lives in `scripts/ci/pr_closure/` (parsers, proof, disposition, diff, bundle, classify, workflow jobs; each module within the config module-line bound), shared one-way helpers in `scripts/ci/shared/`, policy in `config/ci/pr-closure.json`. No Bash JSON assembly remains in the closure path; replay fixtures in `tests/ci/pr_closure/` prove verdicts unchanged. Bundle determinism (#8843): trees/blobs/content read from local git first (API fallback, full-SHA refs only, blob cache), `gh` reads retry transient rate limits per `gh_retry_delays_seconds` in `config/ci/pr-closure.json` (writes never retry), and watchdog alerts name the exact proof failure reason. Closure-proof determinism (#8843): the generated-source proof compares generator blobs at `old_head_sha`/`old_base_sha` (a generated-only watchdog leg reads change-dict paths, never crashes), duplicate conflicting absorption/old-delta/generated records fail closed named instead of last-wins shadowing (identical duplicates pass), and the bundle builder emits canonical order with an order-insensitive `bundle_hash`, so successor-order permutation cannot change the verdict or hash. Target architecture: [`workflow-script-architecture.md`](workflow-script-architecture.md).

Mechanism completion (#8843) is defined once in [`docs/supra/supraops/verify.md`](../../../supra/supraops/verify.md) (Mechanism completion section); this reference points there and does not restate it.

## Workflow census

Every file in `.github/workflows/`, plus retired files kept for the record.
The pin test parses this table: the first column is the file path, `Status`
is `active` or `retired`, active rows must match `.github/workflows/*.yml`
on disk exactly, and retired rows must match the `*.deprecated` files in
`.github/workflows/` plus everything under `archive/workflows/` and
`archive/.github/workflows/` (path-mirrored archive home, owner direction
2026-12-30: truly deprecated workflows with a live successor archive there;
successor-less deprecated files stay in place until a successor is proven).

| File                                                             | Workflow name                              | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Triggers                                                                                                               | Required check                                         | Owning lane                                 | Status  |
| ---------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------- | ------- |
| `.github/workflows/ci.yml`                                       | Continuous Integration & Test Verification | Quality way suprahub-SW-21 / affected-test CI (#7748): capability test suites mirror source homes (`tests/supra/<capability>/` ↔ `src/supra/<capability>/`, migrating on touch); dependency review, env load + tree-dedup + diff classification, fast gates always, affected behavior tests in Fast gates (selection via scripts/ci/selection/affected-tests.mjs, depth-bounded by `affectedTestMaxDepth` in config/ci/quality-gates.json, no full-suite fallback, pin tests excluded — #8168), Playwright + coverage advisory only (aggregator never blocks on playwright-gate failure/cancellation, #8168; Playwright route universe generated from the one nav catalogue, nightly all configured routes, PR related + critical smoke, params in config/ci/quality-gates.json ci.playwright), aggregator; nightly schedule + dispatch always full suite                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | pull_request, merge_group, workflow_dispatch, schedule (nightly full)                                                  | Load Active Environment; Test & Build (Node 22) [PROD] | Fleet delivery machinery (TekHub-stewarded) | active  |
| `.github/workflows/policy-gate.yml`                              | Policy Gate                                | gitops policy as code: linked issue, lane label, hashtag, changelog, §9 lines; evaluator runs from trusted main (#2556)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | pull_request, merge_group                                                                                              | Policy Gate                                            | Fleet delivery machinery (TekHub-stewarded) | active  |
| `.github/workflows/codeql.yml`                                   | CodeQL                                     | SAST gate (javascript-typescript), docs-only fast path, weekly full scan                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | pull_request, merge_group, workflow_dispatch, schedule (Mon 06:17 UTC)                                                 | Analyze (javascript-typescript)                        | CISO (SecHub) interest; fleet-shared gate   | active  |
| `.github/workflows/gitleaks.yml`                                 | Secret Scanning                            | Secret-scan gate (diff scan) + nightly full-history backstop                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | pull_request, merge_group, schedule (daily 04:23 UTC), workflow_dispatch                                               | Gitleaks secret scan                                   | CISO (SecHub) interest; fleet-shared gate   | active  |
| `.github/workflows/auto-merge-trusted.yml`                       | Auto-merge trusted PRs                     | Labels eligible PRs, enrolls in the merge queue when the required checks are green by name (`config/ci/enrollment.json` `requiredChecks`, judged by `scripts/ci/enrollment/verdict.mjs`; advisory checks excluded, missing required fails closed, #8168); watchdog re-enroll on check completions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | workflow_run (the four gates), check_run, check_suite, pull_request, workflow_dispatch                                 | —                                                      | Fleet delivery machinery (TekHub-stewarded) | active  |
| `.github/workflows/auto-ready-drafts.yml`                        | Auto-ready draft PRs                       | Marks eligible drafts ready when the full gating set is green on the head SHA (#4315)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | workflow_run, schedule (*/5 backstop), workflow_dispatch                                                               | —                                                      | Fleet delivery machinery (TekHub-stewarded) | active  |
| `.github/workflows/watchdog.yml`                                 | Watchdog                                   | One parameterized sweep replacing the four former schedule sweeps: workflow-failure watch, CodeQL stale-check watch, security-findings watch, dependency audit (targets in `config/ci/watchdog.json`; thin YAML, logic in `scripts/ci/watchdog/`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | schedule (*/15), workflow_run (CodeQL), push (main, deletion watch), workflow_dispatch (optional target/before inputs) | —                                                      | Fleet delivery machinery (TekHub-stewarded) | active  |
| `.github/workflows/pr-closed.yml`                                | PR closed handlers                         | Both PR-closed handlers: merged → §17 issue reconciliation (closing keywords incl. former repo slug, #4565); closed unmerged → anti-work-loss verify/alert/reopen-or-salvage (#3437); successor merge → superseded-proof auto-close (#8112: `scripts/ci/pr_closure/bundle.py` builds merge-tree absorption evidence — identical/moved/deleted/obsolete (kind=obsolete entries emitted from structured Obsolete-Evidence claims, #8416) plus classifier clauses in `scripts/ci/pr_closure/classify*.py` (import-by-symbol, evolved-v2, census full-key incl. count sites, adjacent same-site anchor, large-PR paginated patches + git-blob content + patch-null backfill) — and `python3 -m pr_closure --successor-proof` (PYTHONPATH=scripts/ci) fails closed on any unabsorbed file; mixed obsolete+rewire is `obsolete-import` and every clause surfaces structured `absent_symbols`, so security/money paths (incl. checkout/monetization/cfpay/paid/charge) need an authenticated `Obsolete-Proposal:` by the proposer (binding path + normalized equivalence + recorded before approval) plus `Obsolete-Evidence:` approval by a different author; bare multiline `).toBe(N)` is not a census key and exact bare closings are site-keyed, same-site requires the same target, patch-null backfill fails closed on unknown (unproven-absent, truncated-tree, or empty-content/non-zero-size) text, successor renames read only the rename target in the merge tree (absent target / unknown rename map fails closed); #8478 mechanical classification: main-absorbed/archived/moved-evolved hunk coverage plus generated obsolete evidence record approved by Obsolete-Approval, approver != proposer every path, genuine/unknown delta fails closed; label alone never proof). Base-branch scripts only; YAML thin (trigger/permissions/env/one entrypoint call per job, #8758) | pull_request_target [opened, reopened, edited, closed], workflow_dispatch                                              | —                                                      | Fleet delivery machinery (TekHub-stewarded) | active  |
| `.github/workflows/conflict-label-workflow.yml`                  | Label conflicted PRs                       | Detection-only `has-conflicts` label on confirmed-conflicting PRs (#1853)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | push (main), pull_request [synchronize, reopened], workflow_dispatch                                                   | —                                                      | Fleet delivery machinery (TekHub-stewarded) | active  |
| `archive/.github/workflows/deletion-watchdog.yml.deprecated`     | Deletion watchdog                          | Retired: consolidated into `watchdog.yml` (`watch-deletions` job, #6578); backstop for file deletions landing on main (#1894)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | — (never runs)                                                                                                         | —                                                      | Fleet delivery machinery (TekHub-stewarded) | retired |
| `.github/workflows/deploy.yml`                                   | Deploy NextGenTP                           | Thin YAML (#8758 slice 4): trigger/permissions/concurrency/env wiring + one entrypoint per step; logic in `scripts/ci/deploy/` (environment gate, worker, secrets, release, live-proof), policy in `config/ci/deploy.json`. Nightly/hotfix release tag + notes only — deployment disabled, Docker only (owner 2026-12-23); deploy/secret-sync/QA jobs hard-gated off                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | workflow_run (nightly CI), workflow_dispatch (hotfix)                                                                  | —                                                      | TekHub (CTO)                                | active  |
| `archive/.github/workflows/ops-dispatch.yml.deprecated`          | Ops dispatch                               | Retired 2026-12-23: manual migration duplicates deploy pre-deploy `drizzle-kit migrate`; clean/reseed is a SupraFlo job (S7); Public.com MCP probe artifact had no consumer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | — (never runs)                                                                                                         | —                                                      | CDO                                         | retired |
| `.github/workflows/supraops-qa.yml`                              | SupraOps QA                                | SupraOps QA runner (`qa:supraops` incl. Spectral on generated OpenAPI): generated tests, architecture/format/knip checks, then build + size-limit + Stryker mutation gates unmasked (#8109) on PR, push, and merge-group trees                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | pull_request, push, merge_group, workflow_dispatch                                                                     | SupraOps QA                                            | Fleet delivery machinery (TekHub-stewarded) | active  |
| `.github/workflows/cobit-scorecard.yml`                          | Governance scorecard                       | Daily OrgHub dashboard archive + monthly COBIT governance scorecard posted to epic #1872; uploads docs/operations/artifacts/workflow-output-archive dated HTML/JSON, latest, index                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | schedule (daily + monthly 1st, 14:00 UTC), workflow_dispatch                                                           | —                                                      | CISO (governance)                           | active  |
| `.github/workflows/workflow-output-archive.yml`                  | Workflow Output Archive                    | Commits dated workflow output via pull request (#9053)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | workflow_dispatch                                                                                                      | —                                                      | agenticrsi-commits                          | active  |
| `.github/workflows/auto-update-prs-app.yml.deprecated`           | Auto Update Open PRs                       | Retired legacy branch updater: manual-only since the queue landed; enrollment duplicated in `auto-merge-trusted.yml`; its merge-commit branch updates were the #1748 hazard. Inert (`.deprecated` suffix — GitHub Actions runs only `.yml`/`.yaml`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | — (never runs)                                                                                                         | —                                                      | Fleet delivery machinery (TekHub-stewarded) | retired |
| `archive/.github/workflows/ci-failure-self-heal.yml.deprecated`  | Workflow Failure Watch                     | Retired: superseded by `watchdog.yml` (`workflow-failures` target, #7712)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | — (never runs)                                                                                                         | —                                                      | Fleet delivery machinery (TekHub-stewarded) | retired |
| `archive/.github/workflows/codeql-stale-watchdog.yml.deprecated` | CodeQL stale-check watchdog                | Retired: superseded by `watchdog.yml` (`codeql-stale` target, #7712)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | — (never runs)                                                                                                         | —                                                      | Fleet delivery machinery (TekHub-stewarded) | retired |
| `archive/.github/workflows/secops-findings-watch.yml.deprecated` | Security Findings Watch                    | Retired: superseded by `watchdog.yml` (`security-alerts` target, #7712)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | — (never runs)                                                                                                         | —                                                      | Fleet delivery machinery (TekHub-stewarded) | retired |
| `archive/.github/workflows/dependency-audit.yml.deprecated`      | Scheduled Dependency Audit                 | Retired: superseded by `watchdog.yml` (`dependency-audit` target, #7712)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | — (never runs)                                                                                                         | —                                                      | Fleet delivery machinery (TekHub-stewarded) | retired |
| `archive/.github/workflows/close-merged-issues.yml.deprecated`   | Close merged issues                        | Retired: superseded by `pr-closed.yml` (`close-merged` job, #7712)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | — (never runs)                                                                                                         | —                                                      | Fleet delivery machinery (TekHub-stewarded) | retired |
| `archive/.github/workflows/pr-closure-watchdog.yml.deprecated`   | PR Closure Watchdog                        | Retired: superseded by `pr-closed.yml` (`closure-watchdog` job, #7712)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | — (never runs)                                                                                                         | —                                                      | Fleet delivery machinery (TekHub-stewarded) | retired |
| `archive/.github/workflows/d1-regenerate.yml.deprecated`         | Regenerate D1                              | Retired: superseded by `ops-dispatch.yml` (`d1-regenerate` operation, #7712)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | — (never runs)                                                                                                         | —                                                      | Fleet delivery machinery (TekHub-stewarded) | retired |
| `.github/workflows/probe-public-mcp-schema.yml.deprecated`       | Probe external MCP Schema                  | Retired: superseded by `ops-dispatch.yml` (`probe-public-mcp-schema` operation, #7712)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | — (never runs)                                                                                                         | —                                                      | Fleet delivery machinery (TekHub-stewarded) | retired |
| `archive/workflows/main-audit.yml.deprecated`                    | Main audit                                 | Retired: superseded by the protectmain ruleset (direct pushes impossible); inert, archive-moved out of the workflows directory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | — (never runs)                                                                                                         | —                                                      | Fleet delivery machinery (TekHub-stewarded) | retired |
| `archive/workflows/self-heal-fixer-nocopilot.yml.deprecated`     | Self-heal fixer (no-Copilot stub)          | Retired inert no-op stub, superseded by the Muse fixer pollers (#7096); archive-moved out of the workflows directory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | — (never runs)                                                                                                         | —                                                      | Fleet delivery machinery (TekHub-stewarded) | retired |

Consolidated away by #7712 (functions preserved, files removed):
`ci-failure-self-heal.yml`, `codeql-stale-watchdog.yml`,
`secops-findings-watch.yml`, `dependency-audit.yml` → `watchdog.yml`;
`close-merged-issues.yml`, `pr-closure-watchdog.yml` → `pr-closed.yml`;
`d1-regenerate.yml`, `probe-public-mcp-schema.yml` → `ops-dispatch.yml`.

CI machinery layout (#8758 slice 3): see the sole home,
[docs/supra/supraops.md](../../../supra/supraops.md).

## Definition validator step (#9162)

The SupraOps QA workflow "definition validator" step runs
`node scripts/ci/validate-definitions.mjs`: legacy blueprint
definitions keep their shape checks, SupraKit
`suprakit-capability` definitions dispatch to the coded fail-closed
validator in `src/supra/suprakit/validator/` (vocabulary externalized
in `config/definition-validator.json`), and the committed canonical
JSON Schema is drift-checked against the Zod-generated schema in
the same step. Planted-invalid definitions fail the step with exact
codes; no parallel validator workflow exists.

## Parameters

Two config files drive the machinery. Both are read from the default branch
(trusted-config pattern): a PR editing them changes behavior only after it
merges. Change procedure for every key below: edit the JSON in a normal PR,
update this section in the same PR (the census pin enforces it), merge
through the queue.

### `config/ci/enrollment.json`

The single source for both merge-pipeline halves (`auto-merge-trusted.yml`,
`auto-ready-drafts.yml`) and for the delivery-state scripts
(`scripts/ci/enrollment/delivery-state.mjs`, `scripts/ci/verify-before-merge.sh`).

| Key                                                                                                                                                               | Allowed values                                  | Current value                                                                                                              | Effect                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `_comment`                                                                                                                                                        | free text                                       | (file header)                                                                                                              | Documents the file's role; no behavioral effect                                                                                                                                                                                                                                                              |
| `_enrollment_comment`                                                                                                                                             | free text                                       | (rationale note)                                                                                                           | Documents the enrollment policy declaration (#8454); no behavioral effect                                                                                                                                                                                                                                    |
| `label`                                                                                                                                                           | string (label name)                             | `auto-merge`                                                                                                               | Label applied to PRs eligible for automation                                                                                                                                                                                                                                                                 |
| `sweepLimit`                                                                                                                                                      | positive integer                                | `100`                                                                                                                      | Maximum PRs evaluated per enrollment sweep                                                                                                                                                                                                                                                                   |
| `_excludedAuthors_comment`                                                                                                                                        | free text                                       | (rationale note)                                                                                                           | Documents why `excludedAuthors` exists; no behavioral effect                                                                                                                                                                                                                                                 |
| `excludedAuthors`                                                                                                                                                 | array of author logins                          | `app/dependabot`, `dependabot[bot]`                                                                                        | PRs by these authors are never labelled, flipped ready, or enrolled (Dependabot updates need a human decision)                                                                                                                                                                                               |
| `gatingWorkflows`                                                                                                                                                 | array of workflow names                         | Continuous Integration & Test Verification, Policy Gate, CodeQL, Secret Scanning, Auto-merge trusted PRs                   | Trigger set: a completion of any of these re-evaluates ready-flip/enrollment (the verdict itself is `requiredChecks`, below)                                                                                                                                                                                 |
| `requiredChecks`                                                                                                                                                  | array of check names                            | Load Active Environment, Test & Build (Node 22) [PROD], Policy Gate, Gitleaks secret scan, Analyze (javascript-typescript) | The enrollment/ready verdict set, by name (#8168): only these ruleset checks decide, judged by `scripts/ci/enrollment/verdict.mjs`; every other check (Playwright shards, coverage, auto-merge's own) is advisory and excluded; a required name missing from the rollup fails closed (MISSING, never enroll) |
| `_requiredChecks_comment`                                                                                                                                         | free text                                       | (rationale note)                                                                                                           | Documents the required-by-name verdict and the ruleset-sync duty; no behavioral effect                                                                                                                                                                                                                       |
| `mergeMethod`                                                                                                                                                     | `REBASE` \| `SQUASH` \| `MERGE`                 | `SQUASH` (owner flip 2026-12-15, #7712)                                                                                    | Queue default method. Must match protectmain queue method.                                                                                                                                                                                                                                                   |
| `allowedMergeMethods`                                                                                                                                             | array                                           | `[SQUASH, REBASE]`                                                                                                         | Methods ruleset permits; auto-merge request outside this set is dead (see `deadMethodHandling`).                                                                                                                                                                                                             |
| `deadMethodHandling`                                                                                                                                              | `disable-and-enroll` \| `ignore`                | `disable-and-enroll`                                                                                                       | What to do with a dead auto-merge request: disable it, then enroll the PR via `enqueuePullRequest` (the queue entry is the enrollment; see Merge method + queue behavior)                                                                                                                                    |
| `branchUpdateMode`                                                                                                                                                | `queue` \| `update-branch` \| `rebase-required` | `queue`                                                                                                                    | Who absorbs main movement. `queue`: the queue's `merge_group` rebuild on the latest base is the integration proof; `rebase-required`: the branch head must sit on current main before merge (today's strict `verify-before-merge.sh` gate)                                                                   |
| `conflictLabelMode`                                                                                                                                               | `confirmed` \| `immediate`                      | `confirmed`                                                                                                                | `confirmed`: label `has-conflicts` only on a confirmed `CONFLICTING` mergeable state (guards against phantom `dirty` flags); `immediate`: label on `mergeable_state == dirty`                                                                                                                                |
| `squashMessage`                                                                                                                                                   | `title-and-body` \| `default`                   | `title-and-body`                                                                                                           | Mirror of the repo squash-commit-message setting, for script/workflow messaging. `title-and-body` preserves the §9 Policy Gate lines and `Fixes #N` in main history                                                                                                                                          |
| `enrollment`                                                                                                                                                      | object                                          | declaration block (#8454)                                                                                                  | Enrollment policy declaration: missing/empty required-check handling, concurrency scope, fallback verdict, retry/bootstrap policy; verdict mechanism derives behavior from this block                                                                                                                        |
| `_mergeMethod_comment`, `_deadMethodHandling_comment`, `_branchUpdateMode_comment`, `_conflictLabelMode_comment`, `_squashMessage_comment`, `_enrollment_comment` | free text                                       | (per-field rationale notes)                                                                                                | Each documents its sibling field above; no behavioral effect                                                                                                                                                                                                                                                 |

### `config/ci/watchdog.json`

One entry per watch target for `watchdog.yml`. A new watch is a config
entry, not a new workflow.

Top-level keys: `version` (schema version, currently 1; the gate fails
closed on any other value), `_comment` (free-text header, no behavioral
effect) and `targets` (array of target objects).

Each target object carries:

| Field                | Meaning                                                                                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | Stable target identifier; also the per-target concurrency group suffix (`watchdog-<id>`)                                                                                                                            |
| `kind`               | Target kind, selecting the job that evaluates it: `run-failures`, `stale-check`, `security-alerts`, `command`, `closed-pr-sweep`                                                                                    |
| `cadenceMinutes`     | Minimum minutes between evaluations of this target; the workflow ticks every 15 minutes and evaluates targets whose cadence has elapsed (conditions are timestamp-based, so GitHub schedule throttling is harmless) |
| `labels`             | Issue labels applied to issues this target files                                                                                                                                                                    |
| kind-specific fields | Flat per-target fields (vocabulary below); the dedupe contract (marker/key that makes re-filing the same finding impossible) is stated per target in the Watchdog contracts section                                 |

Current targets:

| Target `id`         | `kind`            | Cadence            | Watches                                                                                                               | Action                                                                                                                                                                                                                                                                                                              |
| ------------------- | ----------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workflow-failures` | `run-failures`    | 15 min             | Every workflow's completed runs on main (20-minute window, excludes the watchdog itself)                              | Files a `[QA self-heal]` issue (labels `self-heal`, `ci-failure`) + OTEL alert POST; dedupe key = run URL + attempt in the issue body                                                                                                                                                                               |
| `codeql-stale`      | `stale-check`     | 15 min             | Open PRs' check runs: the backend `CodeQL` check stuck QUEUED >900s while `Analyze (javascript-typescript)` succeeded | Re-triggers `codeql.yml` once + PR comment; still stuck → escalation issue; dedupe = marker comment naming the head SHA                                                                                                                                                                                             |
| `security-alerts`   | `security-alerts` | 360 min            | Open security alerts (code-scanning primary; secret-scanning + Dependabot attempted, token-limited)                   | Files one `[SecOps self-heal]` issue per alert (labels `self-heal`, `security`), cap 25 per run; closes the issue when the alert is fixed/dismissed; dedupe marker `<!-- secops-alert:<source>:<n> -->`                                                                                                             |
| `dependency-audit`  | `command`         | 10080 min (weekly) | npm advisories via `npm audit --audit-level=high`                                                                     | On failure files an issue (labels `self-heal`, `dependency`) instead of a bare red run                                                                                                                                                                                                                              |
| `closed-pr-sweep`   | `closed-pr-sweep` | 60 min             | PRs closed unmerged within `windowDays`                                                                               | Re-verifies with the one closure verdict core (`scripts/ci/watchdog/targets/closed_pr.py` delegating to `pr_closure.workflow_sweep.run_sweep`, policy `config/ci/pr-closure.json` `enforcement.*`); reopens + labels `unmerged-work-detected` any unproven closure, no label bypass (#3437 anti-work-loss backstop) |

Kind-specific field vocabulary (flat on each target): `windowMinutes`
(lookback window), `excludeSelf` (skip the watchdog's own runs),
`otelAlert` (POST the OTEL alert on filing), `check` (check-run name
watched), `prerequisiteCheck` (check that must have succeeded),
`staleAfterSeconds` (staleness threshold), `retriggerWorkflow` (workflow
re-run once), `maxRetriggers` (retrigger cap before escalation), `sources`
(alert sources), `cap` (max issues per run), `closeOnResolve` (close the
filed issue when the condition clears), `runOnWorkflowRun` (also evaluate
on CodeQL completion), `windowDays` (closed-unmerged lookback window in days for `closed-pr-sweep`), `command` (shell command for `command` targets;
failure files the deduped issue and fails the job).

## Merge method + queue behavior

- **Enrollment is the queue entry.** `auto-merge-trusted.yml` enrolls via
  the `enqueuePullRequest` GraphQL mutation; the queue owns the merge
  strategy. A GitHub auto-merge request (`gh pr merge --auto`) is **not**
  enrollment: it records the repository default method and, when that
  is outside `allowedMergeMethods`, can never merge — a dead request. With
  `deadMethodHandling: disable-and-enroll`, the enrollment workflow
  disables dead requests and enqueues the PR properly.
  `scripts/ci/enrollment/delivery-state.mjs` names the state from `mergeMethod`.
- **Enroll-race classification (#7725).** The rollup can read green while
  a required status check is still in progress; `enqueuePullRequest`
  then rejects with UNPROCESSABLE ("Required status check … is in
  progress"). That rejection is pending, not failure: the enroll step
  logs a notice and exits green, and the in-progress check's completion
  re-fires enrollment. Every other not-queued outcome still fails red
  (#5930: a pending head and an accepted-then-dropped entry are never
  counted as enrolled). Pinned by `tests/supra/supraops/component/cicd-auto-enroll-race.generated.contract.small.i2.test.ts` (retired from flat manual `tests/auto_enroll_5930.test.ts`, #9061)
  (7725-P01).
- **Grouping.** The protectmain queue groups entries (ALLGREEN) up to the
  ruleset's max group size; grouped entries share one `merge_group` build,
  so a tree conflict between grouped PRs ejects the group. Coordinated
  merge windows set max group size 1 (owner setting) to remove cross-PR
  coupling where it matters.
  Duplicate originals removed (#8887): enrollment, deploy, metrics, QA, and generate substitutes are the sole live implementations; archive markers name existing successors.

- **Enrollment verdict is required-by-name (#8168).** Enrollment and the draft ready-flip judge only `config/ci/enrollment.json` `requiredChecks` on the head rollup, via the one mechanism `scripts/ci/enrollment/verdict.mjs` (config + script read from the default branch, never PR code). Advisory checks — Playwright rendered-page shards, coverage, auto-merge's own checks — are excluded: failing, pending or cancelled advisory never blocks a PR whose required checks are green (the #8335 regression after the #8277 advisory aggregator, when the whole-rollup verdict still vetoed enrollment). A required name missing from the rollup, or an empty `requiredChecks`, fails closed (MISSING, never enroll); duplicate runs of a required name keep the #4501 rule (SUCCESS wins, cancelled never decides alone). Proof: `tests/enrollment_required_by_name_8168.test.ts`.
- **Required checks in the queue.** Each gate workflow handles
  `merge_group`, so the exact tree that lands is the tree CI proved.
- **Bypass.** Bypass list empty (owner 2026-12-26) — nobody skips, Organization admin included.
- **Flip executed (REBASE → SQUASH default, REBASE allowed), 2026-12-15 (#7712).** Ruleset allowed methods Rebase+Squash, queue Squash (verified merging PR #7752); config `mergeMethod: "SQUASH"`, `allowedMergeMethods: [SQUASH, REBASE]`, `branchUpdateMode: "queue"`. Observe enrollment rate, `merge_group` CI, squash bodies carrying §9 lines + `Fixes #N`.
- **Rollback** is the same window in reverse: settings back, config values
  back (`mergeMethod: "REBASE"`, `branchUpdateMode: "rebase-required"`).
  No workflow edits either way — that is the point of parameterizing.

## Required checks vs ruleset protectmain

Ruleset `protectmain` requires seven checks (SupraOps QA added owner 2026-12-26; Fast gates (typecheck + build) added owner 2026-12-27). Required-check identity is
(workflow, job name): renaming a gate job breaks the ruleset match, which
is why the four gates stay four workflows and #7712 renames no job.

| Required check                  | Producing workflow | Job                |
| ------------------------------- | ------------------ | ------------------ |
| Load Active Environment         | `ci.yml`           | `load-environment` |
| Test & Build (Node 22) [PROD]   | `ci.yml`           | `test-and-verify`  |
| Policy Gate                     | `policy-gate.yml`  | `policy-gate`      |
| Gitleaks secret scan            | `gitleaks.yml`     | `gitleaks`         |
| Analyze (javascript-typescript) | `codeql.yml`       | `analyze`          |
| SupraOps QA                     | `supraops-qa.yml`  | `supraops-qa`      |
| Fast gates (typecheck + build)  | `ci.yml`           | `fast-gates`       |

The census pin parses the job `name:` fields of the four gate workflows and
asserts these names match, so a job rename fails CI in the PR that
causes it instead of silently un-gating merges. Any future gate
consolidation must edit the ruleset's required-checks list in the same
drained-queue window.

## Watchdog contracts

`watchdog.yml` is thin (#8758 slice 2): trigger, permissions,
concurrency, env wiring, one entrypoint call per job
(`python3 -m watchdog --target-id <id>`); cadence gate and target logic
live in `scripts/ci/watchdog/` (gate + targets, each module ≤300 lines),
policy in `config/ci/watchdog.json`, replay fixtures in
`tests/ci/watchdog/`. It runs one job per target kind, each with its own
least-privilege permissions — consolidation must not union permissions into
one job. Top-level `permissions: {}`.

| Job (kind)        | Permissions                                                     | Contract preserved from the pre-#7712 sweeps                                                                                                         |
| ----------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run-failures`    | actions:read, issues:write                                      | `[QA self-heal]` title prefix, labels `self-heal` + `ci-failure`, dedupe by run URL + attempt, OTEL alert POST                                       |
| `stale-check`     | contents:read, pull-requests:write, issues:write, actions:write | One re-trigger of `codeql.yml` + marker comment naming the head SHA, then escalation issue                                                           |
| `security-alerts` | contents:read, issues:write, security-events:read               | `[SecOps self-heal]` title prefix, labels `self-heal` + `security`, dedupe marker `<!-- secops-alert:<source>:<n> -->`, cap 25/run, close on resolve |
| `command`         | contents:read, issues:write                                     | Weekly `npm audit --audit-level=high`; failure files an issue (labels `self-heal`, `dependency`)                                                     |

Only `stale-check` holds `actions: write`; only `security-alerts` holds
`security-events: read`. Dedupe markers, labels, and title prefixes are
preserved byte-for-byte so the Muse fixer pollers and lane triage see
identical issues. Per-target concurrency groups (`watchdog-<target-id>`,
cancel-in-progress false) keep one target's slow run from blocking another.
No watchdog is a required check; none is referenced by `workflow_run`
elsewhere (the failure watch sweeps by API and excludes its own workflow).

## Ownership table

Path → owning lane → enforcement. Enforcement today is the Policy Gate
(lane label + hashtag + linked issue), lane labels, the ownership records
in `docs/supra/suprahub.md` / `config/brand.json`, and #agentic-org
coordination — not per-path review.

| Path                                                                                                    | Owning lane                                               | Enforcement                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.github/` (workflows, ruleset-adjacent files)                                                          | Fleet delivery machinery (TekHub-stewarded)               | Policy Gate + census pin (`tests/cicd_docs_census.test.ts`); workflow files land via the web-UI path                                                                                                                 |
| `config/ci/enrollment.json`, `config/ci/watchdog.json`                                                  | Fleet delivery machinery (TekHub-stewarded)               | Census pin (every key documented here); read from default branch                                                                                                                                                     |
| `scripts/ci/`                                                                                           | Fleet delivery machinery (TekHub-stewarded)               | Policy Gate evaluates from trusted `origin/main` (#2556); check (i) already-archived allowance also pairs a deleted `archive/archive/X` double-archive copy with its single-archive home `archive/X` on head (#7827) |
| `docs/agents/` (incl. `gitops.md`); this file (`docs/architecture/domains/cicd/machinery-reference.md`) | Fleet (gitops is the single home for delivery rules, §22) | Policy Gate docs-scope check; census pin for this file                                                                                                                                                               |
| `AGENTS.md`                                                                                             | Fleet                                                     | Pointer file only; gitops.md governs                                                                                                                                                                                 |
| `src/config/environment.config.json`                                                                    | TekHub (CTO)                                              | CI gates                                                                                                                                                                                                             |
| `wrangler.jsonc`                                                                                        | TekHub (CTO)                                              | CI gates; deploy binds to the queue-validated tree                                                                                                                                                                   |
| `config/deployment-rollout.json`                                                                        | TekHub (CTO)                                              | CI gates                                                                                                                                                                                                             |
| `tests/*pin*.test.ts`                                                                                   | Owning lane of the pinned surface                         | The pins themselves run in CI                                                                                                                                                                                        |

**CODEOWNERS generated; review from ALL relevant owners (owner
correction 2026-12-28, PR #9007, superseding the #7725 retirement
above).** Per-lane GitHub identities now exist for some lanes, so
`.github/CODEOWNERS` returns as a generated artifact of the one
review-owner definition
(`src/supra/supraops/generation/reviewOwners.ts`): registered
accounts only, unregistered lanes as comments. Enforcement is
Policy Gate check (ab) over the generated
`config/ci/owner-reviews.json` read from the trusted tree — every
touched domain needs a current-head approval from its mapped
account, fail-closed for unregistered lanes and shared accounts
without the lane hashtag. The retired file stays at
`archive/.github/CODEOWNERS` as the historical record.

## CI and release operating model (owner ruling 2026-12-23)

This section records the ruled model; the CI optimization slice lands the
machinery in the existing workflows (no new workflow), sequenced before
the pending SupraTap and documentation slices merge.

- **Pull requests and merge queue:** related tests only. The selector
  takes tests directly importing a changed file, with one barrel
  pass-through; it does not expand through hub-barrel importers. One
  cached job runs typecheck, lint, build, and those related tests, so
  dependencies and build output are installed and built once. No
  parallel test shards on pull requests: a small related set does not
  justify repeated checkout and install overhead.
- **Nightly:** the full test suite runs on schedule, partitioned
  disjointly across parallel shards (each test exactly once), with the
  browser journey. Only a green nightly full suite produces the nightly
  release tag and notes for the exact tested commit. A manual hotfix
  release exception still requires green checks for the exact commit;
  it skips waiting for nightly, never tests.
- **Parameters:** timeouts, shard counts, fetch depths, retention, and
  release settings live in `config/ci/quality-gates.json` under `ci.*`.
  No repository variables mirror them. Bootstrap fields the platform
  evaluates before checkout are the only literals.
- **Deployment:** not enabled anywhere. Runtime is Docker only; the
  release step tags and publishes notes, it does not deploy.
- **Documentation:** every code change updates its owning documentation
  in the same pull request, enforced by Policy Gate check (o) against
  `config/doc-sync-map.json`, or declares
  `Process documentation impact: none — <reason>`.

## Rollback procedures

- **Merge method:** flip settings + config values back (see Merge method +
  queue behavior). No workflow edits.
- **A consolidated workflow misbehaves:** restore the removed pre-#7712
  file(s) from git history and remove the consolidated replacement's
  targets from `config/ci/watchdog.json` (or the whole file); dedupe markers
  are shared, so restored sweeps will not double-file. Each consolidation
  is independently revertible.
- **A config change misbehaves:** revert the config PR; behavior returns
  with the merge (config is read from the default branch).
- **A retired workflow is needed again:** rename `*.deprecated` back to
  `*.yml` (or move it out of `archive/workflows/`) in a PR that also
  updates the census table above — the pin enforces both halves together.
- **Docker/deploy:** no rollback action exists or is needed (next section).

## Docker/deploy relationship

**None — the delivery-machinery changes do not touch Docker or deploy.**
Evidence (verified 2026-12-13):

- No workflow references Docker (`grep -ril docker .github/workflows/`
  returns nothing); there is no CI image build/push step to re-trigger or
  re-tag.
- `Dockerfile` builds from the source tree with no commit-SHA build arg and
  no SHA-based image tagging; squash changes main-head SHAs, but nothing
  Docker-side keys on them.
- The build marker `__BUILD_COMMIT__` reads `GITHUB_SHA` from the build
  environment; under squash the main head is a squash commit, and the
  marker, the `git merge-base --is-ancestor` deploy guard, and the
  `CF_DEPLOY_VERSION` stamp in `wrangler.jsonc` all work identically on any
  main-history commit.
- `docker-compose.yml` services (`suprahub`, `ollama`, `drizzle-gateway`)
  reference no workflow names, queue settings, or merge methods; the
  `suprahub_wrangler_state` volume (local D1) is untouched by merge
  mechanics. Deployment is Docker-only (owner, 2026-12-13): the single
  Miniflare container on the owner's machine is the runtime; `deploy.yml`
  (Cloudflare) is not the deployment target.
- `.dockerignore` is an allowlist that already admits `!config/**` and
  `!scripts/**`, so `config/ci/watchdog.json` and the parameterized scripts
  enter the build context with no ignore-file change. Layer caching keys
  on `package-lock.json`, method-independent.

## CI optimization implementation (#8168)

Pull requests run related tests only in one cached job using the direct
selector in `scripts/ci/selection/affected-tests.mjs` (direct importers plus one
barrel pass-through). The full suite runs sharded on the nightly schedule;
the nightly release follows only a green scheduled run. Parameters and
defaults live in `config/ci/quality-gates.json` under `ci.*`; repository
variables are not used. Deployment remains disabled and Docker only.
One named exception to pin exclusion: any `docs/` change (or a change
to `scripts/generate/generate-document-index.mjs` / `config/document-index.json`)
selects `tests/supra/supraops/component/suprahub-development-process.generated.contract.small.i2.test.ts`, so a document move
without regenerating the per-folder indexes (`npm run docs:index`)
fails named in existing CI (#8051 slice 6). Second named exception:
any `src/` change (or `tsconfig.json` / `vite.config.ts`) selects
`tests/client_graph_no_node_8328.test.ts`, the mechanical gate that
no server-only `node:` module is reachable from the browser entry —
vite build only warns when externalizing node builtins, so without
selection a server-barrel leak reaches the browser as a runtime
crash (blank page after sign-in, #8328 class). Policy Gate check
(p) (#8518) rejects the import itself, diff-scoped and platform-wide:
an added value import in `src/client/**` or `src/supra/supraexp/**`
of a server capability barrel (bare `@supra/<slug>` except the client
capability `@supra/exp`, or a non-`client`/`config` subpath) fails,
as does a relative specifier resolving into
`src/supra/<capability>/` outside `client`/`config` (`components/`
included — SupraExp owns experiences). `/client` entries (doors/API,
generated constants/types) and type-only imports — multiline and
inline `type` specifiers included, read as whole statements — pass;
a mixed type+value clause fails. Third named exception: any
`src/data/migrations/` change (or `drizzle.config.ts` /
`scripts/docker/docker-entrypoint.mjs`) selects
`tests/supra/suprarec/component/migration-registry.generated.functional.small.i2.test.ts` — journal covers every migration
file exactly once and no breakpoint chunk is empty/comment-only,
which drizzle-kit/libsql batch rejects with the whole migrate
rolling back (Docker fatal, #8536).

## Playwright rendered-page tracking (#8168, #3837)

Advisory only, separate from the blocking screener tests in Fast gates:
the `test-and-verify` aggregator never fails on the `playwright-gate`
result (failure or job-timeout cancellation), same pattern as coverage.
Advisory holds at enrollment too: the merge-queue verdict is
required-checks-by-name (`requiredChecks` in `config/ci/enrollment.json`,
`scripts/ci/enrollment/verdict.mjs`), so a failing/pending/cancelled
Playwright shard never blocks enrollment when the required checks are
green, and a missing required check fails closed (#8168).

- **Route universe generated, not hand-listed.** `scripts/ci/selection/playwright-route-universe.mjs`
  generates every route from the one catalogue/register named in
  `config/ci/quality-gates.json` `ci.playwright.routeSource` (nav-config
  routes). Every route is dispositioned by profile —
  template (full geometry) / hub / shell (rendered + no-overflow) /
  exception (recorded, not captured) — with named reason and owner.
  A route without a disposition fails generation; explicit exclusions
  only, each with reason+owner in config. No pinned route count. The
  generator module must stay loadable through `require()` (no
  `import.meta`): Playwright transpiles the spec to CommonJS, and an
  `import.meta` there kills the shard at load with "No tests found"
  before any route is captured — regression-tested in
  `tests/playwright_route_universe_8168.test.ts`.
- **Modes.** Nightly (`schedule`) and dispatch run all configured
  routes. PR/merge-group run related routes only (changed surface
  file/directory) plus the shared/global critical smoke set
  (`ci.playwright.smokeRouteIds`); a shared/global change selects
  smoke, never the whole universe. Selection is computed in
  `load-environment` by `scripts/ci/selection/playwright-routes.mjs`.
- **One config home.** Route source/states/profiles/smoke/modes,
  workers, shards, waits, timeouts, retries, fail-fast, screenshot
  threshold, server mode/host/port/command, URL overrides, exceptions
  and the duration budget all live in `config/ci/quality-gates.json`
  `ci.playwright`. No repository variables; no hardcoded
  waits/workers/timeouts in `playwright.config.ts` or the spec.
- **Duration budget / fail-fast.** Shards (`routesPerShard`/`maxShards`,
  CI matrix) × workers parallelize capture; per-route measured
  duration is recorded against `durationBudget.routeBudgetMs`, and
  the worst-case shard duration (every route burning its full test
  timeout) plus configured overhead must stay inside the shard budget
  and the job timeout — that prevents the 30-minute job-timeout
  cancellation. `durationBudget.maxFailures` fail-fast stops a broken
  capture environment early. A route that cannot be captured
  (navigation refused/timeout, evaluate failure) is recorded
  `capture-failed` in the tracking summary, never a test failure;
  the run fails only when the webServer never comes up. The config
  test timeout must exceed the sum of the configured waits plus the
  expect timeout, or a cold-compile route dies by test timeout
  before it can be recorded. Behaviour proof:
  `tests/playwright_route_universe_8168.test.ts` and
  `tests/ci_playwright_aggregator_advisory_8168.test.ts`.
- **Screenshots.** Diff vs a committed baseline is recorded where one
  exists (threshold from config); other routes are captured to the
  artifact. The spec creates no new baseline pins.

Folder-move slice A (SupraTik config/catalogue): `scripts/ci/jobDefinitionSeedRows.ts` reads built-in scheduled goals through `@supra/tik/config`; seed rows and CI behaviour unchanged.

Generated QA tooling (#8526): `npm run qa:codemod-check` (ts-morph AST census, `--strict` fail-closed), `npm run qa:ast-grep` (ast-grep rules in `config/rules/qa/`), `npm run qa:mutation` (Stryker, `config/stryker.config.json`); fast-check generated property tests run in the normal vitest suite. CI wiring of qa:* scripts is a SupraOps slice; generated invariants replace manual pins.

Generated mirrored tests (#8621): Policy Gate check (r) mechanically
enforces owner direction 2026-12-25 — no new flat manual tests,
generated classified tests mirrored by level, generated
delta per touched capability, at least one flat manual test retired
per capability-code PR until none remain. One gate, CTO generation
pipeline, CISO SupraIVV verdict; see `docs/supra/supraivv.md`.

Generated operation-contract tests (#8612): since #8645
`npm run gen:check` is the CI drift gate for the one generation
component (`src/supra/suprakit/generators/`, pipeline #8163, extracted #9170) —
`gen:all` and `gen:check` name exactly the same generators
(operations/REST+MCP parity, client, OpenAPI, REST + deep-link

- Ctrl+K catalogues, seed index, operation-contract artifact),
  and Fast gates' `npm run build` runs `gen:check` before
  bundling, so drift fails the required check. The compare is
  EOL-normalizing (#8737), so a CRLF Windows checkout copied into
  Docker is not false drift. A dedicated
  `gen:check` step in ci.yml is the explicit form (workflow files
  arrive via web UI only). `npm run gen:all` regenerates. The
  SupraOps QA runner
  (`scripts/supraops/run-all.mjs`) includes the generated-tests
  step, so every PR runs it automatically — no lane-local
  generator or manual pin where generation covers.

## Derived zero-DO invariant (#8477)

Policy Gate check (s) ratchets Durable Objects derived from
`wrangler.jsonc`: binding names and class_names at head must be
subsets of base, and no new migration tag may add
`new_sqlite_classes`/`new_classes`. Shrinking always passes; growth
requires editing the trusted gate itself. The mirrored generated
contract `tests/supra/supraops/component/do-exit-derived.generated.contract.small.i2.test.ts`
derives bound classes == migration arithmetic == Env
`DurableObjectNamespace` fields == registry bindings (all zero after
#8485). No hand-maintained pin/list.

Capability-definition gate conformance (#8743): Policy Gate check
(u) content-scans added lines in `src/**` at any path for net-new
hand operation registries (`*_DOOR_OPERATIONS`/`*_OPERATIONS`,
`scope: 'mcp:'` entries with inputSchema/handler, fake
`*_GENERATED_DEFINITIONS`), with proven generated/definition
exemptions only and a manual-surface census that never increases;
check (q) requires `Generation: behavior`/`not-applicable` on
`src/supra/**` to name a residue issue and why. Planted-bypass
proof lives in the generated mirrored guard suite
`tests/supra/supraops/component/policy-gate-guards.generated.contract.medium.i2.test.ts`;
the mechanism PR itself shrinks the manual-test census under
check (r). `registerTool` (CBO #8333), check (p) (CEO #8450), and
residency (COO #8716) remain their owners' gates, serial after
this slice where they touch the same file.

Definition-conformance + residency extension (#8716, owner exact
bypass 2026-12-26): check (u) exemption is proven only — generator-
naming header, structured definition keys, or a conforming
defineDoor/defineOperation declaration; retired entries,
push-expansion, and fake generated projections fail even beside a
conforming declaration. Check (q) requires named evidence for
`Generation: generated`. Check (v) counts registerTool alias and
bracket forms. Check (w) derives the residency census outside
`src/supra/<capability>/` per family (allowlist
`config/residency.json`, trusted-base read): never up, strictly
down on capability-code PRs until zero. Static `.html` assets and
the entry shell (`src/client/index.html`, `src/client/public/**`)
are framework/entry surface, not capability code, and are not
counted (#8960).

Archive convergence (owner 2026-12-27, SupraOne #8287): Policy
Gate check (z) makes archive/deprecate proof mechanical in the
existing gate — every archive entry a PR adds, renames to, or
modifies carries the canonical `superseded-by: <path>` marker
naming a successor that exists on head and is itself live (not
archived/deprecated), and `archive/archive/**` double-archive
copies are rejected. The derived census (successorLess,
deprecatedSuccessor, doubleArchive; same definitions as
`scripts/ci/archive-census.mjs`, which now also ratchets
doubleArchive in SupraOps QA) never increases base->head, counts
derived from both trees so no stored baseline can be raised in
the same PR to pass. Successor-less debt only shrinks toward
zero; untouched legacy entries are census debt, touched entries
must be proven in the touching PR. Check (z) runs whenever the
archive tree is touched, pure-docs or not — an `archive/docs`
markdown entry still owes successor proof. The existing archive
census also derives the resolution classification for every entry
still owing proof (successor-less, deprecated successor,
double-archive): exactly one class per entry with its owning
bucket and any mechanically derived candidate successor —
delete-duplicate, fix-marker, mark-successor (live file at the
path-mirrored home), verify-candidate (one live same-name file),
ambiguous-candidate, restore-or-retire (code with no candidate;
functionality may be lost), document-disposition, or
config-disposition. `node scripts/ci/archive-census.mjs` prints
the `ARCHIVE_RESOLUTION` class counts; `--json` carries the
per-entry classification. A candidate is evidence to verify,
never proof: the marker is added only after equivalence and
zero-caller proof, and restore-or-retire entries are restored
through the owning capability or proven obsolete — never bulk
marked. An archive rename of a manual
test is not a retired manual for check (r): the PR Generation line
must not name the archive-renamed test as retired (pr-preflight
fails it named); retirement counts only deletion or
rename-to-generated with assertions carried into the family.

Manual census ratchet (#8643): Policy Gate check (r) derives the
manual-test census (total + per-family) from the tree at base and
head — net/per-family manual growth fails named with counts,
code/generated PRs require a strict decrease, and each new
generated family pairs in the Generation: line with named retired
equivalent manual test(s) deleted/archived in the same PR.
Documented and mechanically implemented in the same PR; planted
net-growth proof fixture fails the gate. See docs/supra/supraivv.md.

## Root reorganization ratchet (#8667)

Owner direction 2026-12-25: no files in root. Root scripts moved
into category subfolders (`scripts/generate/`, `scripts/qa/`,
`scripts/ci/`, `scripts/docker/`, `scripts/data/`,
`scripts/scaffold/`) with every reference updated; 34 root scripts
shrink to the 6 workflow-called blockers (`lint-changed.mjs`,
`measure-startup*`, `qa-smoke.mjs` in `ci.yml`/`deploy.yml`), whose
move needs the workflow GUI edit packet under CTO #8516 (connector
403 on workflow YAML). Policy Gate check (t) rejects any PR adding
or renaming-to a file directly under `scripts/` or `tests/`, and
modifying a root script requires moving it into its subfolder in
the same PR. Flat tests (2,723 at #8667) retire family-by-family
into `tests/supra/<capability>/<level>/` under check (r) / CISO
#7772; root counts only shrink. No script is deprecated/archived
without a proven better/faster successor — `reset-pristine` and
`new-page` moved, not retired.

Root folders/files (#8698): `.backstage/`, `infra/`, `policy/`,
`rules/` and movable tool configs live under `config/`;
`generated/` and the knip report under `src/generated/`;
evaluation datasets under `src/data/evaluations/`, injection
fixtures under `tests/evaluations/`; `specs/` under `docs/specs/`.
`config/root-layout.json` is the externalized allowlist/residual
registry; check (t) reads it from the trusted base, rejects new
root files/top-level folders outside it, and residual root files
move on touch. Residuals (#8956, verified main 8275fea57):
`changelog.d/` -> `docs/changelog/fragments` (CDO #8162 real-git
rename; fragments exceed the 2000-file snapshot cap, Policy Gate
check (d) + refs must accept the new path first),
`.gitleaks.toml` -> `config/gitleaks.toml`
and `drizzle.config.ts` -> `config/drizzle.config.ts` (CTO #8516
workflow GUI packet below). `tmp/`/`temp/` are gone and
eslint/playwright configs already live in `config/` (#8708);
`DESIGN.md` + `vitest.workers.config.mts` are allowed root files.
Capability-boundary lint (`config/eslint.config.mjs`, #7631):
consumers import a capability only through its barrel; named
light entries are the only exception (e.g. `@supra/rec/ports`,
`@supra/exe/scheduled` #7614 — scheduled token renewal without
the trading-door graph, barrel export TDZ-fails through the
screener workflow cycle). Deep paths stay banned.

Workflow GUI packet (#8516, exact; connector writes to
`.github/workflows/` are 403, so this lands via GitHub web UI on
the same branch/PR as the two config moves — never before, or the
required Gitleaks scan loses its allowlist and deploy migrate
loses its config; never after, or root default discovery breaks):

```diff
# .github/workflows/gitleaks.yml (both scan invocations)
-            gitleaks git --log-opts="${BASE_MERGE}..HEAD" --no-banner --redact --verbose
+            gitleaks git --config config/gitleaks.toml --log-opts="${BASE_MERGE}..HEAD" --no-banner --redact --verbose
-            gitleaks git --no-banner --redact --verbose
+            gitleaks git --config config/gitleaks.toml --no-banner --redact --verbose
# .github/workflows/deploy.yml (Apply migrations step)
-        run: npx drizzle-kit migrate
+        run: npx drizzle-kit migrate --config=config/drizzle.config.ts
```

Companion non-workflow changes in that same PR: rename
`.gitleaks.toml` -> `config/gitleaks.toml` and `drizzle.config.ts`
-> `config/drizzle.config.ts` (schema/out paths stay root-relative,
precedent `config/drizzle.sechub.config.ts`); point
`package.json` db:migrate:local/db:migrate:remote/db:generate,
`scripts/docker/config.mjs` buildMigrateArgs,
`scripts/ci/deploy/worker.mjs` migrate, and
`tests/gitleaks_allowlist_1762.test.ts` at the config homes; drop
`/app/drizzle.config.ts` from the Dockerfile runtime COPY and
`!drizzle.config.ts` from `.dockerignore` (`config/` is already
copied/allowed whole); shrink both residuals out of
`config/root-layout.json` and update the generated root contract.

Automated Docker live proof (#8614): `npm run proof:live` runs `scripts/ci/deploy/live-proof.mjs` against the rebuilt compose system — generated OpenAPI/Scalar schemes, served MCP catalogue set-equal with MCP protocol listing, auth fail-closed, JSON evidence, issue-ready failure summary for the Docker CI failure loop (#8548/#8549). Selectable suites (#8744): `--suites api,mcp,ux` all/one/some, unknown/empty fails closed, selection recorded in evidence; server-side surface proof only, journeys are IVV-profile scope (surface map in `docs/architecture/solution/supraivv-solution.md`). SupraIVV owns the verdict; no parallel gate. Canonical live-proof specification: `docs/supra/supraivv.md` (P0 #9061) — pointer only here.

### Zero-approval closure (#8818, Mars 2026-12-26)

Superseded closure: zero approval, builder self-close on verifier
PASS, bundle audit record only, discard exceptions fail closed
until harvested/proven absorbed. Structured Supersedes dispatch
posts a verdict per declared old PR. Policy:
`config/ci/pr-closure.json` closure; logic
`scripts/ci/pr_closure/`. Stale-base/composed-delta absorption (#8878): historical-blob on main plus evolved current blob, or successor-touched added-lines covered in successor merge tree; sensitive paths never weakened, remainder fail-closed. The generated-only watchdog leg reads each change record's path (#9061: dict records passed to the path predicate raised AttributeError and the sweep reopened proven closures).

One preflight home in CI (CPO #8827 home, COO differential): `scripts/ci/full-verification.mjs` composes the config-declared steps in `config/full-verification.json` locally and in SupraOps QA. The pr-preflight step (`scripts/ci/pr-preflight.mjs`, the Policy Gate predictor) receives the real PR title/body/labels through config-declared substitution (`{bodyFile}`/`{title}`/`{labels}`/`{base}`/`{head}` from `--body-file/--title/--labels/--base/--head`); a step declaring `skipIfMissing: ["bodyFile"]` is a named skip when no PR body file exists, never a false failure; in CI the exact PR body/title/labels are derived from the pull_request event payload, so policy (Policy Gate directly; typecheck/related/format are separate steps) and pr-preflight run for real on PRs (#8721). The predictor also runs the checks ported from the COO local preflight script into this one home: merge-tree vs current base (the merge the queue performs), outcome-catalog union + pin when the slice touches the catalog, and migration-registry duplicates/lost versions when the slice touches the registry — guards key on slice-touched paths, checks compare against current main. The journeys-dry step runs `live-proof.mjs --suite journeys --dry-run`: dry-run validates suite selection and discovers journey specs (`tests/supra/supraivv/playwright/specs/journeys/*.spec.ts`) from the repo with no base URL or network, failing closed on zero specs or an unknown suite. No second/private preflight home; workflow YAML names the steps, script/config carry the behavior. Format check (`scripts/supraops/format-check.mjs`) reads `config/prettierignore`: pre-existing unformatted files touched only for a narrow fix are named there with the reason and removal slice (#8988), never whole-file reformatted inside an unrelated PR.

## Remaining workflows/scripts (#8758 slice 5)

Pointer only — SupraOps phase sections in
[`docs/supra/supraops.md`](../../../supra/supraops.md) are the sole
home for delivery rules; this reference records machinery homes:
`scripts/ci/enrollment/`, `scripts/ci/security/`, `scripts/ci/load/`,
`scripts/ci/shared/`, `scripts/ci/deploy/postdeploy-seed.mjs`, policy
`config/ci/enrollment.json` + `config/ci/security.json`; qa/metrics/
generate/docker/scaffold/preflight splits under their script homes.
Old paths deprecated/archived path-mirrored, no bridges.

## Docker image build gate (#8548)

Required `Docker image build (compose)` job: `docker compose config --quiet` + `docker compose build suprahub`, needs load-environment, skipped only docs-only/tree-dedup, wired into required aggregator `Test & Build (Node 22) [PROD]`. Parameters externalized in `config/ci/quality-gates.json` (`ci.docker.composeFile`, `ci.docker.service`, `ci.timeoutsMinutes.dockerBuild`). Staged workflow: `docs/ci-staged/ci-8548-docker-build.yml`, installed to `.github/workflows/ci.yml` via owner GUI (connector lacks workflows permission).

Historical-lines absorption (#8900): `bundle_mechanical` proves `main-absorbed` when every substantive old added line was present at the same path in current main or its ancestor history (first-parent merge diffs) and current main evolved to a different blob; never-on-main delta and sensitive absent-import outcomes fail closed. #8070 remainder after #8882: 190 discard exceptions.

PR closure watchdog harvest self-close (#8866): `scripts/ci/pr_closure/workflow_watchdog.py` `_harvest` verifies merged successor + open `Harvested:`/`Residue:` issue; structured refs parse via `--parse-harvest-refs`.

Naming: one normative home `docs/architecture/standards/naming-standard.md` (Equity not Stock); Policy Gate capability-definition pointers cite `docs/architecture/solution/suprahub-solution.md`, AIS archived #8812.

SupraOps QA gen-check step (#7827 PR-zero): `scripts/ci/gen-check.mjs` was archived while the SupraOps QA workflow step and the `config/full-verification.json` gen-check step still called it, breaking CI on main. It is restored live as the one named gen:check gate, deriving the generator set from package.json `gen:all` at run time (no hand-copied list, no parallel producer); drift fails closed with per-generator GEN_CHECK_PASS/FAIL lines.

- Generator machinery: `src/supra/suprakit/generators/operations/generate-operations.mjs` (extracted #9170) scans `*_DOOR_DEFINITIONS` under `src/supra/**`, enforces view-operation route parity, and clones frozen definitions; `gen:check` fails closed on drift between definitions and generated client/manifest/census. Policy Gate check (r) named-retirement parsing accepts `.tsx` manual paths (#8157).

SupraOne proof machinery (#8719/#8290): `scripts/generate/generate-supraone-proof.mjs` joins the one `gen:all`/`gen:check` set and consumes the existing `scripts/ci/archive-census.mjs` census; the generated artifact `src/generated/supraone-proof.generated.json` and the census baseline `config/archive-census-baseline.json` regenerate in the same PR that moves the counts, and SupraOps QA gen-check fails closed on drift.

Double-archive pairing (#7827): Policy Gate pairs deletion of `archive/archive/X` with the existing single-archive home `archive/X` on head by path; the double prefix is never a canonical home, so version drift between archived copies does not block duplicate retirement.

DB evolution baseline adoption (#8399, harvest #8966): baseline regenerated under same tag (journal length equal, hash stale) adopts journal on schema fingerprint equality (normalized quoting/`IF NOT EXISTS`), backup first, data preserved; differing fingerprint fails closed naming objects. Proof cases: baseline-regenerated, baseline-regenerated-data-preserved, plain-vs-idempotent, stale-diverged.

- Baseline regen gate in Policy Gate workflow: scripts/data/regenerate-baseline.mjs --check --base origin/main; data scripts home scripts/data/ (#8399, #CDO-mha7).

Policy Gate check (ab) (#9035): capability-touching diffs declare owning capability + owner-consultation reference; added legacy/data-migration intruders fail by name.

## Playwright machinery paths (#7772, owner 2026-12-30)

`config/playwright.config.ts` testDir
`tests/supra/supraivv/playwright/specs`, snapshotPathTemplate into
`tests/supra/supraivv/playwright/fixtures/`, outputDir
`tests/supra/supraivv/playwright/proof/test-results`;
`config/ci/quality-gates.json` baselineDir/captureDir/proofDir and
`ci.ivv.journeyDir` name the same three folders. Journey discovery
(`scripts/ci/deploy/live-proof-support.mjs`) defaults to
`tests/supra/supraivv/playwright/specs/journeys`. Proof artifact is
generated every run and gitignored; workflow artifact-upload path
update to the proof folder is owner GUI residue.
Policy Gate check (r) (#7772) classifies `tests/supra/supraivv/playwright/**/*.spec.ts` as Playwright acceptance/journey.

## Standards allow for legacy navigation route id (owner 2026-12-30)

Policy Gate check (ac) reads `standards` from the trusted base, so a
named allow must land before a PR whose generated navigation catalogs
carry the existing `stock-hub` route id. The allow
`nav-generated-legacy-stock-hub-route` in
`config/full-verification.json` names only the `stock-hub-naming` rule
and the generated catalogue/nav-config paths, with reason and expiry;
it authorizes no new StockHub naming and expires with the EquityHub
route rename successor.

## Playwright real baseline machinery (#7772)

Universe: `stateUniverse()`/`baselineManifest()` in
`scripts/ci/selection/playwright-route-universe.mjs` from
nav-config; spec `baseline.spec.ts`; manifest
`tests/supra/supraivv/playwright/fixtures/baseline-manifest.json`;
config `ci.playwright.baseline` in `config/ci/quality-gates.json`.
Fail-closed codes: `BASELINE_FIXTURE_MISSING`, `BASELINE_DIFF`,
`BASELINE_GEOMETRY_FAILED`, `BASELINE_SIGNED_IN_SESSION_MISSING`,
`BASELINE_PROOF_INCOMPLETE`. Advisory rendered tracking is retired;
screenshot/geometry/action failures fail the Playwright job.
Enrollment required-by-name remains governed by
`config/ci/enrollment.json` — Playwright blocks merge only when its
check name is in `requiredChecks` and green by name.
