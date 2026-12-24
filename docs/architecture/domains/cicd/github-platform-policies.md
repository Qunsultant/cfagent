# GitHub platform policies register

Status: Active, 2026-12-21. Home:
`docs/architecture/domains/cicd/github-platform-policies.md`, indexed from the process index.
Owner: SupraPod (base platform); verified daily under governance-checklist
row 13.

## Why

GitHub platform settings live only in the settings UI, invisible to code
review. A platform default change can silently disable a guard mechanism
with nothing in-repo to check against. This register is the in-repo record
of every GitHub-side policy this repository depends on: what it is, where
it is set, what breaks without it, and when it was last verified live.
Adding a mechanism that depends on a platform policy requires a row here
in the same PR. A row whose live state differs from this register is a
daily-duty finding, same day.

## Register

| # | Policy | Set where | Required state | Depends on it | Verified |
|---|---|---|---|---|---|
| 1 | Actions event policy: `pull_request_target` allowed for `.github/workflows/pr-closed.yml` | Repo/org Settings → Actions → Policies | Active, scoped to that one workflow file, events `pull_request_target` + `workflow_dispatch` allowed | Anti-work-loss closure watchdog + close-merged-issues (`pr-closed.yml`). Without it every run startup-fails silently (GitHub default block in public repos since 2026-12-02; 146 silent failures 2026-12-13..21) | 2026-12-21, run #148 success |
| 2 | Merge queue ruleset (required checks incl. Policy Gate) | Repo Settings → Rules → Rulesets | Queue enabled, required checks as configured; green + enrolled must merge | All delivery (gitops). Known failure: required Policy Gate stuck "Expected" (empty suite) blocked green enrolled PRs #8011/#8066, 2026-12-20/21 | 2026-12-21, #8083 merged via queue |
| 3 | Actions workflow permissions | Org Settings → Actions → General | As configured; org does not allow Actions to create/approve PRs | Watchdog incident-issue filing (issues: write per-workflow), auto-merge enrollment | 2026-12-21, owner settings review |
| 4 | Fork PR workflow approval | Org/repo Settings → Actions → General | Approval required per configured contributor class | CI safety on fork PRs | 2026-12-21, owner settings review |
| 5 | Artifact/log retention | Org Settings → Actions → General | 90 days (org maximum) | Run evidence for audits; audit within retention window | 2026-12-21, owner settings review |
| 6 | Deploy workflow trigger | `.github/workflows/deploy.yml` + repo variables | Paused since 2026-12-09 (#7431): push trigger off, `deploy_allowed=false` | Post-merge deploy verification (none until owner restores) | 2026-12-21, standing owner ruling |

## Rules

- One row per platform dependency; no row, no dependency.
- `pull_request_target` workflows: exactly one today (`pr-closed.yml`).
  A new one requires its event-policy row and the policy itself before
  merge — never discovered after silent failure.
- Daily duty (governance-checklist row 13) verifies: no
  `startup_failure` runs since yesterday, each row's live state matches,
  watchdog startup-failure incident issues triaged same day.
- Platform changelog changes affecting a row are recorded here with date
  and effect, same day they are noticed.
