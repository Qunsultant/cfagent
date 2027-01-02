/**
 * Issue #7523 — the feed-job seed file: the ONE list of the feed jobs
 * that exist (supratap-SW-1). The SupraFlo seeding job reads this list and
 * writes the job definitions into D1 (job_pipeline_definitions)
 * idempotently; the door, the MCP `run_feed_job` command, and the
 * feed dropdowns all read THIS list — one list, no second catalogue
 * shape. `FEED_PIPELINE_CATALOG` is derived from `FEED_JOB_SEEDS`
 * (see `src/supra/supratap/feed/catalog/feedPipelineJobs.ts`).
 *
 * Parameterization (#3930/#5955): TEN jobs are parameterized — the
 * id names the DEFAULT universe (nasdaq100, kept for lineage) and a
 * run's `universe` input names the stored index list it actually
 * pulls (4 quotes + 3 gap-fillers + 3 options-chains). The three
 * universe jobs are refresh schedules over stored index lists, not
 * parameterized pulls. There are no per-universe quotes jobs: the
 * 15 fixed-universe quotes jobs retired in #7523 (see
 * `RETIRED_FEED_JOB_SEEDS`) are served by the one parameterized
 * Yahoo quotes job with a `universe` run input, via
 * `RETIRED_FEED_JOB_ALIASES`.
 *
 * Seed timing (supratap-SW-1): the seeding job runs (1) at deploy as a
 * post-deploy step before serving traffic, (2) on schedule via
 * SupraTik (monthly) for drift repair, (3) on demand from UX.
 * Runtime reads are DB-first with file fallback to this list
 * (read-only in-memory composition, never a DB write).
 */
import type { DataProviderId } from "../core/providers/providerContract";
import type { IndexId } from "../../../trading/client";
import { INDEX_REFRESH_INDICES } from "../core/indexListJob";
import type { IndexListAdapterKind } from "../ports/indexListStrategy";

/** One feed job as the seed file lists it. */
export interface FeedJobSeed {
  jobId: string;
  sourceId: DataProviderId;
  dataset: "quotes" | "fundamentals" | "technicals" | "sentiment" | "options-chains" | "universe";
  /** The family the job belongs to (catalog grouping). */
  family?: string;
  /** The consumers that read this job's persisted copy. */
  consumers?: readonly string[];
  /** Human label — the default universe is named, never hidden. */
  label: string;
  /** Name-resolution aliases (resolveFeedJob matches these). */
  aliases: readonly string[];
  /**
   * True when a run's `universe` input names the stored index list
   * the job actually pulls (the #3930/#5955 idiom). Absent/false ⇒
   * the job pulls exactly its default universe and refuses a
   * universe input by name.
   */
  parameterizedUniverse?: boolean;
  /** Universe jobs only: the stored index lists this job refreshes. */
  indices?: readonly IndexId[];
  /** Universe jobs only (#8045): provider strategy identity the factory resolves. */
  adapterKind?: IndexListAdapterKind;
  /** Universe jobs only (#8045): freshness budget in days for stored lists. */
  freshnessDays?: number;
}

/**
 * The 13 feed jobs that exist. Order is the catalogue order
 * (quotes, gap-fillers, other sources' quotes, options-chains,
 * universe refresh) so the derived catalogue is byte-identical
 * to the pre-#7523 list minus the 15 retired jobs.
 */
