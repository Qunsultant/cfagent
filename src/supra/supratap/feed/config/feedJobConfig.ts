/**
 * Issue #6799 — the feed-job config resolver: the ONE read path for every
 * feed-job value the slice externalizes.
 *
 * Precedence, matching the existing env > file cascade
 * (`resolveEnvironmentConfig`): **env knob > D1 row > file default**.
 * Every deployed env override keeps working; a UX edit wins wherever no env
 * knob is set; a missing D1 row reads as its file default. An invalid stored
 * row fails closed by name (the #4312 idiom) — never silently treated as
 * the default.
 *
 * The resolver takes the string env + the D1 rows as loaded (one load per
 * async composition) and returns the resolved snapshot. `mergedKnobs`
 * translates D1 rows into the env-knob record `buildFeedJobRegistry`
 * already takes, so the registry keeps its sync shape and no call site
 * builds knobs by hand. When the store is unbound
 * (`resolveFeedJobConfigFromStore` with null), the snapshot is env + file
 * defaults — today's behavior.
 */
import {
  SUPRATIK_FEED_SCHEDULE_DEFAULT_INTERVAL_MINUTES,
  resolveFeedScheduleIntervalMinutes,
} from "../../../supratik/config/feedScheduleDeclaration";
import { createFeedJobConfigAdapter } from "../ports/createFeedJobConfigPorts";
import type { Env } from "../../../../types";
import {
  FEED_JOB_CONFIG_KEYS,
  feedJobCadenceKey,
  feedJobHoldingsEtfKey,
  feedJobIndexSourceKey,
  feedJobMinMembersKey,
  feedJobStaleKey,
  feedJobWikipediaLayoutKey,
  parseFeedJobConfigRow,
  type FeedJobConfigRow,
  type FeedJobConfigStore,
  type IndexSourceFamily,
  type WikipediaLayoutValue,
} from "../ports/feedJobConfigPorts";
import {
  DEFAULT_MAX_AGE_DAYS,
  HOLDINGS_ETF_BY_INDEX,
  INDEX_MIN_MEMBERS,
  WIKIPEDIA_LAYOUTS,
  type WikipediaLayout,
} from "../../../../trading/client";
import {
  FEED_JOB_DEFAULTS,
  FEED_JOB_OPTIONS_CHAINS_KNOBS,
  feedJobKnobKey,
  feedJobOptionsChainsShardsValue,
  resolveFeedJobCount,
  resolveFeedJobStaleMinutes,
} from "../pipeline/feedJobs";
import {
  FEED_JOB_TIMEOUT_KNOBS,
  FEED_JOB_TIMEOUTS,
  resolveFeedJobTimeouts,
  type FeedJobTimeouts,
} from "./feedJobTimeouts";
import {
  ISHARES_HOLDINGS_PRODUCTS,
  ISHARES_HOLDINGS_URL_TEMPLATE,
} from "../../adapters/providers/ishares/holdingsCsvFetcher";
import { INDEX_REFRESH_INDICES } from "../../core/indexListJob";
import {
  ETF_EXCLUDE_SYMBOLS,
  WIKIPEDIA_INDEX_USER_AGENT,
} from "../../adapters/providers/wikipedia/indexHtmlFetcher";

export type FeedJobConfigSource = "env" | "d1" | "file";

export interface FeedJobConfigValueView {
  value: unknown;
  source: FeedJobConfigSource;
}

