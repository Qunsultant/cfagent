/**
 * Issue #6799 — the feed-job config port: the D1-backed home for every
 * feed-job parameter, constant, and default the slice externalizes.
 *
 * Shape follows the billing-policy precedent (#2202): one row per key in
 * `agent_feed_job_config` (migration 0103: key / value_json /
 * updated_at_ms). Unlike billing policy, `ensure` seeds NOTHING: a missing
 * row reads as its file default (the otel-overrides precedent, #5086) —
 * per-job rows are derived from the registry, not a fixed set, so seeding
 * them would freeze file defaults into D1. The GET route returns the
 * merged view (env > D1 > file) with each value's source, so an operator
 * always sees why a value is what it is.
 *
 * Key namespace (one namespace, no second): `feedJob:<scope>:<name>`.
 * - per-job: `feedJob:<jobId>:cadenceMinutes` / `:staleAfterMinutes` /
 *   `:optionsChainsShards` (#7245; the validator arm landed in #7416,
 *   so the route write path and the resolver read path validate once)
 * - timeouts: `feedJob:timeouts:<refreshMs|fetchMs|captureMs|executionMs|verifyMs>`
 * - options chains (#7416): `feedJob:optionsChains:<contractPageCap|
 *   contractLimit|snapshotSymbolLimit>`
 * - budgets: `feedJob:maxAgeDays:<wikipedia|holdings>`
 * - holdings source: `feedJob:holdings:urlTemplate`, `feedJob:holdings:products`
 *   (JSON map ticker → { productId, slug }), `feedJob:holdings:etf:<index>`
 * - wikipedia source: `feedJob:wikipedia:layout:<index>` (JSON layout)
 * - routing: `feedJob:indexSource:<index>` ("wikipedia" | "holdings" | "listings")
 * - minimum members: `feedJob:minMembers:<index>` (positive integer;
 *   #7358 — a snapshot below the floor is refused, never stored)
 * - misc: `feedJob:userAgent`, `feedJob:indexLists:keepPerIndex`,
 *   `feedJob:indexLists:etfExcludeSymbols` (JSON array)
 * - definitions source (#7422): `feedJob:useStoredDefinitions` (JSON
 *   boolean) — whether feed runs read/write the stored D1
 *   definitions registry; false (the file default) runs from the
 *   file catalogue only.
 *
 * Validation is fail-closed by name (the #4312 idiom): an unknown key, a
 * mistyped value, or an out-of-range number throws naming the key — never
 * silently treated as the default. One validation serves the route (write
 * time) and the resolver (read time).
 */

/** One stored row. */
export interface FeedJobConfigRow {
  key: string;
  valueJson: string;
  updatedAtMs: number;
}

/** The store surface. `getAll` returns every stored row, key order. */
export interface FeedJobConfigStore {
  getAll(): Promise<FeedJobConfigRow[]>;
  get(key: string): Promise<FeedJobConfigRow | null>;
  set(key: string, valueJson: string): Promise<FeedJobConfigRow>;
  /** Remove one row (clear an override — the value returns to env / file). */
  delete(key: string): Promise<void>;
}

/** Per-job key builders (jobId as-is, e.g. `wikipedia-universe`). */
export function feedJobCadenceKey(jobId: string): string {
  return `feedJob:${jobId}:cadenceMinutes`;
}

export function feedJobStaleKey(jobId: string): string {
  return `feedJob:${jobId}:staleAfterMinutes`;
}

/** Global (non-per-job) keys. */
export const FEED_JOB_CONFIG_KEYS = {
  timeoutRefreshMs: "feedJob:timeouts:refreshMs",
  timeoutFetchMs: "feedJob:timeouts:fetchMs",
  timeoutCaptureMs: "feedJob:timeouts:captureMs",
  timeoutExecutionMs: "feedJob:timeouts:executionMs",
  timeoutVerifyMs: "feedJob:timeouts:verifyMs",
  maxAgeDaysWikipedia: "feedJob:maxAgeDays:wikipedia",
  maxAgeDaysHoldings: "feedJob:maxAgeDays:holdings",
  holdingsUrlTemplate: "feedJob:holdings:urlTemplate",
  holdingsProducts: "feedJob:holdings:products",
  userAgent: "feedJob:userAgent",
  keepPerIndex: "feedJob:indexLists:keepPerIndex",
  etfExcludeSymbols: "feedJob:indexLists:etfExcludeSymbols",
  /** #7422 — the definitions switch: stored D1 registry or file only. */
  useStoredDefinitions: "feedJob:useStoredDefinitions",
  /**
   * #7416 (#7523) — the Alpaca options-chains fetch caps (were code
   * literals in src/trading/alpaca/optionsData.ts): contract pages
   * per underlying, contracts per page, symbols per snapshot chunk.
   */
  optionsChainsContractPageCap: "feedJob:optionsChains:contractPageCap",
  optionsChainsContractLimit: "feedJob:optionsChains:contractLimit",
  optionsChainsSnapshotSymbolLimit: "feedJob:optionsChains:snapshotSymbolLimit",
} as const;

