/**
 * #8045 — the index-list Strategy port (SupraTap ports).
 *
 * One interface per provider variation: fetch(index) -> membership.
 * Wikipedia tables, iShares holdings files, and Nasdaq listings
 * selectors are strategies behind this port; the core job skeleton
 * never branches on provider. `adapterKind` is the seed identity
 * (seeds/providers.ts rows / FeedJobSeed.adapterKind) the factory
 * resolves — provider is data, not a code path in the job.
 */
import type { IndexId, IndexMembership } from "../../../trading";

export const INDEX_LIST_ADAPTER_KINDS = [
  "wikipedia",
  "ishares-holdings",
  "nasdaq-listings",
] as const;

export type IndexListAdapterKind = (typeof INDEX_LIST_ADAPTER_KINDS)[number];

export interface IndexListStrategy {
  readonly adapterKind: IndexListAdapterKind;
  fetch(index: IndexId): Promise<IndexMembership>;
}

/** Adapt the existing membership service shape onto the strategy port. */
export function strategyFromMembershipPort(
  adapterKind: IndexListAdapterKind,
  port: { getMembers(index: IndexId): Promise<IndexMembership> },
): IndexListStrategy {
  return { adapterKind, fetch: (index) => port.getMembers(index) };
}

/** Named index-list failure — never a silent partial/empty list. */
export class IndexListError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IndexListError";
  }
}
