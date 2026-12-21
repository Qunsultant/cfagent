# ADR 0048 — Merge-queue auto-rebase for labelled unqueued PRs (platform class)

**Status:** Accepted, owner direction 2026-12-20 23:01 EST.
**Class:** platform (CI/CD). When ADR class folders land (#8058), this
record moves to `adr/platform/` with renumbering and old-number header.
**Related:** #7938 merge-window mechanism, #7940 snapshot ancestry,
#7942 sequence/flag gate, #7712 retired branch updater, #3917 staleness.

## Context

The merge queue builds queued entries on current `main`, but PR heads
awaiting their window are snapshot-pushed and go stale hourly. Lanes
rebased by hand; windows expired; sequence churned. The prior updater
rebuilt every open PR by merge commit and starved required checks
(#7712 retirement). Gitops §11 said no rebase bot; the owner overrode
that for a scoped mechanism.

## Decision

1. Only ready PRs carrying the `auto-merge` label (enrolled/window
   intent), behind or conflicting, and **not queued** are rebased.
   Drafts, unlabelled, excluded-author, and fork PRs are untouched.
2. Rebase only, never merge-commit branch update, never conflict
   auto-resolution. Conflict aborts, names files on the PR, applies
   `has-conflicts`, pushes nothing, changes no enrollment.
3. Push is `--force-with-lease` pinned to the exact head read.
4. The mechanism never enrolls; sequence enforcement stays #7938/#7942.
5. Bounded per run (`maxPerRun`), single-sweep concurrency, App token
   least-privilege, config externalized in `config/auto-merge.json`.
6. Checks re-run on the new head; queue `merge_group` proof unchanged.

## Consequences

Labelled PRs stay mergeable without lane rebase rounds; check churn is
bounded and scoped to window intent. Owner may need to confirm the
GitHub App installation grants contents+pull-requests write (already
used by enrollment) — no new secret. Slack conflict notice stays lane
protocol until a webhook secret is owner-granted; the named PR comment
+ label is the machine record.
