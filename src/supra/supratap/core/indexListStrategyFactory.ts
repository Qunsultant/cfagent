/**
 * #8045 — Factory: seed adapterKind -> index-list strategy.
 *
 * The seed row names the adapterKind (seeds/feedJobs.ts universe
 * rows; seeds/providers.ts provider rows); composition roots bind
 * the creators for the kinds they can serve (fetchers injected).
 * Unknown kind and unbound kind refuse named — never a silent
 * substitute provider.
 */
import {
  INDEX_LIST_ADAPTER_KINDS,
  IndexListError,
  type IndexListAdapterKind,
  type IndexListStrategy,
} from "../ports/indexListStrategy";

export type IndexListStrategyCreators = Partial<
  Record<IndexListAdapterKind, () => IndexListStrategy>
>;

export function createIndexListStrategy(
  adapterKind: IndexListAdapterKind,
  creators: IndexListStrategyCreators,
): IndexListStrategy {
  if (!(INDEX_LIST_ADAPTER_KINDS as readonly string[]).includes(adapterKind)) {
    throw new IndexListError(
      `FAILURE_INDEX_LIST_ADAPTER_UNKNOWN: "${adapterKind}" is not an index-list adapterKind (${INDEX_LIST_ADAPTER_KINDS.join(", ")})`,
    );
  }
  const create = creators[adapterKind];
  if (!create) {
    throw new IndexListError(
      `FAILURE_INDEX_LIST_ADAPTER_UNBOUND: no creator bound for adapterKind "${adapterKind}" on this host`,
    );
  }
  return create();
}
