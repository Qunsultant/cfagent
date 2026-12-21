# CI/CD machinery reference

**Companion to [`gitops.md`](../../agents/gitops.md).** gitops.md is the rulebook — what
must happen before, during, and after a merge. This document is the machinery
reference — which workflows implement those rules, what parameters drive them,
and how to change or roll back each piece. Where the two disagree, gitops.md
wins on policy; this document wins on machinery facts (and the census pin,
`tests/cicd_docs_census.test.ts`, fails CI when this document's facts drift
from the files on disk).

**Issue:** #7712 (parameterized delivery machinery, under SupraPod program
#7697). **Last verified:** 2026-12-13.

## Purpose

Delivery machinery is parameterized end to end: behavior that used to be
hard-coded in workflow YAML (above all the merge method) lives in config
files under `config/`, read from the default branch so a PR cannot widen its
own eligibility. One config value decides the merge method; one config file
defines every watchdog target; 13 workflow files carry the whole pipeline.
This document records that machinery so a change to any of it starts here,
not from reading 13 YAML files.

## Workflow census

Every file in `.github/workflows/`, plus retired files kept for the record.
The pin test parses this table: the first column is the file path, `Status`
is `active` or `retired`, active rows must match `.github/workflows/*.yml`
on disk exactly, and retired rows must match the `*.deprecated` files in
`.github/workflows/` plus everything under `archive/workflows/`.