export const FEED_JOB_SEEDS: readonly FeedJobSeed[] = [
  {
    jobId: "yahoo-quotes",
    sourceId: "yahoo",
    dataset: "quotes",
    family: "index100",
    consumers: ["enrich", "analyze", "research"],
    label: "Yahoo quotes — Nasdaq-100",
    aliases: ["yahoo", "yahoo quotes", "yahoo nasdaq100", "nasdaq100 quotes"],
    parameterizedUniverse: true,
  },
  {
    jobId: "yahoo-fundamentals",
    sourceId: "yahoo",
    dataset: "fundamentals",
    family: "index100",
    consumers: ["enrich", "analyze"],
    // #3930: ONE parameterized fundamentals job — the label
    // names the DEFAULT universe (nasdaq100); a run's universe
    // input serves any stored list.
    label: "Yahoo fundamentals — parameterized (default Nasdaq-100)",
    aliases: ["fundamentals", "yahoo fundamentals"],
    parameterizedUniverse: true,
  },
  {
    jobId: "yahoo-technicals",
    sourceId: "yahoo",
    dataset: "technicals",
    family: "index100",
    consumers: ["enrich", "screener"],
    // #3931: ONE parameterized technicals job, on the same idiom
    // as the fundamentals job.
    label: "Yahoo technicals — parameterized (default Nasdaq-100)",
    aliases: ["technicals", "yahoo technicals"],
    parameterizedUniverse: true,
  },
  {
    jobId: "yahoo-sentiment",
    sourceId: "yahoo",
    dataset: "sentiment",
    family: "index100",
    consumers: ["enrich", "screener"],
    // #3932: ONE parameterized sentiment job, on the same idiom
    // as the fundamentals and technicals jobs.
    label: "Yahoo sentiment — parameterized (default Nasdaq-100)",
    aliases: ["sentiment", "yahoo sentiment"],
    parameterizedUniverse: true,
  },
  {
    jobId: "alpaca-quotes",
    sourceId: "alpaca",
    dataset: "quotes",
    family: "index100",
    consumers: ["enrich", "analyze", "research"],
    label: "Alpaca quotes — Nasdaq-100",
    aliases: ["alpaca"],
    parameterizedUniverse: true,
  },
  {
    jobId: "etrade-quotes",
    sourceId: "etrade",
    dataset: "quotes",
    family: "index100",
    consumers: ["enrich", "analyze", "research"],
    label: "E*TRADE quotes — Nasdaq-100",
    aliases: ["etrade", "e*trade", "e-trade"],
    parameterizedUniverse: true,
  },
  {
    jobId: "public-quotes",
    sourceId: "public",
    dataset: "quotes",
    family: "index100",
    consumers: ["enrich", "analyze", "research"],
    label: "Public.com quotes — Nasdaq-100",
    aliases: ["public", "public.com"],
    parameterizedUniverse: true,
  },
  {
    jobId: "etrade-options-chains",
    sourceId: "etrade",
    dataset: "options-chains",
    consumers: ["options screens"],
    // #4065: ONE chains job per optionsChains-serving source —
    // the label names the source; a run's universe/symbols
    // input names what it actually pulls.
    label: "E*TRADE options chains — parameterized (default Nasdaq-100)",
    aliases: ["options chains", "etrade options chains"],
    parameterizedUniverse: true,
  },
  {
    jobId: "alpaca-options-chains",
    sourceId: "alpaca",
    dataset: "options-chains",
    consumers: ["options screens"],
    label: "Alpaca options chains — parameterized (default Nasdaq-100)",
    aliases: ["alpaca options chains"],
    parameterizedUniverse: true,
  },
  {
    jobId: "public-options-chains",
    sourceId: "public",
    dataset: "options-chains",
    consumers: ["options screens"],
    label: "Public.com options chains — parameterized (default Nasdaq-100)",
    aliases: ["public options chains"],
    parameterizedUniverse: true,
  },
  {
    jobId: "wikipedia-universe",
    sourceId: "nasdaq",
    dataset: "universe",
    family: "index",
    consumers: ["feed jobs"],
    label: "Wikipedia index universes (stored index lists)",
    aliases: ["wikipedia", "wikipedia universe", "index universe"],
    // #6799 — the Wikipedia refresh group (dow, sp500, sp100,
    // nasdaq100, sp400 + 11 sectors). No cadence in the
    // definition: SupraTik owns the schedule (monthly declared
    // there); the freshness budget below is the definition's +
    // stale-triggered hydration keep runs unblocked. sourceId stays
    // "nasdaq": the catalog's sourceId is the closed 5-provider
    // taxonomy (DataProviderId) and the universe step's lineage
    // already names "nasdaq" for every universe run.
    indices: INDEX_REFRESH_INDICES.wikipedia,
    adapterKind: "wikipedia",
    freshnessDays: 10,
  },
  {
    jobId: "holdings-universe",
    sourceId: "nasdaq",
    dataset: "universe",
    family: "index",
    consumers: ["feed jobs"],
    label: "iShares holdings universes (stored index lists)",
    aliases: ["ishares", "holdings", "holdings universe"],
    // #6799 — the ETF holdings refresh group (russell2000,
    // russell1000, russell3000). Schedule owned by SupraTik;
    // stale holdings hydrate inline on a run.
    // The holdings fetcher
    // (§4) is the source; the job is the schedule.
    indices: INDEX_REFRESH_INDICES.holdings,
    adapterKind: "ishares-holdings",
    freshnessDays: 3,
  },
  {
    jobId: "listings-universe",
    sourceId: "nasdaq",
    dataset: "universe",
    family: "index",
    consumers: ["feed jobs"],
    label: "Listings universes (stored index lists)",
    aliases: ["listings", "listings universe"],
    // #6799 — the listings-derived refresh group (tech, etf,
    // lev_etf). Schedule owned by SupraTik.
    indices: INDEX_REFRESH_INDICES.listings,
    adapterKind: "nasdaq-listings",
    freshnessDays: 10,
  },
];

