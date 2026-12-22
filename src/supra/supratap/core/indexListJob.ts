/**
 * #8045 — the one parameterized index-list job (SupraTap core).
 *
 * Template Method skeleton, moved from src/services/indexListJob.ts
 * (#1980) and parameterized: select indices -> fetch through the
 * strategy port -> floor-validate -> snapshot -> store -> named
 * failures. Partial completes naming failures; all-failed throws so
 * the run stays due for retry. Provider variation lives only in
 * adapters behind ports/indexListStrategy.ts, resolved by the
 * factory from the seed adapterKind. Parameters (indices, cadence,
 * freshness, floors) live in seed definitions (seeds/feedJobs.ts
 * FeedJobSeed rows, seeded to D1) and the feed-job config — never
 * in this skeleton. Deterministic only: nothing for agents/DOs.
 *
 * Index groups follow the #1852 routing: Wikipedia tables weekly
 * (10-day cap), ETF holdings daily (3-day budget), listings weekly.
 * Sectors are a composite under the sp500 page; russell3000 is the
 * IWB+IWM union leaf the holdings strategy serves as one index.
 */
import type { IndexListStore } from "../../../data/indexListPorts";
import type { IndexId } from "../../../trading";
import { SECTOR_IDS } from "../../suprareg/catalogue/sectors";
import {
  produceIndexListSnapshot,
  type IndexListDescriptor,
  type IndexListFetchService,
} from "./indexListProducer";
import { IndexListError, type IndexListStrategy } from "../ports/indexListStrategy";

export const INDEX_REFRESH_INDICES: {
  wikipedia: IndexId[];
  holdings: IndexId[];
  listings: IndexId[];
} = {
  wikipedia: ["dow", "sp500", "sp100", "nasdaq100", "sp400", ...SECTOR_IDS],
  holdings: ["russell2000", "russell1000", "russell3000"],
  listings: ["tech", "etf", "lev_etf"],
};

export type IndexRefreshOperation =
  | "index.refresh_wikipedia"
  | "index.refresh_holdings"
  | "index.refresh_listings";

/** Composite group expansion: dedupe, order preserved, leaves only. */
export function expandIndexGroup(indices: readonly IndexId[]): IndexId[] {
  return [...new Set(indices)];
}

export function indicesForRefreshOperation(operation: string): IndexId[] {
  if (operation === "index.refresh_wikipedia") return expandIndexGroup(INDEX_REFRESH_INDICES.wikipedia);
  if (operation === "index.refresh_holdings") return expandIndexGroup(INDEX_REFRESH_INDICES.holdings);
  if (operation === "index.refresh_listings") return expandIndexGroup(INDEX_REFRESH_INDICES.listings);
  throw new IndexListError(`Unknown index refresh operation: ${operation}`);
}

export interface IndexListJobResult {
  status: "completed" | "partial";
  artifacts: IndexListDescriptor[];
  failures: Array<{ index: IndexId; error: string }>;
  reason?: string;
}

/** A strategy, or the existing membership-service shape, fetch one index. */
export type IndexListFetch = IndexListStrategy | IndexListFetchService;

function asFetchService(fetch: IndexListFetch): IndexListFetchService {
  return "fetch" in fetch ? { getMembers: (index) => fetch.fetch(index) } : fetch;
}

/**
 * Refresh every named index through the injected strategy into the
 * store. The job never touches the network itself.
 */
export async function executeIndexListRefreshJob(args: {
  store: IndexListStore;
  service: IndexListFetch;
  indices: IndexId[];
  nowIso?: string;
  /** Per-index minimum member counts (feed-job config floors). */
  minMembersByIndex?: Record<string, number>;
}): Promise<IndexListJobResult> {
  if (!Array.isArray(args.indices) || args.indices.length === 0) {
    throw new IndexListError("index-list refresh job requires at least one index.");
  }
  const service = asFetchService(args.service);
  const artifacts: IndexListDescriptor[] = [];
  const failures: Array<{ index: IndexId; error: string }> = [];
  for (const index of expandIndexGroup(args.indices)) {
    try {
      artifacts.push(
        await produceIndexListSnapshot({
          store: args.store,
          service,
          index,
          nowIso: args.nowIso,
          minMembers: args.minMembersByIndex?.[index] ?? 0,
        }),
      );
    } catch (err) {
      failures.push({ index, error: err instanceof Error ? err.message : String(err) });
    }
  }
  if (artifacts.length === 0) {
    throw new IndexListError(
      `Index-list refresh failed for every index (${failures.map((f) => `${f.index}: ${f.error}`).join("; ")})`,
    );
  }
  const partial = failures.length > 0;
  return {
    status: partial ? "partial" : "completed",
    artifacts,
    failures,
    ...(partial
      ? { reason: `partial index refresh: ${failures.map((f) => f.index).join(", ")} failed` }
      : {}),
  };
}

/**
 * Bind a store + strategy once, run either refresh operation by
 * name. The caller owns the fetchers; this adds no network.
 */
export function createIndexListRefreshExecutor(args: {
  store: IndexListStore;
  service: IndexListFetch;
  nowIso?: string;
  minMembersByIndex?: Record<string, number>;
}): (operation: IndexRefreshOperation) => Promise<IndexListJobResult> {
  return (operation) =>
    executeIndexListRefreshJob({
      store: args.store,
      service: args.service,
      indices: indicesForRefreshOperation(operation),
      nowIso: args.nowIso,
      ...(args.minMembersByIndex
        ? { minMembersByIndex: args.minMembersByIndex }
        : {}),
    });
}
