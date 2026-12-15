# Regression Discipline

> Process document under the master index [`process-index.md`](process-index.md) (#7724). Moved verbatim from `gitops.md`; gitops keeps a pointer. This document wins its own domain; gitops wins GitHub-delivery conflicts.

## 18. Regression-prevention discipline

Detection is not prevention. The gate (§10), the pins (§7), and post-merge verification (§11, §17) prevent regressions only when the disciplines below hold. Each is written from a failure observed in this repository.

### 18.1 The gate tests a merge, and the result expires

The required PR check runs against the branch's merge with current `main`, not the branch head alone. A green result is valid only for the merge it tested:

- If `main` advances after the gate run in a way that touches the PR's surfaces — or the branch is updated for any reason — the gate MUST run again on the new merge before merging.
- A pull request MUST NOT merge over a red required check. The only exception is an emergency merge explicitly authorized by the owner, and it creates a restore-green issue in the same action (§18.2).

### 18.2 Post-merge red is the merger's first job

If the post-merge Deploy run on your merge is red:

1. Classify every failure per §10 and record the classification, with its evidence, on the PR and the issue. Never silently, and never by matching failure totals alone — totals can coincide while the failing tests differ.
2. Restoring `main` to green takes precedence over further merges. Unrelated implementation may continue; the remediation is its own issue → PR → merge, however small.
3. A baseline failure (reproduced on the merge's first parent) is recorded and flagged to its owning workstream. "Not mine" is a classification, not a dismissal.

### 18.3 Flake discipline

- A failure may be classified **flaky** only with evidence: the same suite passes standalone on the same tree, and — for merge-time failures — the failure set has been compared against the merge's first parent or a run on unmodified `main`. Without that evidence the failure is unclassified and blocks like any other.
- A CI rerun is a diagnostic, performed once, with the outcome recorded. Rerunning until chance produces a pass is prohibited (§10).
- Suites known to be load-flaky are tracked by name in the issue tracker, each with an owner. The list is a remediation backlog — fix, or quarantine with a tracked issue — never a permanent exemption, and a new flake signature is classified and filed rather than absorbed into the list by habit.
- The quarantine registry is `tests/flaky-quarantine.json` (pinned by `tests/flaky_quarantine.test.ts`); quarantined suites run for signal via `npm run test:quarantine`. Excluding them from the required check is a workflow change and stays in the workflow owner's lane.

### 18.4 Stub honesty

Suites that alias the real runtime (framework or SDK stubs, mocked storage) verify contracts, not runtime behavior. A pull request whose behavior exists only against the real runtime MUST state in its test evidence what covers the runtime behavior — post-deploy QA, the §17 production checks, or a source-level audit of the shipped dependency — and MUST NOT claim runtime verification from stubbed tests alone.

### 18.5 Verify each merge

After each PR merges, verify that its head is included in `main` and inspect the post-merge Deploy run. A merged issue is Done only when its checks are green or failures are classified under §18.2. Other independent work may continue while verification runs. Keep branches synchronized with `main` to avoid unpinned drift (§7, the pin rule).

## 19. Regression assurance: detection, coverage, and enforcement

§18 disciplines the merge gate. This section covers the other two layers of regression assurance — **detection** after merge and the **response** loop — plus the gate-screening checks that sit beside §18.1 and the enforcement that makes all of it more than discipline. Detection is not prevention (§18), and prevention is not complete without detection behind it: a change is regression-safe when all three layers cover the surface it touched.

### 19.1 Detection (after merge)

- Every production deploy MUST be followed by automated smoke verification of the deployed surface. Where the repository provides it, failing smoke sections file tracked issues automatically (cfpay's post-deploy `[QA self-heal]` issues). A deploy whose smoke has not reported is unverified (§17).
- CI and deploy failures on `main` MUST be filed or updated as tracked issues automatically where the repository provides the mechanism (cfagent's `workflow-failures` target in `watchdog.yml`) and MUST be surfaced to the responsible lane within minutes by repository watchers. A red `main` discovered at the next working session is a detection failure.
- Production verification MUST bypass edge caches (a cache-busting request or equivalent). A cached response is not evidence about the new deploy.

### 19.2 Response: the defect loop and fix + coverage

- Defects found by detection go through the fixing lane as issue → branch → PR → green gate → merge, under the same rules as any other change (§5, §6, §11, §18). For cfpay this is the self-heal fixer lane.
- **Fix + coverage is mandatory.** A fix for a defect on a surface no check exercised MUST add the check — test or smoke section — that would have caught it, in the same PR or in a linked follow-up issue filed at the same time. A fix without coverage leaves the hole open for the next change.
- The loop closes only when the check that filed the defect passes again on a later run or deploy; only then does the tracking issue close.
- A production defect outside the loop gets the §18.2 treatment on the record — the failing surface and the diverging change named before a fix is attempted (bisection where the culprit is not obvious).

### 19.3 Gate screening (beside §18.1)

Before merging, the gate MUST also screen for the failure shapes a green suite cannot see:

- **Stale base.** The diff is compared against a fresh base. A branch built on a stale base can delete newer work in a clean, conflict-free merge; deletions reaching far beyond the change's scope are the signature, and they stop the merge.
- **Resolution debris.** The diff and `main` are checked for conflict markers and botched-resolution remnants.
- **Hermeticity.** New and changed tests are screened for live-network calls and dependence on the ambient environment (real credentials, provider availability, runner load). A test that passes only on its author's machine is a future red `main`.
- **Bite-proofed pins.** A new pin or regression test (§7) is demonstrated failing on the tree without the fix and passing with it. A pin that has never been seen red is decoration, not a gate.
- **Landed-state verification.** After merge, the gate verifies every branch commit is present on `main` (§18.5) — a merge record alone is not proof, because a stale PR head can silently drop a late commit.

### 19.4 Enforcement

§18 and this section are discipline until repository settings make them mechanical.

- `main` in every repository under this policy MUST be protected with required status checks covering at minimum the CI test/build job, secret scanning, and Policy Gate, so a red or unfinished pipeline or a PR that violates repository policy cannot be merged by any lane or tool. Where merge volume makes stale-base merges a live risk, the branch MUST also be required to be up to date before merging.
- Enabling or changing branch protection is an owner-side repository setting (§3). Agents MUST record, per repository, whether protection is enabled and which checks are required; a repository without it is an open enforcement gap and MUST be reported as one — never described as covered.
- Until protection is enabled for a repository, every merge in it remains auditable against §18 and this section after the fact. A merge that proceeded over a red or running check outside §18.1's emergency exception is a policy deviation and MUST be recorded on the PR or its issue, with the reason.

### 19.5 Merge queue and multi-lane integration

Manual rebasing does not scale to concurrent lanes: two PRs can each be green on their own base, each be rebased, and still break each other when both land, because no run ever tested their combination. The merge queue is the mechanical answer, and it only works if the workflows cooperate:

- **Owner setting (Settings → Branches → Branch protection rule for `main` → Merge queue):** enable the merge queue with "Require merge queue" (and, once proven, "Only merge non-failing pull requests"). The queue builds a temporary merge commit of each PR against current `main` plus earlier queued PRs and runs required checks on that commit; a PR that fails there never lands.
- **Workflow support (owner step, see below):** `ci.yml` MUST listen for the `merge_group` event, or the queue's validation commits run no checks and the queue gates nothing. Add under `on:` in `.github/workflows/ci.yml`:
  ```yaml
  merge_group:
  ```
  Note: GitHub App / API tokens without the `workflow` scope cannot edit files under `.github/workflows/` (403 "Resource not accessible by integration") — this one-line change must be applied by the owner in the GitHub web UI or pushed from a checkout whose credentials carry workflow scope. Until it lands, the queue gates nothing and the AGENTS.md checklist remains the control. `deploy.yml` stays push-only: a queued merge that lands on `main` triggers deploy via the push event, so deploy does not need a `merge_group` trigger and MUST NOT be a required PR check (it never runs on PRs).
- **Required-check names are fragile by construction:** the CI test job's name embeds the active environment (`Test & Build (Node 22) [PROD]`), which is read from `src/config/environment.config.json`. If that config flips environment, the job name changes and the protection rule's required checks silently stop matching. Whenever `src/config/environment.config.json` changes, the owner MUST re-check the required-check list against the actual job names on the next CI run. The name is a literal `[PROD]` since #6941 (not config-derived), and `tests/required_check_names_pin_7096.test.ts` pins all five required-check names (#7096) — a rename fails the pin instead of silently breaking the ruleset match.
- **Until the queue is enabled**, the AGENTS.md pre-merge checklist is the manual substitute: rebase, re-test on the rebased head, verify the post-merge Deploy run — and treat any merge that skipped those steps as a §19.4 deviation, recorded on the PR.
- **Strict required status checks (issue #4053, owner decision 2026-11-11):** `strict_required_status_checks_policy` is ON in the `protectmain` ruleset, so a stale branch head cannot merge — GitHub requires the branch to be up to date with `main` before merging, and the queue rebuilds the merge group when `main` moves. This is the structural backstop that makes publish-early safe: a branch may be published from any recent base, but only a branch current with `main` can land.

***