export interface ResolvedFeedJobConfig {
  timeouts: FeedJobTimeouts;
  maxAgeDays: { wikipedia: number; holdings: number };
  holdingsUrlTemplate: string;
  holdingsProducts: Record<string, { productId: string; slug: string }>;
  holdingsEtfByIndex: Record<string, string>;
  wikipediaLayouts: Record<string, WikipediaLayout>;
  indexSourceByIndex: Record<string, IndexSourceFamily>;
  userAgent: string;
  keepPerIndex: number;
  etfExcludeSymbols: string[];
  /** Per-job cadence, resolved env > D1 > file default. */
  cadenceMinutes(jobId: string): number;
  /** Per-job freshness bound, resolved env > D1 > file default. */
  staleAfterMinutes(jobId: string): number;
  /**
   * #7245 — per-job options-chains shard count, resolved
   * env > D1 > file default (100). The definition generates
   * `s0`..`sN-1` from it; only the options-chains jobs read it.
   */
  optionsChainsShards(jobId: string): number;
  /** Where the job's cadence came from (env knob / D1 row / file default). */
  cadenceSource(jobId: string): FeedJobConfigSource;
  /** Where the job's freshness bound came from. */
  staleSource(jobId: string): FeedJobConfigSource;
  /** Where the job's options-chains shard count came from. */
  optionsChainsShardsSource(jobId: string): FeedJobConfigSource;
  /**
   * #7416 (#7523) — the Alpaca options-chains fetch caps, resolved
   * env > D1 > file default (5 / 10000 / 100). The runtime fetch
   * reads them through buildAlpacaOptionsConfig (env > file);
   * these methods are the operator-managed view (UX / route).
   */
  optionsChainsContractPageCap(): number;
  optionsChainsContractLimit(): number;
  optionsChainsSnapshotSymbolLimit(): number;
  /** Where each options-chains cap came from. */
  optionsChainsContractPageCapSource(): FeedJobConfigSource;
  optionsChainsContractLimitSource(): FeedJobConfigSource;
  optionsChainsSnapshotSymbolLimitSource(): FeedJobConfigSource;
  /**
   * #7358 — the per-index minimum member count: a snapshot below
   * it is refused, never stored. D1 row > the INDEX_MIN_MEMBERS
   * file default; an index with no floor (unknown to the table)
   * reads 0 (no guard — today's behavior).
   */
  minMembers(index: string): number;
  /** The resolved minima for every known refresh index. */
  minMembersByIndex(): Record<string, number>;
  /** Where the index's minimum came from. */
  minMembersSource(index: string): FeedJobConfigSource;
  /**
   * #7422 — the definitions switch, resolved env > D1 > file
   * default (false). OFF runs feed jobs from the file catalogue
   * only; ON reads/writes the stored D1 definitions registry.
   */
  useStoredDefinitions: boolean;
  /** Where the definitions switch came from. */
  useStoredDefinitionsSource(): FeedJobConfigSource;
  /**
   * The knobs record for `buildFeedJobRegistry`: the caller's env strings
   * plus D1 rows translated to knob names, filling only gaps the env does
   * not set. Identical to the caller's record when no D1 rows exist.
   */
  mergedKnobs(
    envStrings: Record<string, string | undefined>,
  ): Record<string, string | undefined>;
  /** Effective values + their source, for the route / UX. */
  view(): Record<string, FeedJobConfigValueView>;
}

type EnvStrings = Record<string, string | undefined>;

/** #7422 — the definitions switch env knob. */
export const FEED_JOB_USE_STORED_DEFINITIONS_KNOB =
  "FEED_JOB_USE_STORED_DEFINITIONS";

/**
 * #7422 — strict env-knob parse for the switch (the #4312 idiom):
 * only "true"/"false"/"1"/"0" (case-insensitive) resolve; anything
 * else fails closed by name, never silently treated as the default.
 */
function parseUseStoredDefinitionsEnv(raw: string): boolean {
  const value = raw.trim().toLowerCase();
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  throw new Error(
    `FEED_JOB_CONFIG_INVALID: invalid feed-job config value for "${FEED_JOB_USE_STORED_DEFINITIONS_KNOB}": the value must be "true" or "false".`,
  );
}