/** Per-index key builders. */
export function feedJobHoldingsEtfKey(index: string): string {
  return `feedJob:holdings:etf:${index}`;
}

export function feedJobWikipediaLayoutKey(index: string): string {
  return `feedJob:wikipedia:layout:${index}`;
}

export function feedJobIndexSourceKey(index: string): string {
  return `feedJob:indexSource:${index}`;
}

/** #7358 — the per-index minimum member count floor. */
export function feedJobMinMembersKey(index: string): string {
  return `feedJob:minMembers:${index}`;
}

export type IndexSourceFamily = "wikipedia" | "holdings" | "listings";

const INDEX_SOURCE_FAMILIES: readonly string[] = [
  "wikipedia",
  "holdings",
  "listings",
];

/** A Wikipedia table layout (page slug + column indices), per index. */
export interface WikipediaLayoutValue {
  page: string;
  symbolCol: number;
  nameCol: number;
  sectorCol: number;
  exchangeCol: number | null;
}

function fail(key: string, why: string): never {
  throw new Error(
    `FEED_JOB_CONFIG_INVALID: invalid feed-job config value for "${key}": ${why}.`,
  );
}

function assertPositiveInteger(key: string, value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    fail(key, "the value must be a positive integer");
  }
  return value as number;
}

function assertNonEmptyString(key: string, value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    fail(key, "the value must be a non-empty string");
  }
  return value as string;
}

function parseJson(key: string, raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    fail(key, `the stored JSON does not parse: ${raw.slice(0, 80)}`);
  }
}

/**
 * Validate a key's SHAPE only (no value) — the delete path: POSTing
 * `null` for a key removes its D1 row, returning the value to env /
 * file. The key grammar lives here once; the value validator below
 * calls this first.
 */
export function assertFeedJobConfigKey(key: string): void {
  if (typeof key !== "string" || !key.startsWith("feedJob:")) {
    fail(key, 'feed-job config keys start with "feedJob:"');
  }
  const parts = key.split(":");
  if (
    parts.length === 3 &&
    (parts[2] === "cadenceMinutes" || parts[2] === "staleAfterMinutes")
  ) {
    return;
  }
  // #7416 (#7523) — the per-job options-chains shard count:
  // `feedJob:<jobId>:optionsChainsShards`. The read path already
  // owned it (#7245); this arm opens the route write path (and the
  // UX edit) to the same key, so the one validation serves both.
  if (parts.length === 3 && parts[2] === "optionsChainsShards") {
    return;
  }
  if ((Object.values(FEED_JOB_CONFIG_KEYS) as readonly string[]).includes(key)) {
    return;
  }
  if (parts.length === 4 && parts[1] === "holdings" && parts[2] === "etf") {
    return;
  }
  if (parts.length === 4 && parts[1] === "wikipedia" && parts[2] === "layout") {
    return;
  }
  if (parts.length === 3 && parts[1] === "indexSource") {
    return;
  }
  if (parts.length === 3 && parts[1] === "minMembers") {
    return;
  }
  fail(key, "unknown feed-job config key — no reader owns it");
}

/**
 * Validate + normalize one value for its key. Returns the normalized value
 * (numbers stay numbers, JSON stays parsed). Throws by name on anything
 * else — an unknown key, a mistyped value, or an out-of-range number.
 */
