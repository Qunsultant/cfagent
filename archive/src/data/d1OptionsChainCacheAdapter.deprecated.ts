/** @deprecated superseded-by: src/supra/suprares/adapters/d1OptionsChainCacheAdapter.ts (#7665 residency slice 3; consumers import @supra/res; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * src/data/d1OptionsChainCacheAdapter.ts — issue #7980
 * (#7456 PR3): the D1 implementation of
 * AsyncOptionsChainCachePort over mas_options_chain_cache
 * (id = upper-cased symbol; TTL checked on read by the
 * consumer, exactly as on the DO leg), binding the generic
 * D1 repository engine to the family's drizzle table.
 */
import { masOptionsChainCache } from "./drizzleSchema";
import {
  D1RepositoryAdapter,
  type D1RepositoryDb,
} from "./d1RepositoryAdapter";
import type { AsyncOptionsChainCachePort } from "./optionsChainCachePorts";
import type { OptionsChainCacheRecord } from "../types";

export class D1OptionsChainCacheAdapter
  extends D1RepositoryAdapter<OptionsChainCacheRecord>
  implements AsyncOptionsChainCachePort
{
  constructor(db: D1RepositoryDb) {
    super(db, {
      tableName: "mas_options_chain_cache",
      table: masOptionsChainCache,
      idField: "id",
    });
  }
}
