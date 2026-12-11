import { and, desc, eq, isNull, lt, or, count } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { masDiscoverySetupRuns } from "./drizzleSchema";
import {
  DISCOVERY_MODEL_VERSION,
  DISCOVERY_SETUP_RUN_MAX_ROWS,
  DISCOVERY_SETUP_RUN_RETENTION_DAYS,
  discoverySetupRunVisibleToCaller,
  validateDiscoveryRunCounts,
  type DiscoverySetupRunInput,
  type DiscoverySetupStore,
  type DiscoverySetupStoreOptions,
  type StoredDiscoverySetupRun,
} from "./discoverySetupPorts";

export type DiscoverySetupDb = DrizzleD1Database<{ masDiscoverySetupRuns: typeof masDiscoverySetupRuns }>;
export function createD1DiscoverySetupDb(d1: D1Database): DiscoverySetupDb {
  return createDrizzleD1Db(d1, { schema: { masDiscoverySetupRuns } });
}

export class D1DiscoverySetupStore implements DiscoverySetupStore {
  private readonly idFactory: () => string;
  private readonly retentionDays: number;
  private readonly maxRows: number;
  constructor(private readonly db: DiscoverySetupDb, options: DiscoverySetupStoreOptions = {}) {
    this.idFactory = options.idFactory ?? (() => crypto.randomUUID());
    this.retentionDays = options.retentionDays ?? DISCOVERY_SETUP_RUN_RETENTION_DAYS;
    this.maxRows = options.maxRows ?? DISCOVERY_SETUP_RUN_MAX_ROWS;
  }

  async save(input: DiscoverySetupRunInput): Promise<StoredDiscoverySetupRun> {
    const countError = validateDiscoveryRunCounts(input.counts, input.items);
    if (countError) throw new Error(countError);
    const run: StoredDiscoverySetupRun = { ...input, id: this.idFactory(), modelVersion: DISCOVERY_MODEL_VERSION };
    await this.db.insert(masDiscoverySetupRuns).values({
      id: run.id,
      createdAt: run.createdAt,
      scopeKey: run.scopeKey,
      userLogin: run.userLogin ?? null,
      runJson: JSON.stringify(run),
    });
    await this.prune(new Date(run.createdAt));
    return run;
  }

  async list(options: { limit?: number; offset?: number; scopeKey?: string; userLogin?: string } = {}): Promise<StoredDiscoverySetupRun[]> {
    const limit = options.limit ?? 25;
    const offset = options.offset ?? 0;
    const visibility = options.userLogin === undefined
      ? undefined
      : or(eq(masDiscoverySetupRuns.userLogin, options.userLogin), isNull(masDiscoverySetupRuns.userLogin));
    let query = this.db.select().from(masDiscoverySetupRuns);
    if (options.scopeKey) query = query.where(and(eq(masDiscoverySetupRuns.scopeKey, options.scopeKey), visibility)) as typeof query;
    else if (visibility) query = query.where(visibility) as typeof query;
    const rows = await query.orderBy(desc(masDiscoverySetupRuns.createdAt), desc(masDiscoverySetupRuns.id)).limit(limit).offset(offset);
    return rows.map((row) => JSON.parse(row.runJson) as StoredDiscoverySetupRun);
  }

  async get(id: string, options: { userLogin?: string } = {}): Promise<StoredDiscoverySetupRun | null> {
    const rows = await this.db.select().from(masDiscoverySetupRuns).where(eq(masDiscoverySetupRuns.id, id)).limit(1);
    if (!rows[0]) return null;
    const run = JSON.parse(rows[0].runJson) as StoredDiscoverySetupRun;
    return discoverySetupRunVisibleToCaller(run, options.userLogin) ? run : null;
  }

  async latestForScope(scopeKey: string, options: { userLogin?: string } = {}): Promise<StoredDiscoverySetupRun | null> {
    const rows = await this.list({ limit: 1, scopeKey, userLogin: options.userLogin });
    return rows[0] ?? null;
  }

  async prune(now: Date): Promise<number> {
    const cutoff = new Date(now);
    cutoff.setUTCDate(cutoff.getUTCDate() - this.retentionDays);
    await this.db.delete(masDiscoverySetupRuns).where(lt(masDiscoverySetupRuns.createdAt, cutoff.toISOString()));
    const [row] = await this.db.select({ value: count() }).from(masDiscoverySetupRuns);
    const excess = Math.max(0, Number(row?.value ?? 0) - this.maxRows);
    if (excess) {
      const old = await this.db.select({ id: masDiscoverySetupRuns.id }).from(masDiscoverySetupRuns)
        .orderBy(masDiscoverySetupRuns.createdAt, masDiscoverySetupRuns.id).limit(excess);
      for (const item of old) await this.db.delete(masDiscoverySetupRuns).where(eq(masDiscoverySetupRuns.id, item.id));
    }
    return excess;
  }
}