const TIMEOUT_KEY_BY_KNOB: Record<string, string> = {
  [FEED_JOB_TIMEOUT_KNOBS.refreshMs]: FEED_JOB_CONFIG_KEYS.timeoutRefreshMs,
  [FEED_JOB_TIMEOUT_KNOBS.fetchMs]: FEED_JOB_CONFIG_KEYS.timeoutFetchMs,
  [FEED_JOB_TIMEOUT_KNOBS.captureMs]: FEED_JOB_CONFIG_KEYS.timeoutCaptureMs,
  [FEED_JOB_TIMEOUT_KNOBS.executionMs]: FEED_JOB_CONFIG_KEYS.timeoutExecutionMs,
  [FEED_JOB_TIMEOUT_KNOBS.verifyMs]: FEED_JOB_CONFIG_KEYS.timeoutVerifyMs,
};

/** The file-default index → source-family routing (the #1852 groups). */
function defaultIndexSourceByIndex(): Record<string, IndexSourceFamily> {
  const out: Record<string, IndexSourceFamily> = {};
  for (const index of INDEX_REFRESH_INDICES.wikipedia) out[index] = "wikipedia";
  for (const index of INDEX_REFRESH_INDICES.holdings) out[index] = "holdings";
  for (const index of INDEX_REFRESH_INDICES.listings) out[index] = "listings";
  return out;
}

/**
 * #7245 — the per-job options-chains shard-count key:
 * `feedJob:<jobId>:optionsChainsShards`. Validated once, in the
 * ports module (#7416 added the validator arm) — the resolver
 * reads these rows through the shared row parser below, like
 * every other key.
 */
export function feedJobOptionsChainsShardsKey(jobId: string): string {
  return `feedJob:${jobId}:optionsChainsShards`;
}

/**
 * Resolve the snapshot from the string env + the D1 rows as loaded. Throws
 * by name on an invalid stored row (fail-closed, #4312).
 */