/** True when the id names one of the seeded feed jobs that exist. */
export function isSeededFeedJobId(jobId: string): boolean {
  return FEED_JOB_SEEDS.some((entry) => entry.jobId === jobId);
}

/**
 * The 15 fixed-universe Yahoo quotes jobs retired in #7523. Each is
 * served by the ONE parameterized Yahoo quotes job
 * (`yahoo-quotes`) with a `universe` run input naming the
 * stored index list the retired job used to name. The seeding job
 * disables the retired jobs' stored definitions (schedule off) so a
 * stored copy can never fire again; the alias map below keeps every
 * old name resolving to the same pull.
 */
export const RETIRED_FEED_JOB_SEEDS: readonly {
  jobId: string;
  /** The stored index list the retired job pulled. */
  universe: string;
  /** The label the retired job carried. */
  label: string;
  /** The aliases the retired job answered to. */
  aliases: readonly string[];
}[] = [
  {
    jobId: "yahoo-sp100-quotes",
    universe: "sp100",
    label: "Yahoo quotes — S&P 100",
    aliases: ["sp100", "s&p 100", "yahoo sp100"],
  },
  {
    jobId: "yahoo-sp500-quotes",
    universe: "sp500",
    label: "Yahoo quotes — S&P 500",
    aliases: ["sp500", "s&p 500", "yahoo sp500"],
  },
  {
    jobId: "yahoo-dow-quotes",
    universe: "dow",
    label: "Yahoo quotes — Dow Jones Industrial Average",
    aliases: ["dow", "dow jones", "yahoo dow"],
  },
  {
    jobId: "yahoo-sp400-quotes",
    universe: "sp400",
    label: "Yahoo quotes — S&P MidCap 400",
    aliases: ["sp400", "s&p 400", "yahoo sp400"],
  },
  {
    jobId: "yahoo-sector-energy-quotes",
    universe: "sector-energy",
    label: "Yahoo quotes — Energy",
    aliases: ["sector-energy", "energy", "yahoo sector energy"],
  },
  {
    jobId: "yahoo-sector-materials-quotes",
    universe: "sector-materials",
    label: "Yahoo quotes — Materials",
    aliases: ["sector-materials", "materials", "yahoo sector materials"],
  },
  {
    jobId: "yahoo-sector-industrials-quotes",
    universe: "sector-industrials",
    label: "Yahoo quotes — Industrials",
    aliases: ["sector-industrials", "industrials", "yahoo sector industrials"],
  },
  {
    jobId: "yahoo-sector-consumer-discretionary-quotes",
    universe: "sector-consumer-discretionary",
    label: "Yahoo quotes — Consumer Discretionary",
    aliases: [
      "sector-consumer-discretionary",
      "consumer-discretionary",
      "consumer discretionary",
      "yahoo sector consumer-discretionary",
      "yahoo sector consumer discretionary",
    ],
  },
  {
    jobId: "yahoo-sector-consumer-staples-quotes",
    universe: "sector-consumer-staples",
    label: "Yahoo quotes — Consumer Staples",
    aliases: [
      "sector-consumer-staples",
      "consumer-staples",
      "consumer staples",
      "yahoo sector consumer-staples",
      "yahoo sector consumer staples",
    ],
  },
  {
    jobId: "yahoo-sector-health-care-quotes",
    universe: "sector-health-care",
    label: "Yahoo quotes — Health Care",
    aliases: [
      "sector-health-care",
      "health-care",
      "health care",
      "yahoo sector health-care",
      "yahoo sector health care",
    ],
  },
  {
    jobId: "yahoo-sector-financials-quotes",
    universe: "sector-financials",
    label: "Yahoo quotes — Financials",
    aliases: ["sector-financials", "financials", "yahoo sector financials"],
  },
  {
    jobId: "yahoo-sector-information-technology-quotes",
    universe: "sector-information-technology",
    label: "Yahoo quotes — Information Technology",
    aliases: [
      "sector-information-technology",
      "information-technology",
      "information technology",
      "yahoo sector information-technology",
      "yahoo sector information technology",
    ],
  },
  {
    jobId: "yahoo-sector-communication-services-quotes",
    universe: "sector-communication-services",
    label: "Yahoo quotes — Communication Services",
    aliases: [
      "sector-communication-services",
      "communication-services",
      "communication services",
      "yahoo sector communication-services",
      "yahoo sector communication services",
    ],
  },
  {
    jobId: "yahoo-sector-utilities-quotes",
    universe: "sector-utilities",
    label: "Yahoo quotes — Utilities",
    aliases: ["sector-utilities", "utilities", "yahoo sector utilities"],
  },
  {
    jobId: "yahoo-sector-real-estate-quotes",
    universe: "sector-real-estate",
    label: "Yahoo quotes — Real Estate",
    aliases: [
      "sector-real-estate",
      "real-estate",
      "real estate",
      "yahoo sector real-estate",
      "yahoo sector real estate",
    ],
  },
];

