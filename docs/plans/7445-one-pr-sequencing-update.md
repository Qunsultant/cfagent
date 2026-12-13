# #7445 — sequencing update: remaining timeouts families as ONE PR

Prepared 2026-12-09 evening, after slice 1 merged. Ready to post as an edit to
program issue #7445 — nothing has been posted, nothing has been started.

## Owner decision (2026-12-09 19:20:15 EST)

> "Fold the remaining catalogue families into one PR after slice 1."

This supersedes the one-family-per-slice sequencing in the current #7445 body
(investigation recommendation, carried into the program body before filing).
Slice 1 has now merged, so this update is the next step before any further
catalogue work starts. No build starts until the owner discusses it.

## What changed since the program body was filed

- Slice 1 (#7446) merged as PR #7478, 2026-12-09 19:34:02 EST — `config/timeouts.ts`
  with the test family only (34 bounds, `vite.config.ts` re-pointed, 8-test
  pin/census suite), CI fully green, 27,500 tests passed locally across 4 shards.
- The queue merged #7478 on its earlier enrollment, 6 seconds before the owner's
  "Merge #7478 now" tap — the outcome matches the approval exactly.
- Deploy is paused (PR #7432), so no Deploy run fired and no Deploy green is claimed.
- Issue #7446 stays OPEN; §15 + close need separate owner approval.

## Revised sequencing (replaces the "one slice per family" block)

Remaining families — feed, stage, chatAwait, research, turnStep, polling, retry,
workflow — go as ONE issue and ONE PR after slice 1, not one slice each.

- One sub-issue under #7445 covering all eight remaining families.
- One branch, one PR, one CI cycle.
- Each family's existing table moves into `config/timeouts.ts`, never copied;
  each old module is deleted as its family moves, so no value ever lives in two places.
- Workflow YAML `timeout-minutes` stays pinned to the catalogue by the census test
  (YAML cannot import the module).
- The investigation's reasoning for slicing (large diff, one CI cycle, rebase churn)
  is noted and set aside by the owner's explicit direction; the remaining families
  are mostly re-pointing imports because the feed, stage, and retry tables already
  exist separately.

## Text to replace in the #7445 body

- **Size:** "Large — program-sized; one catalogue module + one family per slice,
  each its own sub-issue and PR (gitops §5)." →
  "Large — program-sized; one catalogue module, slice 1 per-family, remaining
  families as one issue + one PR (owner direction 2026-12-09 19:20 EST)."
- **Scope, "Included" intro:** "one slice per family, each its own sub-issue + PR
  under this program (slice order below)" →
  "slice 1 per-family (#7446, merged as #7478); remaining families as one
  sub-issue + one PR (order below)."
- **Scope, "Sequencing":** "consolidate one family per slice with its tests green,
  deleting the old module as each family moves so no value ever lives in two
  places. End state: one file, zero timeout literals outside it (except workflow
  YAML, pinned by census)." →
  "consolidate the remaining eight families in one PR with its tests green,
  deleting each old module as its family moves so no value ever lives in two
  places. End state: one file, zero timeout literals outside it (except workflow
  YAML, pinned by census)."

Everything else in the #7445 body stands unchanged: the problem, regressions
analysis, Recommendation Option A (`config/timeouts.ts`, one env knob per value,
fail-closed resolvers, feed-knob idiom), exclusions (broker/client timeouts,
cron schedules), acceptance criteria, and dependencies.

## Not started, not decided here

- The one-PR follow-up issue is NOT filed and the PR is NOT started.
- Next stockscr slice #7354 is also waiting for discussion; it is a separate
  decision, not bundled with this one.
- #7381 (PR #7442, still conflicted) still holds the merge window; its
  close-and-reopen vs hold decision is still owed and is separate from this update.
