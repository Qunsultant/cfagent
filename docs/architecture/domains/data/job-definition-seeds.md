# Job-definition seeds

## Purpose

This document is the canonical record of the job definitions seeded into
the D1 database, and why they are seeded. It serves four purposes:

1. **It names the seeded definitions.** The seed migration inserts 52
   definition rows (plus 52 version rows). The rows are generated from
   the catalogs, not hand-written, so without this record the seed is
   a mystery: no one can tell which jobs are covered or where a row
   came from. The list below is that record.
2. **It records the rationale.** The seed exists because of #7146: live
   stock screens scanned 0 because run writes failed their definition
   foreign keys — the definition tables held zero rows, so no instance,
   run-record, or stage-event write could succeed. The owner ruled
   schema-first (know the schema and what the tables need, then fix),
   file-based jobs (all jobs must be file-based so a wiped database
   rebuilds from the files), and one seed place (no code does seeding;
   seeding happens in one and one place only).
3. **It explains how the seed is maintained.** When a job is added to
   or removed from a catalog, the seed regenerates from the same
   sources. This document names the builder, the generator, and the
   verification, so a future change follows the same path instead of
   hand-editing the SQL.
4. **It records what to expect when verifying.** A fresh database
   holds the 52 seed rows. A live database holds more (runtime-saved
   definitions accumulate alongside the seed rows). The verification
   section states the expected counts so a check can tell the seed
   apart from runtime rows.

## The 52 seeded definitions

All 52 are stable ids — nothing timestamped, nothing run-scoped. They
fall into four groups.

### Catalog specs (12)

From `src/supra/supraflo/core/jobDefinitionCatalog` — one definition per spec, under
both its spec id and its shortId where they differ:

- feed
- goalScreen
- goalscr
- holdings-universe
- listings-universe
- oodares
- opphunt
- opportunity-hunt
- research
- screener
- stockscr
- wikipedia-universe

### Feed pipeline jobs (25)

From `src/supra/supratap/feed/catalog/feedPipelineJobs` — one definition
per feed catalog entry, built by the feed family's own builder:

- alpaca-nasdaq100-quotes
- alpaca-options-chains
- etrade-nasdaq100-quotes
- etrade-options-chains
- public-nasdaq100-quotes
- public-options-chains
- yahoo-dow-quotes
- yahoo-nasdaq100-fundamentals
- yahoo-nasdaq100-quotes
- yahoo-nasdaq100-sentiment
- yahoo-nasdaq100-technicals
- yahoo-sp100-quotes
- yahoo-sp400-quotes
- yahoo-sp500-quotes
- yahoo-sector-communication-services-quotes
- yahoo-sector-consumer-discretionary-quotes
- yahoo-sector-consumer-staples-quotes
- yahoo-sector-energy-quotes
- yahoo-sector-financials-quotes
- yahoo-sector-health-care-quotes
- yahoo-sector-industrials-quotes
- yahoo-sector-information-technology-quotes
- yahoo-sector-materials-quotes
- yahoo-sector-real-estate-quotes
- yahoo-sector-utilities-quotes

### Screener family derivatives (12)

The enrich / analyze / generate stages of each nasdaq100-quotes feed
job (alpaca, etrade, public, yahoo). The dataset tables record these
as job ids, so their foreign keys need the rows. They are stages of
the screener, so they share the screener spec's root. Each feed job
contributes three:

- `<feed-job>-enrich`
- `<feed-job>-enrich-analyze`
- `<feed-job>-enrich-analyze-generate`

Concretely: alpaca-nasdaq100-quotes-enrich,
alpaca-nasdaq100-quotes-enrich-analyze,
alpaca-nasdaq100-quotes-enrich-analyze-generate,
etrade-nasdaq100-quotes-enrich,
etrade-nasdaq100-quotes-enrich-analyze,
etrade-nasdaq100-quotes-enrich-analyze-generate,
public-nasdaq100-quotes-enrich,
public-nasdaq100-quotes-enrich-analyze,
public-nasdaq100-quotes-enrich-analyze-generate,
yahoo-nasdaq100-quotes-enrich,
yahoo-nasdaq100-quotes-enrich-analyze,
yahoo-nasdaq100-quotes-enrich-analyze-generate.

### Maintenance ledger identities (3)

Minimal definitions for ids that write ledger rows but are not
pipeline jobs. Their root is a single "maintenance" node that is
never executed:

- sweep-stale-async-jobs
- sweep-stale-ledger-tasks
- schedule-watchdog-heartbeat

## Where they are defined

The definitions are not a hand-written list. They are derived from
the catalogs by a builder, emitted as a SQL seed migration by a
generator, and applied by the migration runner.

- **Builder:** `scripts/supraops/automate/jobDefinitionSeedRows.ts` — reads the
  job-definition catalog, the feed pipeline catalog, and the
  maintenance identities, and returns the 52 definition rows (each a
  valid resolved `JobDefinition` at version 1). It validates every
  row against the schema-derived Zod types at generation time, and
  refuses to emit a duplicate job id.
- **Generator:** `scripts/supraops/automate/generate-job-definition-seeds.mjs` —
  bundles the builder and emits the SQL seed migration. Re-running
  it is byte-identical (the seed uses a fixed `updated_at`), and it
  supports a `--check` mode that fails when the emitted SQL differs
  from the committed file.
- **Seed migration:** `src/data/migrations/0007_job_definition_seeds.sql`
  — the file that holds the 52 INSERTs into
  `job_pipeline_definitions` and the 52 INSERTs into
  `job_pipeline_definition_versions`. This is the one seed place: the
  migration runner applies it, and no application code seeds.
- **Pin test:** `tests/job_definition_seeds_7146.test.ts` — pins the
  52 job ids in seed order, so a catalog change that adds or removes
  a definition fails the test until the seed is regenerated.