export function assertFeedJobConfigValue(key: string, value: unknown): unknown {
  assertFeedJobConfigKey(key);
  const parts = key.split(":");
  // Per-job cadence / stale: feedJob:<jobId>:cadenceMinutes|:staleAfterMinutes.
  if (parts.length === 3 && (parts[2] === "cadenceMinutes" || parts[2] === "staleAfterMinutes")) {
    return assertPositiveInteger(key, value);
  }
  // #7416 — per-job options-chains shards + the three global
  // options-chains caps: all positive integers.
  if (parts.length === 3 && parts[2] === "optionsChainsShards") {
    return assertPositiveInteger(key, value);
  }
  if (key === FEED_JOB_CONFIG_KEYS.optionsChainsContractPageCap ||
    key === FEED_JOB_CONFIG_KEYS.optionsChainsContractLimit ||
    key === FEED_JOB_CONFIG_KEYS.optionsChainsSnapshotSymbolLimit) {
    return assertPositiveInteger(key, value);
  }
  if (key === FEED_JOB_CONFIG_KEYS.timeoutRefreshMs ||
    key === FEED_JOB_CONFIG_KEYS.timeoutFetchMs ||
    key === FEED_JOB_CONFIG_KEYS.timeoutCaptureMs ||
    key === FEED_JOB_CONFIG_KEYS.timeoutExecutionMs ||
    key === FEED_JOB_CONFIG_KEYS.timeoutVerifyMs ||
    key === FEED_JOB_CONFIG_KEYS.maxAgeDaysWikipedia ||
    key === FEED_JOB_CONFIG_KEYS.maxAgeDaysHoldings ||
    key === FEED_JOB_CONFIG_KEYS.keepPerIndex) {
    return assertPositiveInteger(key, value);
  }
  if (key === FEED_JOB_CONFIG_KEYS.userAgent) {
    return assertNonEmptyString(key, value);
  }
  if (key === FEED_JOB_CONFIG_KEYS.holdingsUrlTemplate) {
    const template = assertNonEmptyString(key, value);
    for (const placeholder of ["{productId}", "{slug}", "{ticker}"]) {
      if (!template.includes(placeholder)) {
        fail(key, `the URL template must contain the ${placeholder} placeholder`);
      }
    }
    return template;
  }
  if (key === FEED_JOB_CONFIG_KEYS.holdingsProducts) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      fail(key, "the value must be a map of ticker to { productId, slug }");
    }
    const out: Record<string, { productId: string; slug: string }> = {};
    for (const [ticker, product] of Object.entries(value as Record<string, unknown>)) {
      if (typeof product !== "object" || product === null || Array.isArray(product)) {
        fail(key, `product "${ticker}" must be { productId, slug }`);
      }
      const { productId, slug } = product as Record<string, unknown>;
      out[ticker.toUpperCase()] = {
        productId: assertNonEmptyString(`${key}.${ticker}.productId`, productId),
        slug: assertNonEmptyString(`${key}.${ticker}.slug`, slug),
      };
    }
    if (Object.keys(out).length === 0) {
      fail(key, "the product map must name at least one ETF");
    }
    return out;
  }
  if (key === FEED_JOB_CONFIG_KEYS.etfExcludeSymbols) {
    if (!Array.isArray(value)) {
      fail(key, "the value must be an array of ticker symbols");
    }
    return value.map((symbol) => assertNonEmptyString(`${key}[]`, symbol).toUpperCase());
  }
  if (parts.length === 4 && parts[1] === "holdings" && parts[2] === "etf") {
    return assertNonEmptyString(key, value).toUpperCase();
  }
  if (parts.length === 4 && parts[1] === "wikipedia" && parts[2] === "layout") {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      fail(key, "the value must be a { page, symbolCol, nameCol, sectorCol, exchangeCol } layout");
    }
    const layout = value as Record<string, unknown>;
    const page = assertNonEmptyString(`${key}.page`, layout.page);
    const col = (name: string, allowNull: boolean): number | null => {
      const raw = layout[name];
      if (raw === null && allowNull) return null;
      if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0) {
        fail(key, `layout.${name} must be a non-negative integer${allowNull ? " or null" : ""}`);
      }
      return raw as number;
    };
    return {
      page,
      symbolCol: col("symbolCol", false) as number,
      nameCol: col("nameCol", false) as number,
      sectorCol: col("sectorCol", false) as number,
      exchangeCol: col("exchangeCol", true),
    } satisfies WikipediaLayoutValue;
  }
  if (parts.length === 3 && parts[1] === "indexSource") {
    if (typeof value !== "string" || !INDEX_SOURCE_FAMILIES.includes(value)) {
      fail(key, "the value must be one of wikipedia, holdings, listings");
    }
    return value as IndexSourceFamily;
  }
  if (parts.length === 3 && parts[1] === "minMembers") {
    return assertPositiveInteger(key, value);
  }
  if (key === FEED_JOB_CONFIG_KEYS.useStoredDefinitions) {
    if (typeof value !== "boolean") {
      fail(key, "the value must be a JSON boolean");
    }
    return value as boolean;
  }
  fail(key, "unknown feed-job config key — no reader owns it");
}

/** Validate a stored row's JSON and return the normalized value. */
export function parseFeedJobConfigRow(row: FeedJobConfigRow): unknown {
  return assertFeedJobConfigValue(row.key, parseJson(row.key, row.valueJson));
}

/** In-memory store (tests + unbound hosts). */
export class InMemoryFeedJobConfigStore implements FeedJobConfigStore {
  private readonly rows = new Map<string, FeedJobConfigRow>();

  async getAll(): Promise<FeedJobConfigRow[]> {
    return [...this.rows.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  }

  async get(key: string): Promise<FeedJobConfigRow | null> {
    return this.rows.get(key) ?? null;
  }

  async set(key: string, valueJson: string): Promise<FeedJobConfigRow> {
    const row: FeedJobConfigRow = { key, valueJson, updatedAtMs: Date.now() };
    this.rows.set(key, row);
    return row;
  }

  async delete(key: string): Promise<void> {
    this.rows.delete(key);
  }
}
