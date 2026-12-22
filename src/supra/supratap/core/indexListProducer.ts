/**
 * Issue #1980 — the stored index-list producer: fetch one index
 * through the #1852 port (injected service — the producer never
 * touches the network directly) and store it as one artifact.
 *
 * Honesty rules, the feed producer's rules carried over:
 * - A failed fetch is NEVER stored as an artifact: the throw
 *   propagates before any store call.
 * - A zero-member result is refused, not stored: an empty list
 *   is not a dataset, it is a broken fetch wearing a snapshot
 *   date. (#1852's adapters already refuse empty tables/files;
 *   this is the second, producer-side guard for adapters that
 *   do not.)
 * - #7358 — a result below the index's configured minimum member
 *   count is refused the same way: a partial parse (a 25-row
 *   partial snapshot) is a broken fetch wearing a snapshot
 *   date, and storing it would freeze the universe short. The
 *   floor rides `minMembers` (the feed-job config's per-index
 *   floor, D1 row > file default); absent/zero ⇒ no floor,
 *   exactly as before.
 * - The descriptor carries counts, NOT bytes: symbols live in
 *   the store, never in a job result.
 */
import type {
  IndexListStore,
} from "../../../data/indexListPorts";
import { IndexListError } from "../ports/indexListStrategy";
import type {
  IndexId,
  IndexMembershipPort,
} from "../../../trading";

export interface IndexListDescriptor {
  artifactId: string;
  index: IndexId;
  snapshotDate: string;
  source: string;
  sourceLabel: string;
  memberCount: number;
}

/** A service shape is any port: the producer fetches one index through it. */
export type IndexListFetchService = Pick<IndexMembershipPort, "getMembers">;

export async function produceIndexListSnapshot(args: {
  store: IndexListStore;
  /** #1852 service (or a single adapter) — fetchers injected, never network here. */
  service: IndexListFetchService;
  index: IndexId;
  nowIso?: string;
  /**
   * #7358 — the floor for this index (the feed-job config's
   * per-index minimum). Absent/zero ⇒ no floor, exactly as
   * before; a result below a positive floor is refused, never
   * stored.
   */
  minMembers?: number;
}): Promise<IndexListDescriptor> {
  const membership = await args.service.getMembers(args.index);
  if (!membership.symbols || membership.symbols.length === 0) {
    throw new IndexListError(
      `Index list for ${args.index} not stored: zero-member result — refusing an empty list`,
    );
  }
  const floor = args.minMembers ?? 0;
  if (floor > 0 && membership.symbols.length < floor) {
    throw new IndexListError(
      `Index list for ${args.index} not stored: ${membership.symbols.length}-member result is below the configured minimum of ${floor} — refusing a partial snapshot`,
    );
  }
  const stored = await args.store.store({
    index: membership.index,
    snapshotDate: membership.snapshotDate,
    symbols: membership.symbols,
    source: membership.source,
    sourceLabel: membership.sourceLabel,
    derivedFromHoldings: membership.derivedFromHoldings,
    nowIso: args.nowIso,
  });
  return {
    artifactId: stored.id,
    index: stored.index,
    snapshotDate: stored.snapshotDate,
    source: stored.source,
    sourceLabel: stored.sourceLabel,
    memberCount: stored.symbols.length,
  };
}