export function resolveFeedJobConfig(
  env: EnvStrings,
  rows: FeedJobConfigRow[],
): ResolvedFeedJobConfig {
  const byKey = new Map<string, unknown>();
  for (const row of rows) {
    byKey.set(row.key, parseFeedJobConfigRow(row));
  }
  const hasRow = (key: string): boolean => byKey.has(key);
  const rowNumber = (key: string): number | undefined => {
    const value = byKey.get(key);
    return typeof value === "number" ? value : undefined;
  };

  // Timeouts: translate D1 rows to knob names, fill env gaps, reuse the
  // existing resolver exactly (its per-bound validation still applies).
  const timeoutEnv: Record<string, unknown> = { ...env };
  for (const [knob, key] of Object.entries(TIMEOUT_KEY_BY_KNOB)) {
    if (timeoutEnv[knob] === undefined && hasRow(key)) {
      timeoutEnv[knob] = String(rowNumber(key));
    }
  }
  const timeouts = resolveFeedJobTimeouts(timeoutEnv);

  const maxAgeDays = {
    wikipedia:
      rowNumber(FEED_JOB_CONFIG_KEYS.maxAgeDaysWikipedia) ??
      DEFAULT_MAX_AGE_DAYS.wikipedia,
    holdings:
      rowNumber(FEED_JOB_CONFIG_KEYS.maxAgeDaysHoldings) ??
      DEFAULT_MAX_AGE_DAYS.holdings,
  };

  const holdingsUrlTemplate =
    (byKey.get(FEED_JOB_CONFIG_KEYS.holdingsUrlTemplate) as string | undefined) ??
    ISHARES_HOLDINGS_URL_TEMPLATE;
  const holdingsProducts = {
    ...ISHARES_HOLDINGS_PRODUCTS,
    ...((byKey.get(FEED_JOB_CONFIG_KEYS.holdingsProducts) as
      | Record<string, { productId: string; slug: string }>
      | undefined) ?? {}),
  };

  const holdingsEtfByIndex: Record<string, string> = { ...HOLDINGS_ETF_BY_INDEX };
  const wikipediaLayouts: Record<string, WikipediaLayout> = { ...WIKIPEDIA_LAYOUTS };
  const indexSourceByIndex = defaultIndexSourceByIndex();
  const cadenceByJob = new Map<string, number>();
  const staleByJob = new Map<string, number>();
  const shardsByJob = new Map<string, number>();
  const minMembersRows = new Map<string, number>();
  for (const [key, value] of byKey) {
    if (key.startsWith("feedJob:holdings:etf:") && typeof value === "string") {
      holdingsEtfByIndex[key.slice("feedJob:holdings:etf:".length)] = value;
    } else if (
      key.startsWith("feedJob:wikipedia:layout:") &&
      typeof value === "object" &&
      value !== null
    ) {
      wikipediaLayouts[key.slice("feedJob:wikipedia:layout:".length)] =
        value as WikipediaLayout;
    } else if (key.startsWith("feedJob:indexSource:")) {
      indexSourceByIndex[key.slice("feedJob:indexSource:".length)] =
        value as IndexSourceFamily;
    } else if (key.startsWith("feedJob:") && key.endsWith(":cadenceMinutes")) {
      cadenceByJob.set(
        key.slice("feedJob:".length, -":cadenceMinutes".length),
        value as number,
      );
    } else if (key.startsWith("feedJob:") && key.endsWith(":staleAfterMinutes")) {
      staleByJob.set(
        key.slice("feedJob:".length, -":staleAfterMinutes".length),
        value as number,
      );
    } else if (key.startsWith("feedJob:") && key.endsWith(":optionsChainsShards")) {
      shardsByJob.set(
        key.slice("feedJob:".length, -":optionsChainsShards".length),
        value as number,
      );
    } else if (key.startsWith("feedJob:minMembers:")) {
      minMembersRows.set(
        key.slice("feedJob:minMembers:".length),
        value as number,
      );
    }
  }

  const userAgent =
    (byKey.get(FEED_JOB_CONFIG_KEYS.userAgent) as string | undefined) ??
    WIKIPEDIA_INDEX_USER_AGENT;
  const keepPerIndex =
    rowNumber(FEED_JOB_CONFIG_KEYS.keepPerIndex) ?? 10;
  const etfExcludeSymbols = (
    (byKey.get(FEED_JOB_CONFIG_KEYS.etfExcludeSymbols) as string[] | undefined) ??
    [...ETF_EXCLUDE_SYMBOLS]
  ).map((symbol) => symbol.toUpperCase());

  // #7654 — the #7422 file-only switch is retired: stored D1
  // definitions are mandatory for FK integrity (instance rows
  // reference definition-version parents). Env/D1 OFF values are
  // parsed for validation above but can no longer select the
  // file-only composition that broke seeding/feed runs.
  if (env[FEED_JOB_USE_STORED_DEFINITIONS_KNOB] !== undefined) {
    parseUseStoredDefinitionsEnv(
      env[FEED_JOB_USE_STORED_DEFINITIONS_KNOB] as string,
    );
  }
  const useStoredDefinitions = true;

  // #7416 — the options-chains caps: env knob > D1 row > file
  // default (5 / 10000 / 100). An invalid env knob reads the
  // fallback (the resolveFeedJobCount idiom); an invalid D1 row
  // already failed closed in the row loop.
  const resolveCap = (knob: string, key: string, fallback: number): number =>
    resolveFeedJobCount(env, knob, rowNumber(key) ?? fallback);
  const optionsChainsContractPageCap = resolveCap(
    FEED_JOB_OPTIONS_CHAINS_KNOBS.contractPageCap,
    FEED_JOB_CONFIG_KEYS.optionsChainsContractPageCap,
    FEED_JOB_DEFAULTS.optionsChainsContractPageCap,
  );
  const optionsChainsContractLimit = resolveCap(
    FEED_JOB_OPTIONS_CHAINS_KNOBS.contractLimit,
    FEED_JOB_CONFIG_KEYS.optionsChainsContractLimit,
    FEED_JOB_DEFAULTS.optionsChainsContractLimit,
  );
  const optionsChainsSnapshotSymbolLimit = resolveCap(
    FEED_JOB_OPTIONS_CHAINS_KNOBS.snapshotSymbolLimit,
    FEED_JOB_CONFIG_KEYS.optionsChainsSnapshotSymbolLimit,
    FEED_JOB_DEFAULTS.optionsChainsSnapshotSymbolLimit,
  );

  const sourceOf = (key: string, envKnob?: string): FeedJobConfigSource => {
    if (envKnob !== undefined && env[envKnob] !== undefined) return "env";
    return hasRow(key) ? "d1" : "file";
  };

  const snapshot: ResolvedFeedJobConfig = {
    timeouts,
    maxAgeDays,
    holdingsUrlTemplate,
    holdingsProducts,
    holdingsEtfByIndex,
    wikipediaLayouts,
    indexSourceByIndex,
    userAgent,
    keepPerIndex,
    etfExcludeSymbols,
    cadenceMinutes(jobId: string): number {
      return resolveFeedScheduleIntervalMinutes(
        env,
        jobId,
        cadenceByJob.get(jobId) ?? SUPRATIK_FEED_SCHEDULE_DEFAULT_INTERVAL_MINUTES,
      );
    },
    staleAfterMinutes(jobId: string): number {
      return resolveFeedJobStaleMinutes(
        env,
        jobId,
        staleByJob.get(jobId) ?? FEED_JOB_DEFAULTS.staleAfterMinutes,
      );
    },
    optionsChainsShards(jobId: string): number {
      return feedJobOptionsChainsShardsValue(
        env,
        jobId,
        shardsByJob.get(jobId) ?? FEED_JOB_DEFAULTS.optionsChainsShards,
      );
    },
    cadenceSource(jobId: string): FeedJobConfigSource {
      return sourceOf(
        feedJobCadenceKey(jobId),
        feedJobKnobKey(jobId, "CADENCE_MINUTES"),
      );
    },
    staleSource(jobId: string): FeedJobConfigSource {
      return sourceOf(
        feedJobStaleKey(jobId),
        feedJobKnobKey(jobId, "STALE_MINUTES"),
      );
    },
    optionsChainsShardsSource(jobId: string): FeedJobConfigSource {
      return sourceOf(
        feedJobOptionsChainsShardsKey(jobId),
        feedJobKnobKey(jobId, "OPTIONS_CHAINS_SHARDS"),
      );
    },
    optionsChainsContractPageCap(): number {
      return optionsChainsContractPageCap;
    },
    optionsChainsContractLimit(): number {
      return optionsChainsContractLimit;
    },
    optionsChainsSnapshotSymbolLimit(): number {
      return optionsChainsSnapshotSymbolLimit;
    },
    optionsChainsContractPageCapSource(): FeedJobConfigSource {
      return sourceOf(
        FEED_JOB_CONFIG_KEYS.optionsChainsContractPageCap,
        FEED_JOB_OPTIONS_CHAINS_KNOBS.contractPageCap,
      );
    },
    optionsChainsContractLimitSource(): FeedJobConfigSource {
      return sourceOf(
        FEED_JOB_CONFIG_KEYS.optionsChainsContractLimit,
        FEED_JOB_OPTIONS_CHAINS_KNOBS.contractLimit,
      );
    },
    optionsChainsSnapshotSymbolLimitSource(): FeedJobConfigSource {
      return sourceOf(
        FEED_JOB_CONFIG_KEYS.optionsChainsSnapshotSymbolLimit,
        FEED_JOB_OPTIONS_CHAINS_KNOBS.snapshotSymbolLimit,
      );
    },
    minMembers(index: string): number {
      return (
        minMembersRows.get(index) ??
        (INDEX_MIN_MEMBERS as Record<string, number>)[index] ??
        0
      );
    },
    minMembersByIndex(): Record<string, number> {
      const out: Record<string, number> = {};
      for (const index of [
        ...INDEX_REFRESH_INDICES.wikipedia,
        ...INDEX_REFRESH_INDICES.holdings,
        ...INDEX_REFRESH_INDICES.listings,
      ]) {
        out[index] = snapshot.minMembers(index);
      }
      for (const [index, value] of minMembersRows) {
        if (!(index in out)) out[index] = value;
      }
      return out;
    },
    minMembersSource(index: string): FeedJobConfigSource {
      return minMembersRows.has(index) ? "d1" : "file";
    },
    useStoredDefinitions,
    useStoredDefinitionsSource(): FeedJobConfigSource {
      return sourceOf(
        FEED_JOB_CONFIG_KEYS.useStoredDefinitions,
        FEED_JOB_USE_STORED_DEFINITIONS_KNOB,
      );
    },
    mergedKnobs(envStrings: EnvStrings): EnvStrings {
      const merged: EnvStrings = { ...envStrings };
      for (const [jobId, minutes] of cadenceByJob) {
        const knob = feedJobKnobKey(jobId, "CADENCE_MINUTES");
        if (merged[knob] === undefined) merged[knob] = String(minutes);
      }
      for (const [jobId, minutes] of staleByJob) {
        const knob = feedJobKnobKey(jobId, "STALE_MINUTES");
        if (merged[knob] === undefined) merged[knob] = String(minutes);
      }
      for (const [knob, key] of Object.entries(TIMEOUT_KEY_BY_KNOB)) {
        if (merged[knob] === undefined && hasRow(key)) {
          merged[knob] = String(rowNumber(key));
        }
      }
      return merged;
    },
    view(): Record<string, FeedJobConfigValueView> {
      const view: Record<string, FeedJobConfigValueView> = {};
      const put = (key: string, value: unknown, envKnob?: string) => {
        view[key] = { value, source: sourceOf(key, envKnob) };
      };
      put(FEED_JOB_CONFIG_KEYS.timeoutRefreshMs, timeouts.refreshMs, FEED_JOB_TIMEOUT_KNOBS.refreshMs);
      put(FEED_JOB_CONFIG_KEYS.timeoutFetchMs, timeouts.fetchMs, FEED_JOB_TIMEOUT_KNOBS.fetchMs);
      put(FEED_JOB_CONFIG_KEYS.timeoutCaptureMs, timeouts.captureMs, FEED_JOB_TIMEOUT_KNOBS.captureMs);
      put(FEED_JOB_CONFIG_KEYS.timeoutExecutionMs, timeouts.executionMs, FEED_JOB_TIMEOUT_KNOBS.executionMs);
      put(FEED_JOB_CONFIG_KEYS.timeoutVerifyMs, timeouts.verifyMs, FEED_JOB_TIMEOUT_KNOBS.verifyMs);
      put(FEED_JOB_CONFIG_KEYS.maxAgeDaysWikipedia, maxAgeDays.wikipedia);
      put(FEED_JOB_CONFIG_KEYS.maxAgeDaysHoldings, maxAgeDays.holdings);
      put(FEED_JOB_CONFIG_KEYS.holdingsUrlTemplate, holdingsUrlTemplate);
      put(FEED_JOB_CONFIG_KEYS.holdingsProducts, holdingsProducts);
      put(FEED_JOB_CONFIG_KEYS.userAgent, userAgent);
      put(FEED_JOB_CONFIG_KEYS.keepPerIndex, keepPerIndex);
      put(FEED_JOB_CONFIG_KEYS.etfExcludeSymbols, etfExcludeSymbols);
      put(
        FEED_JOB_CONFIG_KEYS.useStoredDefinitions,
        useStoredDefinitions,
        FEED_JOB_USE_STORED_DEFINITIONS_KNOB,
      );
      // #7416 — the options-chains caps.
      put(
        FEED_JOB_CONFIG_KEYS.optionsChainsContractPageCap,
        optionsChainsContractPageCap,
        FEED_JOB_OPTIONS_CHAINS_KNOBS.contractPageCap,
      );
      put(
        FEED_JOB_CONFIG_KEYS.optionsChainsContractLimit,
        optionsChainsContractLimit,
        FEED_JOB_OPTIONS_CHAINS_KNOBS.contractLimit,
      );
      put(
        FEED_JOB_CONFIG_KEYS.optionsChainsSnapshotSymbolLimit,
        optionsChainsSnapshotSymbolLimit,
        FEED_JOB_OPTIONS_CHAINS_KNOBS.snapshotSymbolLimit,
      );
      for (const [jobId, minutes] of cadenceByJob) {
        put(
          feedJobCadenceKey(jobId),
          snapshot.cadenceMinutes(jobId),
          feedJobKnobKey(jobId, "CADENCE_MINUTES"),
        );
      }
      for (const [jobId, minutes] of staleByJob) {
        put(
          feedJobStaleKey(jobId),
          snapshot.staleAfterMinutes(jobId),
          feedJobKnobKey(jobId, "STALE_MINUTES"),
        );
      }
      for (const [jobId, shards] of shardsByJob) {
        put(
          feedJobOptionsChainsShardsKey(jobId),
          snapshot.optionsChainsShards(jobId),
          feedJobKnobKey(jobId, "OPTIONS_CHAINS_SHARDS"),
        );
      }
      for (const [index, etf] of Object.entries(holdingsEtfByIndex)) {
        put(`feedJob:holdings:etf:${index}`, etf);
      }
      for (const [index, layout] of Object.entries(wikipediaLayouts)) {
        put(`feedJob:wikipedia:layout:${index}`, layout as WikipediaLayoutValue);
      }
      for (const [index, family] of Object.entries(indexSourceByIndex)) {
        put(`feedJob:indexSource:${index}`, family);
      }
      for (const [index, floor] of Object.entries(snapshot.minMembersByIndex())) {
        put(feedJobMinMembersKey(index), floor);
      }
      return view;
    },
  };
  return snapshot;
}

