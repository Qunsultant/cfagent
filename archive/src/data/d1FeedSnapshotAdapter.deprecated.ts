/** @deprecated superseded-by: src/supra/supratap/adapters/d1FeedSnapshotAdapter.ts (#7665 residency slice 3; consumers import @supra/tap; zero callers of this path). Archived path-mirrored, content preserved. */
import { and, desc, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { masFeedSnapshots } from "./drizzleSchema";
import type { OptionsDataSnapshot } from "../trading";
import type {
  FeedSnapshotArtifact,
  FeedSnapshotLoadParams,
  FeedSnapshotStore,
  FeedSnapshotStoreOptions,
} from "./feedSnapshotPorts";

export type FeedSnapshotDb = DrizzleD1Database<{ masFeedSnapshots: typeof masFeedSnapshots }>;

export function createD1FeedSnapshotDb(d1: D1Database): FeedSnapshotDb {
  return createDrizzleD1Db(d1, { schema: { masFeedSnapshots } });
}

export class D1FeedSnapshotStore {
  private readonly idFactory: () => string;
  private readonly keepPerSymbol: number;

  constructor(private readonly db: FeedSnapshotDb, options: FeedSnapshotStoreOptions = {}) {
    this.idFactory = options.idFactory ?? (() => crypto.randomUUID());
    this.keepPerSymbol = options.keepPerSymbol ?? 10;
  }

  async store(input: {
    userLogin: string;
    symbol: string;
    snapshot: OptionsDataSnapshot;
    asOf: string;
    dataSource: string;
    loadParams: FeedSnapshotLoadParams;
    nowIso?: string;
  }): Promise<FeedSnapshotArtifact> {
    const symbol = input.symbol.toUpperCase().trim();
    const id = this.idFactory();
    const createdAt = input.nowIso ?? new Date().toISOString();
    await this.db.insert(masFeedSnapshots).values({
      id,
      createdAt,
      userLogin: input.userLogin,
      symbol,
      asOf: input.asOf,
      dataSource: input.dataSource,
      snapshotJson: JSON.stringify(input.snapshot),
      loadParamsJson: JSON.stringify(input.loadParams),
    });
    const rows = await this.db
      .select({ id: masFeedSnapshots.id })
      .from(masFeedSnapshots)
      .where(and(eq(masFeedSnapshots.userLogin, input.userLogin), eq(masFeedSnapshots.symbol, symbol)))
      .orderBy(desc(masFeedSnapshots.createdAt), desc(masFeedSnapshots.id));
    for (const excess of rows.slice(this.keepPerSymbol)) {
      await this.db.delete(masFeedSnapshots).where(eq(masFeedSnapshots.id, excess.id));
    }
    return {
      id,
      userLogin: input.userLogin,
      symbol,
      snapshot: input.snapshot,
      asOf: input.asOf,
      dataSource: input.dataSource,
      loadParams: input.loadParams,
      createdAt,
    };
  }

  async latest(userLogin: string, symbol: string): Promise<FeedSnapshotArtifact | undefined> {
    const rows = await this.db
      .select()
      .from(masFeedSnapshots)
      .where(and(eq(masFeedSnapshots.userLogin, userLogin), eq(masFeedSnapshots.symbol, symbol.toUpperCase().trim())))
      .orderBy(desc(masFeedSnapshots.createdAt), desc(masFeedSnapshots.id))
      .limit(1);
    return rows[0] ? this.rowToArtifact(rows[0]) : undefined;
  }

  async byId(userLogin: string, id: string): Promise<FeedSnapshotArtifact | undefined> {
    const rows = await this.db
      .select()
      .from(masFeedSnapshots)
      .where(and(eq(masFeedSnapshots.userLogin, userLogin), eq(masFeedSnapshots.id, id)))
      .limit(1);
    return rows[0] ? this.rowToArtifact(rows[0]) : undefined;
  }

  private rowToArtifact(row: typeof masFeedSnapshots.$inferSelect): FeedSnapshotArtifact {
    return {
      id: row.id,
      userLogin: row.userLogin,
      symbol: row.symbol,
      snapshot: JSON.parse(row.snapshotJson) as OptionsDataSnapshot,
      asOf: row.asOf,
      dataSource: row.dataSource,
      loadParams: JSON.parse(row.loadParamsJson) as FeedSnapshotLoadParams,
      createdAt: row.createdAt,
    };
  }
}
