# SupraOps — build

Moved from docs/operations/gitops.md (owner direction 2026-12-21). Capability: README.md in this folder. #CDO-mha7

## 7. Test-driven development

Moved to [`engineering-process.md`](engineering-process.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

## 10. CI/CD: stop-the-line policy

### Required validation

Configure checks appropriate to the repository:

| Area | Examples |
|---|---|
| Code quality | Formatting, linting, type checking |
| Behavior | Unit, integration, end-to-end tests |
| Build | Production build and packaging |
| Security | Secret scanning, dependency and code analysis |
| Supply chain | Lockfile integrity, artifact provenance |
| Product | Accessibility and contract checks |
| AI | Versioned evaluation suite |
| Delivery | Preview/staging smoke tests and migration validation |

Required check names and triggering conditions must be stable and intentional.

### Before opening or readying a PR

Open a draft PR, then run `npm run preflight` from its branch before marking it
ready. It reads the PR metadata and runs, locally, only what CI does not
already prove on the PR head: the GitOps Policy Gate, the fast gates
(typecheck, lint-changed, pin suites, quarantine validation, build), all
configured Vitest shards once, and the same coverage ratchet. The deploy
dry-run and the startup measurement are NOT local preflight steps (#7198):
CI's fast-gates job already proves the deployable Worker bundle
(`wrangler deploy --dry-run`) and enforces the startup size budget
(`scripts/metrics/startup/measure-startup.mjs`, baseline + 5%) on the same head, so running
them locally is pure duplication. Use
`npm run preflight -- --pr <number>` to select a PR explicitly and
`npm run preflight -- --base <ref>` when the intended base is not the remote
default branch. The command reports each gate and failed test names, does not
retry failures, and stops before expensive shards when a fast gate fails. It
requires the Node major version in `.nvmrc` for a CI-equivalent runtime.

The PR and merge queue remain authoritative: all required gates run on the PR
head and the merge-group commit. A local pass cannot guarantee provider or
integration health, and must never be used to bypass a red required check.
Vitest shard jobs publish concise failed-test summaries and attach their JSON
reports; coverage aggregation is skipped when its test shards failed so the
original test failure remains the diagnosis rather than a secondary
missing-coverage error.

### Stuck-run detection (issue #4087)

A run that hangs past its deadline is flagged, not left silent: queue entries, workflow runs, and browser tasks hanging past their deadline get flagged visibly (see #3954 for the detection mechanism). The ruleset browser task that died unnoticed after two hours waiting for a sign-in (2026-11-11) is the shape this catches. Flagging only — the retry decision stays with the lane.

GitHub can consider `skipped` or `neutral` statuses acceptable for required checks. Therefore, configure explicit gating so required tests cannot silently disappear behind conditions. [docs.github](https://docs.github.com/repositories/configuring-branches-and-merges-in-your-repository/defining-the-mergeability-of-pull-requests/about-protected-branches)

### Failure procedure

When a required check fails:

1. Pause merging the affected PR and any PR that depends on its failing result. Unrelated feature work may continue on separate branches.
2. Inspect the failing job and logs.
3. Classify the failure:
   - Change-induced.
   - Existing baseline failure.
   - Flaky test.
   - Infrastructure/provider problem.
   - Permission or configuration problem.
4. Fix the cause or use an approved recovery path.
5. Rerun relevant checks.
6. Verify the final commit’s checks.
7. Record evidence.

Do not repeatedly rerun a known failure until chance produces a pass.

### Main is broken

If `main` is unhealthy:

- Pause merges to `main` until it is healthy; unrelated implementation may continue.
- Link an incident or corrective issue.
- Coordinate ownership.
- Prefer a safe revert or focused repair.
- Restore required checks before continuing.

An unrelated historical failure does not authorize bypassing the gate. Escalate when the repair is outside scope or authority.

### CD boundary

Verify all delivery stages automatically required for that merge.

If production promotion requires separate release approval, verify the pipeline reached its expected approval gate. Do not deploy without permission merely to make a workflow appear fully complete.

A failed required deployment remains blocking; an intentional, documented approval wait is a different state.

***