/**
 * Load the D1 rows (when the store is bound) and resolve. A null store —
 * unbound D1 — resolves env + file defaults, today's behavior.
 */
export async function resolveFeedJobConfigFromStore(
  env: EnvStrings,
  store: FeedJobConfigStore | null,
): Promise<ResolvedFeedJobConfig> {
  const rows = store ? await store.getAll() : [];
  return resolveFeedJobConfig(env, rows);
}

/**
 * The ONE load path for operation entries (the pipeline tick, the screen
 * dispatch, the data-providers route, the feed-pipeline ensure): build the
 * adapter from the Worker env and resolve once per operation. A deployment
 * with no AGENT_DB binding resolves env + file defaults — never throws
 * for the missing store.
 */
export async function loadFeedJobConfigSnapshot(
  env: Env,
): Promise<ResolvedFeedJobConfig> {
  const store = createFeedJobConfigAdapter(env);
  return resolveFeedJobConfigFromStore(envStringsOf(env), store);
}

/**
 * The degrade path for operation entries (tick, dispatch, ensure): a
 * transport failure reading the D1 rows (missing table before the
 * 0103 migration lands, an unbound or stub D1 in tests) falls back
 * to env + file defaults — the previous behavior — and reports the
 * failure through `onError` instead of failing the operation. An
 * INVALID stored row (FEED_JOB_CONFIG_INVALID) is never swallowed:
 * it rethrows, because a corrupt operator value must surface, not
 * silently read as its default.
 */
export async function loadFeedJobConfigSnapshotOrDefaults(
  env: Env,
  onError?: (err: unknown) => void,
): Promise<ResolvedFeedJobConfig> {
  try {
    return await loadFeedJobConfigSnapshot(env);
  } catch (err) {
    if (
      err instanceof Error &&
      err.message.startsWith("FEED_JOB_CONFIG_INVALID")
    ) {
      throw err;
    }
    onError?.(err);
    return resolveFeedJobConfig(envStringsOf(env), []);
  }
}

/** The string-valued env entries (the registries' knob source). */
function envStringsOf(env: Env): EnvStrings {
  const out: EnvStrings = {};
  for (const [key, value] of Object.entries(
    env as unknown as Record<string, unknown>,
  )) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}