/**
 * Retired-name resolution: every retired job id and every alias it
 * answered to resolves to the parameterized job that now serves
 * that pull, with the universe the retired job used to name. The
 * door, the MCP command, and the dispatch shape resolve through
 * this map first (see `resolveFeedJobWithUniverse`), so a caller
 * naming `sp500` still pulls the S&P 500 list — through the one
 * parameterized job, not a second definition.
 */
/**
 * Issue #7654 — provider x dataset renames: the universe-baked
 * ids retired; universe is a run input, never part of the id.
 * Old ids resolve to the renamed job with universe nasdaq100.
 */
export const RENAMED_FEED_JOB_ALIASES: Readonly<
  Record<string, { jobId: string; universe: string; label: string }>
> = {
  "yahoo-nasdaq100-quotes": {
    jobId: "yahoo-quotes",
    universe: "nasdaq100",
    label: "Yahoo quotes — Nasdaq-100",
  },
  "yahoo-nasdaq100-fundamentals": {
    jobId: "yahoo-fundamentals",
    universe: "nasdaq100",
    label: "Yahoo fundamentals — Nasdaq-100",
  },
  "yahoo-nasdaq100-technicals": {
    jobId: "yahoo-technicals",
    universe: "nasdaq100",
    label: "Yahoo technicals — Nasdaq-100",
  },
  "yahoo-nasdaq100-sentiment": {
    jobId: "yahoo-sentiment",
    universe: "nasdaq100",
    label: "Yahoo sentiment — Nasdaq-100",
  },
  "alpaca-nasdaq100-quotes": {
    jobId: "alpaca-quotes",
    universe: "nasdaq100",
    label: "Alpaca quotes — Nasdaq-100",
  },
  "etrade-nasdaq100-quotes": {
    jobId: "etrade-quotes",
    universe: "nasdaq100",
    label: "E*TRADE quotes — Nasdaq-100",
  },
  "public-nasdaq100-quotes": {
    jobId: "public-quotes",
    universe: "nasdaq100",
    label: "Public.com quotes — Nasdaq-100",
  },
};

export const RETIRED_FEED_JOB_ALIASES: Readonly<
  Record<string, { jobId: string; universe: string; label: string }>
> = {
  ...Object.fromEntries(
    RETIRED_FEED_JOB_SEEDS.flatMap((retired) =>
      [retired.jobId, ...retired.aliases].map((name) => [
        name,
        { jobId: "yahoo-quotes", universe: retired.universe, label: retired.label },
      ]),
    ),
  ),
  ...RENAMED_FEED_JOB_ALIASES,
};
