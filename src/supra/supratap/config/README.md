# SupraTap config/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
All SupraTap configuration as data in ONE place (SupraSet discipline): definitions, defaults, parameters, deadlines, retention policy — seeded to D1, UX-manageable, one resolution path; executable code holds logic only, missing configuration refuses by name.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `src/supra/supratap/feed/config/feedJobConfig.ts`
- `src/supra/supratap/feed/config/feedJobResidency.ts`
- `src/supra/supratap/feed/config/feedJobTimeouts.ts`
- `FEED_JOB_DEFAULTS inside src/supra/supratap/feed/pipeline/feedJobs.ts (and its readers in feed/catalog/feedPipelineJobs.ts, src/agents/scheduledTasksPipeline.ts)`
- `src/config/yahooDataMode.ts`
- `src/services/quoteSourceSetting.ts`
- `inline caps: dataset keep-count in feed/adapters/d1FeedDatasetAdapter.ts, freshness caps in src/trading/indexMembership.ts`

## #7553 slice
Configuration-consolidation slice: the seven feed-path config places collapse here; no artificial limits, deadlines become externalized policy.

## Must NOT live here
Logic, seed row content (seeds/), another capability's values (SupraSet owns resolution; Tap owns only its own definitions), code defaults or fallback literals.
