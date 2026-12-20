/**
 * src/data/d1WatchlistAdapter.ts — issue #7980 (#7456 PR3):
 * the D1 implementation of AsyncWatchlistPort over
 * mas_watchlists, binding the generic D1 repository engine
 * to the family's drizzle table. tenant_id is a D1-side
 * attribution column the WatchlistRecord does not carry: it
 * is omitted from reads and never written (a full replace
 * must not NULL it).
 */
import { masWatchlists } from "./drizzleSchema";
import {
  D1RepositoryAdapter,
  type D1RepositoryDb,
} from "./d1RepositoryAdapter";
import type { AsyncWatchlistPort } from "./watchlistPorts";
import type { WatchlistRecord } from "../types";

export class D1WatchlistAdapter
  extends D1RepositoryAdapter<WatchlistRecord>
  implements AsyncWatchlistPort
{
  constructor(db: D1RepositoryDb) {
    super(db, {
      tableName: "mas_watchlists",
      table: masWatchlists,
      idField: "id",
      omitFromRecord: ["tenantId"],
    });
  }
}