| File | Workflow name | Purpose | Triggers | Required check | Owning lane | Status |
|---|---|---|---|---|---|---|
| `.github/workflows/ci.yml` | Continuous Integration & Test Verification | Quality way suprahub-SW-21 / affected-test CI (#7748): capability test suites mirror source homes (`tests/supra/<capability>/` ↔ `src/supra/<capability>/`, migrating on touch); dependency review, env load + tree-dedup + diff classification, fast gates always, 4-shard tests (affected selection via scripts/ci/select-affected-tests.mjs, fail-safe full fallback for cross-cutting/unknown/large diffs), Playwright + coverage in full mode only, aggregator; nightly schedule + dispatch always full suite | pull_request, merge_group, workflow_dispatch, schedule (nightly full) | Load Active Environment; Test & Build (Node 22) [PROD] | Fleet delivery machinery (TekHub-stewarded) | active |
| `.github/workflows/policy-gate.yml` | Policy Gate | gitops policy as code: linked issue, lane label, hashtag, changelog, §9 lines; evaluator runs from trusted main (#2556) | pull_request, merge_group | Policy Gate | Fleet delivery machinery (TekHub-stewarded) | active |
| `.github/workflows/codeql.yml` | CodeQL | SAST gate (javascript-typescript), docs-only fast path, weekly full scan | pull_request, merge_group, workflow_dispatch, schedule (Mon 06:17 UTC) | Analyze (javascript-typescript) | CISO (SecHub) interest; fleet-shared gate | active |
| `.github/workflows/gitleaks.yml` | Secret Scanning | Secret-scan gate (diff scan) + nightly full-history backstop | pull_request, merge_group, schedule (daily 04:23 UTC), workflow_dispatch | Gitleaks secret scan | CISO (SecHub) interest; fleet-shared gate | active |
| `.github/workflows/auto-merge-trusted.yml` | Auto-merge trusted PRs | Labels eligible PRs, enrolls in the merge queue when the gating rollup is green; watchdog re-enroll on check completions | workflow_run (the four gates), check_run, check_suite, pull_request, workflow_dispatch | — | Fleet delivery machinery (TekHub-stewarded) | active |
| `.github/workflows/auto-ready-drafts.yml` | Auto-ready draft PRs | Marks eligible drafts ready when the full gating set is green on the head SHA (#4315) | workflow_run, schedule (*/5 backstop), workflow_dispatch | — | Fleet delivery machinery (TekHub-stewarded) | active |
| `.github/workflows/watchdog.yml` | Watchdog | One parameterized sweep replacing the four former schedule sweeps: workflow-failure watch, CodeQL stale-check watch, security-findings watch, dependency audit (targets in `config/watchdogs.json`) | schedule (*/15), workflow_run (CodeQL), push (main, deletion watch), workflow_dispatch (optional target/before inputs) | — | Fleet delivery machinery (TekHub-stewarded) | active |
| `.github/workflows/pr-closed.yml` | PR closed handlers | Both PR-closed handlers: merged → §17 issue reconciliation (closing keywords incl. former repo slug, #4565); closed unmerged → anti-work-loss verify/alert/reopen-or-salvage (#3437). Base-branch scripts only | pull_request_target [closed], workflow_dispatch | — | Fleet delivery machinery (TekHub-stewarded) | active |
| `.github/workflows/conflict-label-workflow.yml` | Label conflicted PRs | Detection-only `has-conflicts` label on confirmed-conflicting PRs (#1853) | push (main), pull_request [synchronize, reopened], workflow_dispatch | — | Fleet delivery machinery (TekHub-stewarded) | active |
| `.github/workflows/deletion-watchdog.yml.deprecated` | Deletion watchdog | Retired: consolidated into `watchdog.yml` (`watch-deletions` job, #6578); backstop for file deletions landing on main (#1894) | — (never runs) | — | Fleet delivery machinery (TekHub-stewarded) | retired |
| `.github/workflows/deploy.yml` | Deploy NextGenTP | Build & deploy to Cloudflare, secret sync, release tag, post-deploy QA; binds to the queue-validated tree via push to main (#7096) | push (main), workflow_dispatch | — | TekHub (CTO) | active |
| `.github/workflows/ops-dispatch.yml` | Ops dispatch | Manual operator utilities behind one dispatch with an `operation` choice: D1 regeneration (literal `REGENERATE` confirm gate, #7375) and external MCP schema probe (PROD environment secret) | workflow_dispatch (operation choice) | — | Fleet delivery machinery (TekHub-stewarded) | active |
| `.github/workflows/cobit-scorecard.yml` | Governance scorecard | Monthly governance scorecard posted to epic #1872 (#1893) | schedule (1st, 14:00 UTC), workflow_dispatch | — | CISO (governance) | active |
| `.github/workflows/auto-update-prs-app.yml.deprecated` | Auto Update Open PRs | Retired legacy branch updater: manual-only since the queue landed; enrollment duplicated in `auto-merge-trusted.yml`; its merge-commit branch updates were the #1748 hazard. Inert (`.deprecated` suffix — GitHub Actions runs only `.yml`/`.yaml`) | — (never runs) | — | Fleet delivery machinery (TekHub-stewarded) | retired |
| `.github/workflows/ci-failure-self-heal.yml.deprecated` | Workflow Failure Watch | Retired: superseded by `watchdog.yml` (`workflow-failures` target, #7712) | — (never runs) | — | Fleet delivery machinery (TekHub-stewarded) | retired |
| `.github/workflows/codeql-stale-watchdog.yml.deprecated` | CodeQL stale-check watchdog | Retired: superseded by `watchdog.yml` (`codeql-stale` target, #7712) | — (never runs) | — | Fleet delivery machinery (TekHub-stewarded) | retired |
| `.github/workflows/secops-findings-watch.yml.deprecated` | Security Findings Watch | Retired: superseded by `watchdog.yml` (`security-alerts` target, #7712) | — (never runs) | — | Fleet delivery machinery (TekHub-stewarded) | retired |
| `.github/workflows/dependency-audit.yml.deprecated` | Scheduled Dependency Audit | Retired: superseded by `watchdog.yml` (`dependency-audit` target, #7712) | — (never runs) | — | Fleet delivery machinery (TekHub-stewarded) | retired |
| `.github/workflows/close-merged-issues.yml.deprecated` | Close merged issues | Retired: superseded by `pr-closed.yml` (`close-merged` job, #7712) | — (never runs) | — | Fleet delivery machinery (TekHub-stewarded) | retired |
| `.github/workflows/pr-closure-watchdog.yml.deprecated` | PR Closure Watchdog | Retired: superseded by `pr-closed.yml` (`closure-watchdog` job, #7712) | — (never runs) | — | Fleet delivery machinery (TekHub-stewarded) | retired |
| `.github/workflows/d1-regenerate.yml.deprecated` | Regenerate D1 | Retired: superseded by `ops-dispatch.yml` (`d1-regenerate` operation, #7712) | — (never runs) | — | Fleet delivery machinery (TekHub-stewarded) | retired |
| `.github/workflows/probe-public-mcp-schema.yml.deprecated` | Probe external MCP Schema | Retired: superseded by `ops-dispatch.yml` (`probe-public-mcp-schema` operation, #7712) | — (never runs) | — | Fleet delivery machinery (TekHub-stewarded) | retired |
| `archive/workflows/main-audit.yml.deprecated` | Main audit | Retired: superseded by the protectmain ruleset (direct pushes impossible); inert, archive-moved out of the workflows directory | — (never runs) | — | Fleet delivery machinery (TekHub-stewarded) | retired |
| `archive/workflows/self-heal-fixer-nocopilot.yml.deprecated` | Self-heal fixer (no-Copilot stub) | Retired inert no-op stub, superseded by the Muse fixer pollers (#7096); archive-moved out of the workflows directory | — (never runs) | — | Fleet delivery machinery (TekHub-stewarded) | retired |

Consolidated away by #7712 (functions preserved, files removed):
`ci-failure-self-heal.yml`, `codeql-stale-watchdog.yml`,
`secops-findings-watch.yml`, `dependency-audit.yml` → `watchdog.yml`;
`close-merged-issues.yml`, `pr-closure-watchdog.yml` → `pr-closed.yml`;
`d1-regenerate.yml`, `probe-public-mcp-schema.yml` → `ops-dispatch.yml`.

## Parameters

Two config files drive the machinery. Both are read from the default branch
(trusted-config pattern): a PR editing them changes behavior only after it
merges. Change procedure for every key below: edit the JSON in a normal PR,
update this section in the same PR (the census pin enforces it), merge
through the queue.

### `config/auto-merge.json`

The single source for both merge-pipeline halves (`auto-merge-trusted.yml`,
`auto-ready-drafts.yml`) and for the delivery-state scripts
(`scripts/prDeliveryState.mjs`, `scripts/verify-before-merge.sh`).

| Key | Allowed values | Current value | Effect |
|---|---|---|---|
| `_comment` | free text | (file header) | Documents the file's role; no behavioral effect |
| `label` | string (label name) | `auto-merge` | Label applied to PRs eligible for automation |
| `sweepLimit` | positive integer | `100` | Maximum PRs evaluated per enrollment sweep |
| `_excludedAuthors_comment` | free text | (rationale note) | Documents why `excludedAuthors` exists; no behavioral effect |
| `excludedAuthors` | array of author logins | `app/dependabot`, `dependabot[bot]` | PRs by these authors are never labelled, flipped ready, or enrolled (Dependabot updates need a human decision) |
| `gatingWorkflows` | array of workflow names | Continuous Integration & Test Verification, Policy Gate, CodeQL, Secret Scanning, Auto-merge trusted PRs | The gating set that must be green on the head SHA before ready-flip/enrollment |
| `mergeMethod` | `REBASE` \| `SQUASH` \| `MERGE` | `SQUASH` (owner flip 2026-12-15, #7712) | Queue default method. Must match protectmain queue method. |
| `allowedMergeMethods` | array | `[SQUASH, REBASE]` | Methods ruleset permits; auto-merge request outside this set is dead (see `deadMethodHandling`). |
| `deadMethodHandling` | `disable-and-enroll` \| `ignore` | `disable-and-enroll` | What to do with a dead auto-merge request: disable it, then enroll the PR via `enqueuePullRequest` (the queue entry is the enrollment; see Merge method + queue behavior) |
| `branchUpdateMode` | `queue` \| `update-branch` \| `rebase-required` | `queue` | Who absorbs main movement. `queue`: the queue's `merge_group` rebuild on the latest base is the integration proof; `rebase-required`: the branch head must sit on current main before merge (today's strict `verify-before-merge.sh` gate) |
| `conflictLabelMode` | `confirmed` \| `immediate` | `confirmed` | `confirmed`: label `has-conflicts` only on a confirmed `CONFLICTING` mergeable state (guards against phantom `dirty` flags); `immediate`: label on `mergeable_state == dirty` |
| `squashMessage` | `title-and-body` \| `default` | `title-and-body` | Mirror of the repo squash-commit-message setting, for script/workflow messaging. `title-and-body` preserves the §9 Policy Gate lines and `Fixes #N` in main history |
| `_mergeMethod_comment`, `_deadMethodHandling_comment`, `_branchUpdateMode_comment`, `_conflictLabelMode_comment`, `_squashMessage_comment` | free text | (per-field rationale notes) | Each documents its sibling field above; no behavioral effect |

### `config/watchdogs.json`

One entry per watch target for `watchdog.yml`. A new watch is a config
entry, not a new workflow.

Top-level keys: `_comment` (free-text header, no behavioral effect) and
`targets` (array of target objects).

Each target object carries:

| Field | Meaning |
|---|---|
| `id` | Stable target identifier; also the per-target concurrency group suffix (`watchdog-<id>`) |
| `kind` | Target kind, selecting the job that evaluates it: `run-failures`, `stale-check`, `security-alerts`, `command` |
| `cadenceMinutes` | Minimum minutes between evaluations of this target; the workflow ticks every 15 minutes and evaluates targets whose cadence has elapsed (conditions are timestamp-based, so GitHub schedule throttling is harmless) |
| `labels` | Issue labels applied to issues this target files |
| kind-specific fields | Flat per-target fields (vocabulary below); the dedupe contract (marker/key that makes re-filing the same finding impossible) is stated per target in the Watchdog contracts section |

Current targets:

| Target `id` | `kind` | Cadence | Watches | Action |
|---|---|---|---|---|
| `workflow-failures` | `run-failures` | 15 min | Every workflow's completed runs on main (20-minute window, excludes the watchdog itself) | Files a `[QA self-heal]` issue (labels `self-heal`, `ci-failure`) + OTEL alert POST; dedupe key = run URL + attempt in the issue body |
| `codeql-stale` | `stale-check` | 15 min | Open PRs' check runs: the backend `CodeQL` check stuck QUEUED >900s while `Analyze (javascript-typescript)` succeeded | Re-triggers `codeql.yml` once + PR comment; still stuck → escalation issue; dedupe = marker comment naming the head SHA |
| `security-alerts` | `security-alerts` | 360 min | Open security alerts (code-scanning primary; secret-scanning + Dependabot attempted, token-limited) | Files one `[SecOps self-heal]` issue per alert (labels `self-heal`, `security`), cap 25 per run; closes the issue when the alert is fixed/dismissed; dedupe marker `<!-- secops-alert:<source>:<n> -->` |
| `dependency-audit` | `command` | 10080 min (weekly) | npm advisories via `npm audit --audit-level=high` | On failure files an issue (labels `self-heal`, `dependency`) instead of a bare red run |

Kind-specific field vocabulary (flat on each target): `windowMinutes`
(lookback window), `excludeSelf` (skip the watchdog's own runs),
`otelAlert` (POST the OTEL alert on filing), `check` (check-run name
watched), `prerequisiteCheck` (check that must have succeeded),
`staleAfterSeconds` (staleness threshold), `retriggerWorkflow` (workflow
re-run once), `maxRetriggers` (retrigger cap before escalation), `sources`
(alert sources), `cap` (max issues per run), `closeOnResolve` (close the
filed issue when the condition clears), `runOnWorkflowRun` (also evaluate
on CodeQL completion), `command` (shell command for `command` targets;
failure files the deduped issue and fails the job).

## Merge method + queue behavior

- **Enrollment is the queue entry.** `auto-merge-trusted.yml` enrolls via
  the `enqueuePullRequest` GraphQL mutation; the queue owns the merge
  strategy. A GitHub auto-merge request (`gh pr merge --auto`) is **not**
  enrollment: it records the repository default method and, when that
  is outside `allowedMergeMethods`, can never merge — a dead request. With
  `deadMethodHandling: disable-and-enroll`, the enrollment workflow
  disables dead requests and enqueues the PR properly.
  `scripts/prDeliveryState.mjs` names the state from `mergeMethod`.
- **Grouping.** The protectmain queue groups entries (ALLGREEN) up to the
  ruleset's max group size; grouped entries share one `merge_group` build,
  so a tree conflict between grouped PRs ejects the group. Coordinated
  merge windows set max group size 1 (owner setting) to remove cross-PR
  coupling where it matters.
- **Required checks in the queue.** Each gate workflow handles
  `merge_group`, so the exact tree that lands is the tree CI proved.
- **Bypass.** Organization admin is on the protectmain bypass list
  (emergency path). A bypass merge uses the ruleset's allowed method.
- **Flip executed (REBASE → SQUASH default, REBASE allowed), 2026-12-15 (#7712).** Ruleset allowed methods Rebase+Squash, queue Squash (verified merging PR #7752); config `mergeMethod: "SQUASH"`, `allowedMergeMethods: [SQUASH, REBASE]`, `branchUpdateMode: "queue"`. Observe enrollment rate, `merge_group` CI, squash bodies carrying §9 lines + `Fixes #N`.
- **Rollback** is the same window in reverse: settings back, config values
  back (`mergeMethod: "REBASE"`, `branchUpdateMode: "rebase-required"`).
  No workflow edits either way — that is the point of parameterizing.

## Required checks vs ruleset protectmain

Ruleset `protectmain` requires five checks. Required-check identity is
(workflow, job name): renaming a gate job breaks the ruleset match, which
is why the four gates stay four workflows and #7712 renames no job.

| Required check | Producing workflow | Job |
|---|---|---|
| Load Active Environment | `ci.yml` | `load-environment` |
| Test & Build (Node 22) [PROD] | `ci.yml` | `test-and-verify` |
| Policy Gate | `policy-gate.yml` | `policy-gate` |
| Gitleaks secret scan | `gitleaks.yml` | `gitleaks` |
| Analyze (javascript-typescript) | `codeql.yml` | `analyze` |

The census pin parses the job `name:` fields of the four gate workflows and
asserts these five names match, so a job rename fails CI in the PR that
causes it instead of silently un-gating merges. Any future gate
consolidation must edit the ruleset's required-checks list in the same
drained-queue window.

## Watchdog contracts

`watchdog.yml` runs one job per target kind, each with its own
least-privilege permissions — consolidation must not union permissions into
one job. Top-level `permissions: {}`.

| Job (kind) | Permissions | Contract preserved from the pre-#7712 sweeps |
|---|---|---|
| `run-failures` | actions:read, issues:write | `[QA self-heal]` title prefix, labels `self-heal` + `ci-failure`, dedupe by run URL + attempt, OTEL alert POST |
| `stale-check` | contents:read, pull-requests:write, issues:write, actions:write | One re-trigger of `codeql.yml` + marker comment naming the head SHA, then escalation issue |
| `security-alerts` | contents:read, issues:write, security-events:read | `[SecOps self-heal]` title prefix, labels `self-heal` + `security`, dedupe marker `<!-- secops-alert:<source>:<n> -->`, cap 25/run, close on resolve |
| `command` | contents:read, issues:write | Weekly `npm audit --audit-level=high`; failure files an issue (labels `self-heal`, `dependency`) |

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

| Path | Owning lane | Enforcement |
|---|---|---|
| `.github/` (workflows, ruleset-adjacent files) | Fleet delivery machinery (TekHub-stewarded) | Policy Gate + census pin (`tests/cicd_docs_census.test.ts`); workflow files land via the web-UI path |
| `config/auto-merge.json`, `config/watchdogs.json` | Fleet delivery machinery (TekHub-stewarded) | Census pin (every key documented here); read from default branch |
| `scripts/ci/` | Fleet delivery machinery (TekHub-stewarded) | Policy Gate evaluates from trusted `origin/main` (#2556) |
| `docs/agents/` (incl. `gitops.md`); this file (`docs/architecture/infrastructure/cicd.md`) | Fleet (gitops is the single home for delivery rules, §22) | Policy Gate docs-scope check; census pin for this file |
| `AGENTS.md` | Fleet | Pointer file only; gitops.md governs |
| `src/config/environment.config.json` | TekHub (CTO) | CI gates |
| `wrangler.jsonc` | TekHub (CTO) | CI gates; deploy binds to the queue-validated tree |
| `config/deployment-rollout.json` | TekHub (CTO) | CI gates |
| `tests/*pin*.test.ts` | Owning lane of the pinned surface | The pins themselves run in CI |

**CODEOWNERS decision point (recorded honestly).** `.github/CODEOWNERS`
exists and declares the paths above, every one owned by `@OpenAIMP`. Its
classic purpose — merge-blocking review from distinct human owners per
path — cannot operate here: every lane authors through the single OpenAIMP
account, so a code-owner review would be self-review, which GitHub does
not count; "Require review from Code Owners" cannot be enabled without
blocking all merges. The file's own header records it as "a review-routing
signal, not a gate." **Recommendation (owner decision pending): retire the
file**, replaced by this ownership table. If per-lane GitHub identities
ever exist, CODEOWNERS returns as a real gate under #4078 (gitops already
defers lane-mapped CODEOWNERS there). Until the owner taps the retirement,
the file stays as-is and this table mirrors it; no workflow reads
CODEOWNERS and no ruleset rule depends on it.

## Rollback procedures

- **Merge method:** flip settings + config values back (see Merge method +
  queue behavior). No workflow edits.
- **A consolidated workflow misbehaves:** restore the removed pre-#7712
  file(s) from git history and remove the consolidated replacement's
  targets from `config/watchdogs.json` (or the whole file); dedupe markers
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
  `!scripts/**`, so `config/watchdogs.json` and the parameterized scripts
  enter the build context with no ignore-file change. Layer caching keys
  on `package-lock.json`, method-independent.

## Fully automated delivery

Policy: [gitops.md](../../agents/gitops.md) § Fully automated delivery. Machinery: workflow census + parameters above.

## Selective testing strategy (folded 2026-12-20)

# CI/CD Selective Testing Strategy & Architectural Guidance

## Executive Summary

As software codebases and test suites grow, running the entire test suite on every single feature branch push becomes a major bottleneck for developer velocity and CI cost. Moving to **selective testing** (running only tests affected by changed code) is an effective solution.

However, running limited tests on feature branches introduces potential risk if not paired with appropriate safety gates. This document outlines an architectural framework for executing affected tests, maintaining zero-regression guarantees, evaluating `main` branch test execution policy, and choosing modern Trunk-Based release workflows over intermediate branches.

---

## 1. How to Execute Tests Affecting Changes (Test Impact Analysis)

To run only tests affected by a change, CI pipelines employ **Test Impact Analysis (TIA)** techniques. TIA can be implemented at three levels depending on project maturity:

### A. Static Import Dependency Graph Analysis (Recommended Baseline)
Modern test runners build a module dependency graph during execution or static analysis:
- **Vitest**: `vitest run --changed` (runs tests for modified files) or `vitest related src/utils/math.ts` (runs tests that import modified files).
- **Jest**: `jest --onlyChanged` or `jest --findRelatedTests $(git diff --name-only origin/main...HEAD)`.
- **Monorepos (Turborepo / Nx)**:
  - Turborepo: `turbo run test --filter=...[HEAD^1]` (runs tests in affected workspaces and their downstream dependents).
  - Nx: `nx affected:test --base=origin/main`.

### B. Dynamic Code Coverage Tracing & Predictive Selection (Advanced)
For large or non-JavaScript/TypeScript codebases:
- **Coverage Mapping**: CI tools record line/method coverage for every test during full runs. When a source line changes, CI executes only tests known to execute that line.
- **Predictive Test Selection (PTS)** (e.g. Launchable, Datadog Test Optimization, Gradle Predictive Test Selection): Uses machine learning models to analyze git diffs, historical test results, and file churn to predict and run the top 10% of tests most likely to fail.

---

## 2. Ensuring Operational Health & Preventing Regressions

Executing a subset of tests on feature branches introduces the risk of missing indirect failures (e.g., changes in global state, shared database schemas, unimported side effects, or distant contracts). To guarantee full system health without losing fast developer feedback, adopt a **Multi-Tiered Safety Net Strategy**:

```
 [ Feature Branch PR ] ──► Tier 1: Fast Gate (TIA Affected Tests + Typecheck)
                                │ (Pass)
                                ▼
 [ Merge Queue / Gate ] ──► Tier 2: Integration Gate (Affected Tests + Bite-Proof Pins)
                                │ (Pass)
                                ▼
 [ Main Branch Commit ] ──► Tier 3: Asynchronous Full Test Suite Execution
                                │ (Pass)
                                ▼
 [ Nightly / Scheduled] ──► Tier 4: Full E2E, Performance & Penetration Suite
```

### Key Safety Net Mechanisms

1. **Bite-Proof Invariants & Critical Path Pins**:
   - Always run a mandatory set of **Critical Path Invariant Suites** (e.g., core authentication, payment processing, router/API inventories, database migration sanity) regardless of which files changed.
   - In this repository, for example, route inventory tests (`tests/thin_router_inventory.test.ts`) and security contract pins are always executed to protect core contracts.

2. **Strict Static Type Checking & Linting**:
   - Run global type checks (`tsc --noEmit`) and linter checks on every PR. Static type systems catch a large percentage of cross-module interface regressions instantly without running heavy runtime tests.

3. **Asynchronous Post-Merge Full Suite Runs**:
   - Feature branches run limited tests for fast feedback (< 2–3 minutes). Upon merge into `main`, the full test suite runs asynchronously.

4. **Production Observability & Post-Deploy Automated Verification**:
   - Deploys are protected by automated post-deployment smoke tests (`scripts/qa-smoke.mjs`), canary releases, and error-budget-based auto-rollback mechanisms.

---

## 3. Should We Still Run the Full Test Suite on `main`?

### Decision: **YES, absolutely.**

Even when feature branches perform clean rebases on `main` before merging, running the full test suite on `main` post-merge remains **mandatory**.

### Technical Rationale:

1. **Race Conditions and Semantic Conflicts in Concurrent Merges**:
   - Scenario: Developer A branches from `main` (commit X) and Developer B branches from `main` (commit X). Both rebase and test independently.
   - Developer A merges into `main` first (commit Y).
   - Developer B's PR was tested against commit X. Even if Developer B rebases on Y, if another PR merges right before B, `main` advances to commit Z.
   - When A and B land together, their changes may interact semantically (e.g. Developer A modifies a service function signature, Developer B adds a new call to the old signature). Neither PR failed in isolation, but `main` is now broken.

2. **Environment Context and Secret Security Boundaries**:
   - For security, pull request workflows on untrusted or fork branches often run with restricted secrets (e.g., read-only credentials, mocked API keys) to prevent secret exfiltration.
   - The `main` branch pipeline runs in a fully trusted environment with access to actual staging/integration credentials, validating true end-to-end integration.

3. **Single Source of Truth Protection**:
   - `main` is the canonical reference branch for all production deployments, hotfixes, and new feature forks. Unverified code on `main` risks propagating bugs to all future branches.

4. **Catching Flaky & Environmental Regressions**:
   - Full suite execution on `main` produces historical telemetry to detect flaky tests, memory leaks, or environmental drift before they block developer PRs.

---

## 4. Intermediate Branches vs. Modern Trunk-Based Development

### Recommendation: **Avoid long-lived intermediate branches (`staging`, `develop`). Adopt Trunk-Based Development with Merge Queues.**

### The Problems with Intermediate Branches (`staging` / `develop`):

| Issue | Impact |
|---|---|
| **Environment Drift** | `staging` and `main` inevitably diverge in commit history, making fixes tested on `staging` behave differently when deployed to `main`. |
| **"Merge Hell" & Integration Delays** | Batching multiple feature branches into `develop` delays feedback, complicates bisection, and makes identifying the author of a regression difficult. |
| **Double Overhead** | Developers must manage PRs to `develop`, then secondary PRs from `develop` to `main`, doubling CI runs and code review maintenance. |

### The Superior Modern Approach:

#### 1. Trunk-Based Development with GitHub Merge Queues

```
Feature Branch A ──┐
                   ├─► [ GitHub Merge Queue ] ──► (Validates combined HEAD against current main) ──► [ main ] ──► Deploy
Feature Branch B ──┘
```

- **How it works**:
  - Developers work on short-lived feature branches targeting `main`.
  - When approved, PRs enter the **Merge Queue**.
  - The Merge Queue automatically creates temporary draft merge commits combining `main` with queued PRs in sequence.
  - It runs the required CI test suite on the exact combined state. If a PR breaks the combination, it is removed from the queue without affecting `main`.

#### 2. Progressive Delivery & Feature Flags

- **Decouple Deployment from Release**:
  - Code is merged to `main` and continuously deployed to production behind **Feature Flags** (Dark Launching).
  - New code is tested safely in production by internal users or small canary cohorts before being enabled globally.

#### 3. Ephemeral Preview Environments

- **On-Demand Staging**:
  - Instead of a shared, static `staging` branch, spin up ephemeral preview environments per PR (e.g., Cloudflare Workers preview URLs, Vercel Preview Deployments).
  - Preview environments are automatically destroyed when the PR merges, eliminating intermediate branch maintenance while providing 100% realistic integration testing.

---

## Summary Matrix: Optimal CI/CD Pipeline Architecture

| Stage | Trigger | Test Scope | Goal |
|---|---|---|---|
| **Feature Branch PR** | Push to PR | Affected Tests (TIA) + Typecheck + Lint + Fast Gates | Developer velocity (< 3 mins feedback) |
| **Merge Queue** | PR Approved | Affected Tests + Critical Path Invariant Pins against latest queued `main` | Prevent integration race conditions before landing |
| **Main Branch** | Push / Merge to `main` | Full Test Suite + Production Build + Deployment Verification | Guarantee canonical system operational health |
| **Post-Deploy** | Post Deployment | Automated Smoke Tests + Synthetic Monitoring | Verify live environment health |
| **Scheduled / Nightly** | Cron (e.g. Midnight) | Full E2E, Load Testing, Security Scans, Dependency Audits | Catch slow drift and deep regressions |

