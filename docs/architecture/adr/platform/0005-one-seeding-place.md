# ADR 0005 — One seeding place: seed files, one SupraFlo job, DB-first reads

- Formerly: ADR 0047 (flat numbering before 2026-12-20 categorization; now platform 0005, see ../README.md old-to-new mapping)

**Status:** Accepted for filing as ADR 0047 (next number after 0046). Filed with the #7523 PR at owner direction 2026-12-10.
**Carried by:** #7523 (Build one seeding place: seed files, one SupraFlo job, DB-first reads), sub-issue of #7411.
**Related (already decided):** #7422 (file-first feed jobs — the switch `feedJobUseStoredDefinitions`, default OFF; landed on main, NOT rebuilt here); migration `0007_job_definition_seeds.sql` (the deploy-time DDL path for the same rows); supratap-SW-1 (seeding) + supraflo-SW-10 (permanent, no one-time jobs) in `docs/supra/supraway.md`.

## Context

Seed data existed in code but never reached the database: Data Providers showed "No data providers configured" and Feeds showed "Feeds list unavailable" though five providers and 28 feed jobs were declared in constants (`DEFAULT_PROVIDER_SEEDS`, `DEFAULT_CAPABILITY_ROUTES`, `FEED_PIPELINE_CATALOG`). Nothing at Worker boot or deploy called the port seed methods, and every feed run failed on a `listDefinitions()` SELECT from `job_pipeline_definitions` before any provider was reached (#7422's root cause).

The owner corrected the design on the 2026-12-10 voice call: NOT the #7422 file-first switch (already landed — file-only when the switch is OFF), but seed-plus-fallback. The D1 cache is created by a pre-deployment seed job from the files; runtime reads are DB-first with file fallback, so an emptied DB never fails a run.

## Decision

1. **Seed files are the single source.** Seed data lives in seed FILES under the owning capability (`src/supra/supratap/seeds/`): providers (5), capability routes (5), feed jobs (13 parameterized). The door, the MCP `run_feed_job` command, and the UX dropdowns all read the same seeded list — one list, no second catalogue shape. `FEED_PIPELINE_CATALOG` is derived from the seed files.
2. **One permanent SupraFlo job writes them (supratap-SW-1, supraflo-SW-10).** The seeding job (`supraflo-seeding`, one `seed.run` step, R2 residency) reads the seed files and writes the rows into D1 idempotently — a second run writes zero rows — and records one SupraRec ledger row per run. It is a permanent job, not a one-time job: the deploy step, the SupraTik schedule, and the on-demand trigger all dispatch the same definition.
3. **Exactly three triggers.** (1) At deploy as a post-deploy step before serving traffic (`scripts/ci/postdeploy-seed.mjs`, after "Deploy Worker" in `deploy.yml` — a failed seed fails the deploy). (2) On schedule via SupraTik (monthly) for drift repair. (3) On demand from UX (platform admins and tenant admins only). No other trigger exists.
4. **No runtime DB writes.** Seed constants become seed files; every runtime seeding write (ensure-branch `defineJob`, agent/DO bootstrap callers) moves into the seed job. Runtime file fallback stays read-only in-memory composition, never a DB write. Migration 0007 stays the deploy-time DDL path for the same rows; the drift read pins that the rows match.
5. **DB-first reads with file fallback.** The layered definitions store reads D1 first and falls back to the file definitions on a miss; the drift read takes the raw D1 store (never the layered composition, whose fallback would hide every gap) and reports missing / stale / retired-live rows.
6. **Parameterization in this change.** The 15 fixed-universe quotes jobs retire; 13 parameterized jobs remain. The collapse reuses `resolveRunUniverse` + `parameterizedUniverse: true` (#3930/#5955) and the feed family's declared parameters (universe, symbols, sources, dataset). Retired ids/aliases resolve through `RETIRED_FEED_JOB_ALIASES` to the parameterized Yahoo quotes job with the retired universe injected — checked before the containing-rule match, so a retired query never silently runs the wrong universe.
7. **SupraTik is the ONE scheduler.** All feed-job schedules live in SupraTik only — no schedule controls on the feed job itself or anywhere else. The SupraTik page carries the feeds filter ("all feeds") and the bulk "pause all feeds" / "run all feeds" buttons. The per-job Run Now button is immediate execution, not a schedule, and stays on the single job page.
8. **One single UX page.** No flat list of jobs: a data-provider dropdown, then a job-type dropdown (standardized picker, data-driven from the seeded list); pick and run the job from that same page, result shown there. The config-surface toggle (`feedJobUseStoredDefinitions`) and the re-seed trigger live on the same page.
9. **Monthly default schedule, everywhere.** The default schedule for ANY job in the platform is MONTHLY — no scheduled job may have a default schedule shorter than monthly. The seeding job's drift-repair schedule is monthly (43200 minutes); a shorter knob refuses by name, never silently clamps.
10. **R2 only, no DO calls.** The three DO adapters in the feed / data-provider path are deprecated in place (`doSqliteProviderConfigAdapter`, `doSqliteProviderCaptureAdapter`, `doSqliteFeedSnapshotAdapter` → `.deprecated.ts`, recorded in `docs/architecture/transition/deprecations.md`). No D1 snapshot adapter exists — that gap is filed as a separate sub-issue in the PR's loose-ends register, not built here.

## Consequences

- **The empty state is gone by construction.** A fresh deploy seeds before serving traffic; an emptied DB falls back to the file definitions for runs and is repaired by the monthly drift schedule or the on-demand trigger. The live symptom (#7523) cannot recur from missing seeds.
- **Seed timing is explicit and auditable.** Every seed write is one of three triggers, each recorded as a SupraRec ledger row with per-area counts. There is no hidden bootstrap path to audit.
- **The deploy needs a provisioned trigger identity.** The post-deploy step calls the seeding-trigger endpoint with a service token (`SEED_TRIGGER_TOKEN` GitHub secret) whose provisioned identity must be a platform admin. Until the owner provisions it, the step fails closed with that message — it never skips. (Owner action, named in the PR body.)
- **The feed catalogue shrinks permanently.** 28 entries become 13; the 15 retired ids live only in the retired-alias map. Any caller naming a retired id gets the parameterized job with the retired universe, never a `job_not_found`.
- **Live verification stays owed.** Deploy is paused by owner direction, so no Deploy run verifies this merge and the #7415 live proof stays follow-on verification. The merge must never be described as Deploy-verified.

## Issues carrying this ADR

- #7523 — Build one seeding place: seed files, one SupraFlo job, DB-first reads (this change).
- #7411 — Parent (COO #COO-spr9): the feed-jobs convergence programme.
- #7414 — Close-out / verification of the parameterization (not a second implementation).
- #7415 — Live proof (follow-on verification, needs Deploy resumed).
