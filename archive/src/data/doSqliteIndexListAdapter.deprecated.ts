/**
 * @deprecated Superseded by D1 adapters (#7530 DO-exit). Zero callers verified on main 2026-12-21. Archive follows per gitops deprecation lifecycle. #CDO-mha7
 */
/**
 * Retired DO-SQLite index-list adapter (#7298 / #6116).
 * Superseded by `D1IndexListStore` in `src/data/d1IndexListAdapter.ts`.
 */
import type { IndexId, IndexMember } from "../trading";
import { BusinessError } from "../outcomes/outcomeAspects";
import type {
  IndexListArtifact,
  IndexListSqlExecutor,
  IndexListStore,
  IndexListStoreOptions,
} from "./indexListPorts";

/**
 * @deprecated Superseded by D1IndexListStore / createD1IndexListStore in src/data/d1IndexListAdapter.ts.
 */
export class SqlIndexListStore implements IndexListStore {
  constructor(
    _sql: IndexListSqlExecutor,
    _options?: IndexListStoreOptions,
  ) {}

  private retired(): never {
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE");
  }

  async store(_input: {
    index: IndexId;
    snapshotDate: string;
    symbols: IndexMember[];
    source: string;
    sourceLabel: string;
    derivedFromHoldings: boolean;
    nowIso?: string;
  }): Promise<IndexListArtifact> {
    return this.retired();
  }

  async latest(_index: IndexId): Promise<IndexListArtifact | undefined> {
    return this.retired();
  }
}