## What is deliberately NOT seeded

Runtime parents are not file-based, so they are not seeded. Their
foreign keys resolve when their owning flows create the parent row:

- `users` — created by IAAA at sign-in.
- `agent_data_providers` — registered by the provider-config flow.
- `agent_async_jobs`, `iaaa_sessions`, `agent_report_identities` —
  created by their owning flows.

## How to regenerate and verify

Regenerate the seed after any catalog change:

```sh
node scripts/supraops/automate/generate-job-definition-seeds.mjs
node scripts/supraops/automate/generate-job-definition-seeds.mjs --check
```

Verify the seed landed in a database (Drizzle Gateway, or any SQLite
client on the D1 file):

```sql
SELECT COUNT(*) FROM job_pipeline_definitions;
SELECT COUNT(*) FROM job_pipeline_definition_versions;
```

A fresh database holds 52 rows in each table. A live database holds
more: the runtime saves definitions as jobs run, so the count grows
past 52. On the local Docker D1 after the #7146 fix landed, both
tables held 142 rows (the 52 seed rows plus 90 runtime-saved
definitions). The seed is confirmed present when the 52 ids listed
above are all in `job_pipeline_definitions`.

## Live inventory — 142 jobs (2026-12-10)

A snapshot of `job_pipeline_definitions` on the local Docker D1,
verified 2026-12-10 via the Drizzle Gateway
(`SELECT job_id, name FROM job_pipeline_definitions ORDER BY job_id`).
This is a snapshot, not a canonical list: the 52 seed rows are stable,
but the runtime rows change as jobs are defined and run. It is kept
here so the 90 runtime rows are named and grouped, not a mystery count.

Total 142, grouped by domain. 48 + 76 + 9 + 2 + 2 + 2 + 3 = 142.

### Feed / market data (48)

- 25 seed feed jobs: alpaca-nasdaq100-quotes, alpaca-options-chains,
  etrade-nasdaq100-quotes, etrade-options-chains,
  public-nasdaq100-quotes, public-options-chains, yahoo-dow-quotes,
  yahoo-nasdaq100-fundamentals, yahoo-nasdaq100-quotes,
  yahoo-nasdaq100-sentiment, yahoo-nasdaq100-technicals,
  yahoo-sp100-quotes, yahoo-sp400-quotes, yahoo-sp500-quotes, and
  the 11 yahoo sector quotes (communication-services,
  consumer-discretionary, consumer-staples, energy, financials,
  health-care, industrials, information-technology, materials,
  real-estate, utilities).
- 19 runtime `pipe:*` feed sources: the same 19 feeds, prefixed
  `pipe:` (e.g. `pipe:alpaca-nasdaq100-quotes`,
  `pipe:yahoo-sector-energy-quotes`).
- 3 universes: holdings-universe, listings-universe,
  wikipedia-universe.
- 1 generic: feed.

### Screener pipeline stages (76)

- 12 seed derivatives: enrich / enrich-analyze /
  enrich-analyze-generate for alpaca, etrade, public, and yahoo
  nasdaq100-quotes.
- 45 runtime enrich / analyze / generate: the same three stages for
  yahoo-dow-quotes, the 11 yahoo sectors, and yahoo-sp100/sp400/sp500.
- 19 runtime deliver stages: one
  `-enrich-analyze-generate-deliver` per feed job (alpaca, etrade,
  public, yahoo-dow, yahoo-nasdaq100, 11 sectors, sp100, sp400,
  sp500).

### Screens (9)

- screener, stockscr.
- 4 run-scoped manual screens:
  `screener:manual:NASDAQ100:2026-12-10T04:03:23Z`,
  `screener:manual:NASDAQ100:2026-12-10T04:53:19Z`,
  `screener:manual:NASDAQ100:2026-12-10T05:03:52Z`,
  `screener:manual:NASDAQ100:2026-12-10T05:06:17Z` — the four failed
  runs from Dec 9–10 that #7146 was about; their definition rows now
  exist.
- 3 run-scoped strategy screens:
  `strategy-screen:options-panel:route:TSLA:2026-12-11T01:24:30Z`,
  `strategy-screen:options-panel:route:TSLA:2026-12-11T01:28:30Z`,
  `strategy-screen:options-panel:route:TSLA:2026-12-11T01:29:30Z`.

### Goal screens (2)

goalScreen, goalscr.

### Research / OODA (2)

research, oodares.

### Opportunity hunt (2)

opphunt, opportunity-hunt.

### Maintenance (3)

schedule-watchdog-heartbeat, sweep-stale-async-jobs,
sweep-stale-ledger-tasks.

Where the 90 runtime rows come from: the SupraFlo job pipeline
engine saves a definition whenever it defines a job
(`defineJob` in `src/services/jobPipelineEngine.ts`), and the
screener saves goal-options leg definitions
(`src/supra/supraflo/adapters/screenerPipelineJobs.ts`). The `pipe:*` sources, the
extra enrich/analyze/generate/deliver stages, and the run-scoped
screen ids are all runtime-saved, not seeded.

## History

- #7146 (2026-12-10): live NASDAQ100 screen scanned 0 — the
  definition tables were empty, so run writes failed definition
  foreign keys. Seed fix merged via PR #7525 (2026-12-10): migration
  0007 (52 definitions / 52 versions), drizzle-zod,
  eslint-plugin-drizzle, drizzle-graphql (read-only
  `POST /api/ledger/graphql`), Drizzle Gateway in docker-compose, and
  the official Drizzle skill files.
- Related: `docs/architecture/domains/data/schema-management-lifecycle.md`
  (the canonical seed mechanism is SQL seed migrations; drizzle-seed
  is test-data only, not the seed mechanism).
