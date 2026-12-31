# Pipeline jobs list — the one parameterized pipeline and its scheduled instances

An operations reference for the SupraFlo pipeline's job inventory: one job
definition per stage, parameterized by feed, and the scheduled instances
that parameterization produces. Program: [SupraFlo R2 parity](../plans/supraflo-plan.md#2-r2-parity-programme)
([#6783](https://github.com/Qunsultant/cfagent/issues/6783)).

**Verified against main `1f596673e` (2026-11-29).** The inventory was
verified on main `b8f91d4c7`; the commits since (`#6147`, `#6732`, `#6763`)
touch stage-record counts only and leave the catalogs unchanged. Every
load-bearing claim cites a file:line. Where the code has no answer, this
doc says so instead of inventing one.

**Related docs — read, not repeated here.** The component and
dispatch-mode reference is
[`jobs-workflow-pipelines-stages-dispatch-modes.md`](jobs-workflow-pipelines-stages-dispatch-modes.md);
ids, tracking and auditing live in
[`jobs-workflows-stages-01.md`](jobs-workflows-stages-01.md); the feed-job
design is in [`data/feed-jobs.md`](data/feed-jobs.md); the R2 parity
program is in [R2 parity programme](../plans/supraflo-plan.md#2-r2-parity-programme). This doc
links to them rather than duplicating them. What this doc adds is the
inventory itself: the one pipeline, its parameter sets, and the full
scheduled-instances list.

## One of everything

The pipeline is **one job definition per stage, parameterized by feed —
not one job per feed**. The program moves the pipeline once, not once per
catalog entry.

- One builder per stage (`buildFeedPipelineJobDefinition`, and the enrich /
  analyze / generate / deliver / chain builders). Each stage is
  parameterized by feed: source, universe, symbols list.
- The feed catalog's 26 entries are **parameter sets** — configurations of
  the one feed job: 19 quotes feeds + fundamentals / technicals /
  sentiment + 3 options-chains + the universe list.
- The stage catalogs map over the 19 quotes feeds — 19 parameter sets, not
  19 jobs. The 95 catalog entries below are **scheduled instances** of the
  one pipeline, not 95 jobs and not 95 migration units. (An earlier draft
  counted them as 95 jobs; rejected by the owner 2026-11-29 — one of
  everything.)

## How the count is derived

- `FEED_PIPELINE_CATALOG` (`src/services/feedPipelineJobs.ts`) has **26**
  entries (pinned by `tests/feed_pipeline_jobs_3535.test.ts:261`,
  `tests/feed_job_tools_3535.test.ts:181`).
- **19** of the 26 have `dataset === "quotes"`. Each stage catalog is built
  by mapping 1:1 over exactly those 19 (`QUOTES_FEED_ENTRIES =
  FEED_PIPELINE_CATALOG.filter(e => e.dataset === "quotes")`).
- The other 7 feed entries are enrichment **sources**, not targets:
  `yahoo-nasdaq100-fundamentals`, `yahoo-nasdaq100-technicals`,
  `yahoo-nasdaq100-sentiment`, `etrade-options-chains`,
  `alpaca-options-chains`, `public-options-chains`,
  `nasdaq-nasdaq100-universe`.
- 19 parameter sets × 5 stages = **95 scheduled instances**. Pinned by
  `tests/feed_pipeline_host_3543.test.ts:170-175` (feed 26; enrich / analyze
  / generate / deliver / chain 19 each).

## What each stage does

- **Feed** (already R2, #4171): pulls market data from a provider for a
  universe — quotes, fundamentals, technicals, sentiment, options chains,
  or the universe list itself.
- **Enrich** (`enrich.apply`, #3536): reads the persisted feed dataset,
  computes the derived elements its configuration names (SMA / Bollinger
  technicals over persisted bars; joins fundamentals / technicals /
  sentiment where a copy exists for the job's universe), persists the
  enriched dataset. An element the inputs cannot support is recorded
  UNAVAILABLE with a coded reason, never fabricated.
- **Analyze** (`analyze.apply`, #3537): reads the persisted enriched
  dataset, applies the deterministic rule sets its configuration names,
  persists the analyzed dataset. Pure function of input + configuration —
  no LLM, no live fetch, no clock reads.
- **Generate** (`generate.apply`, #3538): reads the persisted analyzed
  dataset, renders the configured reports in the configured formats
  deterministically, persists the generated results.
- **Deliver** (`deliver.apply`, #3539): reads the persisted generated
  dataset, delivers each report over the configured channels (Slack etc.),
  persists per-channel outcomes so a failed channel retries independently.
- **Chain** (`pipe:<feed-stem>-<dataset>`, #5430): one instance nesting all
  five stages — feed → enrich → analyze → generate → deliver — with the
  chain's cadence, so a single scheduled firing runs the whole pipeline
  end-to-end.

## The 19 parameter sets (quotes feeds)

1. `yahoo-nasdaq100-quotes`
2. `yahoo-sp100-quotes`
3. `yahoo-sp500-quotes`
4. `yahoo-dow-quotes`
5. `yahoo-sp400-quotes`
6. `yahoo-sector-energy-quotes`
7. `yahoo-sector-materials-quotes`
8. `yahoo-sector-industrials-quotes`
9. `yahoo-sector-consumer-discretionary-quotes`
10. `yahoo-sector-consumer-staples-quotes`
11. `yahoo-sector-health-care-quotes`
12. `yahoo-sector-financials-quotes`
13. `yahoo-sector-information-technology-quotes`
14. `yahoo-sector-communication-services-quotes`
15. `yahoo-sector-utilities-quotes`
16. `yahoo-sector-real-estate-quotes`
17. `alpaca-nasdaq100-quotes`
18. `etrade-nasdaq100-quotes`
19. `public-nasdaq100-quotes`

## All 95 scheduled instances, grouped by feed (5 per feed)

### `yahoo-nasdaq100-quotes`
- Enrich: `yahoo-nasdaq100-quotes-enrich`
- Analyze: `yahoo-nasdaq100-quotes-enrich-analyze`
- Generate: `yahoo-nasdaq100-quotes-enrich-analyze-generate`
- Deliver: `yahoo-nasdaq100-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-nasdaq100-quotes`

### `yahoo-sp100-quotes`
- Enrich: `yahoo-sp100-quotes-enrich`
- Analyze: `yahoo-sp100-quotes-enrich-analyze`
- Generate: `yahoo-sp100-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sp100-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sp100-quotes`

### `yahoo-sp500-quotes`
- Enrich: `yahoo-sp500-quotes-enrich`
- Analyze: `yahoo-sp500-quotes-enrich-analyze`
- Generate: `yahoo-sp500-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sp500-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sp500-quotes`

### `yahoo-dow-quotes`
- Enrich: `yahoo-dow-quotes-enrich`
- Analyze: `yahoo-dow-quotes-enrich-analyze`
- Generate: `yahoo-dow-quotes-enrich-analyze-generate`
- Deliver: `yahoo-dow-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-dow-quotes`

### `yahoo-sp400-quotes`
- Enrich: `yahoo-sp400-quotes-enrich`
- Analyze: `yahoo-sp400-quotes-enrich-analyze`
- Generate: `yahoo-sp400-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sp400-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sp400-quotes`

### `yahoo-sector-energy-quotes`
- Enrich: `yahoo-sector-energy-quotes-enrich`
- Analyze: `yahoo-sector-energy-quotes-enrich-analyze`
- Generate: `yahoo-sector-energy-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sector-energy-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sector-energy-quotes`

### `yahoo-sector-materials-quotes`
- Enrich: `yahoo-sector-materials-quotes-enrich`
- Analyze: `yahoo-sector-materials-quotes-enrich-analyze`
- Generate: `yahoo-sector-materials-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sector-materials-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sector-materials-quotes`

### `yahoo-sector-industrials-quotes`
- Enrich: `yahoo-sector-industrials-quotes-enrich`
- Analyze: `yahoo-sector-industrials-quotes-enrich-analyze`
- Generate: `yahoo-sector-industrials-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sector-industrials-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sector-industrials-quotes`

### `yahoo-sector-consumer-discretionary-quotes`
- Enrich: `yahoo-sector-consumer-discretionary-quotes-enrich`
- Analyze: `yahoo-sector-consumer-discretionary-quotes-enrich-analyze`
- Generate: `yahoo-sector-consumer-discretionary-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sector-consumer-discretionary-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sector-consumer-discretionary-quotes`

### `yahoo-sector-consumer-staples-quotes`
- Enrich: `yahoo-sector-consumer-staples-quotes-enrich`
- Analyze: `yahoo-sector-consumer-staples-quotes-enrich-analyze`
- Generate: `yahoo-sector-consumer-staples-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sector-consumer-staples-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sector-consumer-staples-quotes`

### `yahoo-sector-health-care-quotes`
- Enrich: `yahoo-sector-health-care-quotes-enrich`
- Analyze: `yahoo-sector-health-care-quotes-enrich-analyze`
- Generate: `yahoo-sector-health-care-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sector-health-care-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sector-health-care-quotes`

### `yahoo-sector-financials-quotes`
- Enrich: `yahoo-sector-financials-quotes-enrich`
- Analyze: `yahoo-sector-financials-quotes-enrich-analyze`
- Generate: `yahoo-sector-financials-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sector-financials-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sector-financials-quotes`

### `yahoo-sector-information-technology-quotes`
- Enrich: `yahoo-sector-information-technology-quotes-enrich`
- Analyze: `yahoo-sector-information-technology-quotes-enrich-analyze`
- Generate: `yahoo-sector-information-technology-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sector-information-technology-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sector-information-technology-quotes`

### `yahoo-sector-communication-services-quotes`
- Enrich: `yahoo-sector-communication-services-quotes-enrich`
- Analyze: `yahoo-sector-communication-services-quotes-enrich-analyze`
- Generate: `yahoo-sector-communication-services-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sector-communication-services-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sector-communication-services-quotes`

### `yahoo-sector-utilities-quotes`
- Enrich: `yahoo-sector-utilities-quotes-enrich`
- Analyze: `yahoo-sector-utilities-quotes-enrich-analyze`
- Generate: `yahoo-sector-utilities-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sector-utilities-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sector-utilities-quotes`

### `yahoo-sector-real-estate-quotes`
- Enrich: `yahoo-sector-real-estate-quotes-enrich`
- Analyze: `yahoo-sector-real-estate-quotes-enrich-analyze`
- Generate: `yahoo-sector-real-estate-quotes-enrich-analyze-generate`
- Deliver: `yahoo-sector-real-estate-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:yahoo-sector-real-estate-quotes`

### `alpaca-nasdaq100-quotes`
- Enrich: `alpaca-nasdaq100-quotes-enrich`
- Analyze: `alpaca-nasdaq100-quotes-enrich-analyze`
- Generate: `alpaca-nasdaq100-quotes-enrich-analyze-generate`
- Deliver: `alpaca-nasdaq100-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:alpaca-nasdaq100-quotes`

### `etrade-nasdaq100-quotes`
- Enrich: `etrade-nasdaq100-quotes-enrich`
- Analyze: `etrade-nasdaq100-quotes-enrich-analyze`
- Generate: `etrade-nasdaq100-quotes-enrich-analyze-generate`
- Deliver: `etrade-nasdaq100-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:etrade-nasdaq100-quotes`

### `public-nasdaq100-quotes`
- Enrich: `public-nasdaq100-quotes-enrich`
- Analyze: `public-nasdaq100-quotes-enrich-analyze`
- Generate: `public-nasdaq100-quotes-enrich-analyze-generate`
- Deliver: `public-nasdaq100-quotes-enrich-analyze-generate-deliver`
- Chain: `pipe:public-nasdaq100-quotes`

**Total: 95 scheduled instances (19 parameter sets × 5 stages).**

## The rest of the inventory

The pipeline instances above are one part of the program's job inventory.
The rest lives in the program doc — summarized here, detailed there:

- **Pipeline-composed step families** (A2, #6797): options screen, options
  chain (6 steps), screener pipeline steps. Steps already composed in R2;
  verification owed (screener steps call back into `ScreenerAgent`).
- **Discrete scheduled jobs** (A3, #6798): 14 — nightly OODA research,
  `autonomousGoalScreen`, `autonomousStrategyDiscovery`,
  `autonomousOptionsAnalysis` (direct branch), `opportunity-hunt`,
  `index-refresh-wikipedia`, lifecycle digest pass, reflection rider,
  strategy-weight adaptation rider, reports canonical-index backfill rider,
  retention pass, stale-ledger sweep, stale-async-job sweep.
- **Conditional candidates** (B, #6799): 8 — `daily-social-post`,
  `pipeline:social-daily`, `chain.execute` goals,
  `autopilot-monthly-evaluation`, `index-refresh-holdings`, knowledge
  corpus sync rider, `collectIvHistory`, screener pipeline steps (agent
  binding). Each moves to R2 once its condition is met.
- **Scheduled goals** (C, #6800): the goal machinery is DO-resident today;
  goals themselves live in D1 (`unified_schedules`, kind=`goal`).
- **Already R2:** the one feed job (26 configurations) and
  `autonomousMarketScreen`. Trading, payment and saga have no scheduled
  paths — on-demand, already R2.
- **Not candidates:** DO-bound metering / session work, descriptor-only
  phantom operations, per-draft / per-reminder one-shot alarms,
  `agentic-loop` model-turn loops. See
  [R2 parity programme](../plans/supraflo-plan.md#2-r2-parity-programme) for the full list.

## Keeping this list true

- The counts are pinned by `tests/feed_pipeline_host_3543.test.ts:170-175`.
  If a feed is added or removed, the catalogs and the pins change first;
  this doc follows the pins, never the other way round.
- A new stage is a new builder + a new row in the per-feed list, not a new
  job per feed: one of everything.
