/**
 * Issue #6604 (P0, #6593) — the D1 implementation of the catalog
 * port: Drizzle over `strategies` / `strategy_versions` /
 * `strategy_usage` (migration 0094).
 *
 * Pattern: `d1IvHistoryAdapter.ts` — Drizzle over `env.AGENT_DB`
 * via `createD1CatalogDb` + `createDrizzleD1Db`, schema-ensure =
 * `applyMigrations(db)`, called lazily and
 * memoized per adapter instance by the factory
 * (createCatalogPorts.ts). The catalog is D1-only: there is no DO
 * adapter and no code-definition fallback.
 *
 * Semantics (the port's contract):
 *  - create() writes the strategies row + the version-1 row in
 *    one D1 batch (atomic per batch) — a duplicate id is rejected
 *    with a named error, never a duplicated row or version. A
 *    pre-check read makes the outcome reportable; the strategies
 *    primary key keeps the guarantee even if a writer races the
 *    check (the batch is atomic, so a failed batch leaves
 *    nothing).
 *  - updateDefinition() writes version N+1 and updates the entry
 *    to it in one batch. The version row's primary key is the race
 *    arbiter: a concurrent writer loses with a named
 *    version-conflict error, never a silent overwrite.
 *  - recordUsage() is first-write-wins per (strategy_id,
 *    strategy_version, run_ref) and REPORTS the outcome: true when
 *    the row was written, false when the run already recorded this
 *    id + version. The primary key + ON CONFLICT DO NOTHING keeps
 *    the guarantee even if a writer races the check.
 *  - Rows whose definition_json/gates_json do not parse fail
 *    closed with a named corrupt-row error, never a partial entry.
 */
import { and, asc, desc, eq } from "drizzle-orm";
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "../../../data/d1QueryLogger";

import { strategies, strategyUsage, strategyVersions } from "../../../data/drizzleSchema";
import {
  CATALOG_CORRUPT_ROW,
  CATALOG_VERSION_CONFLICT,
  CatalogDuplicateIdError,
  CatalogError,
  CatalogUnknownIdError,
  type CatalogDefinition,
  type CatalogEntry,
  type CatalogEntryInput,
  type CatalogEntryKind,
  type CatalogEntryStatus,
  type CatalogGates,
  type CatalogStore,
  type CatalogUsageRecord,
  type CatalogVersion,
} from "../core/catalogPorts";

/** Drizzle D1 database object carrying the catalog schema. */
export type CatalogDb = DrizzleD1Database<{
  strategies: typeof strategies;
  strategyVersions: typeof strategyVersions;
  strategyUsage: typeof strategyUsage;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1CatalogDb(d1: D1Database): CatalogDb {
  return createDrizzleD1Db(d1, {
    schema: { strategies, strategyVersions, strategyUsage },
  });
}

/** Idempotent schema-ensure: applies pending migrations, if any.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureCatalogSchema(db: CatalogDb): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

type StrategyRow = typeof strategies.$inferSelect;
type VersionRow = typeof strategyVersions.$inferSelect;
type UsageRow = typeof strategyUsage.$inferSelect;

function parseJson<T>(text: string, id: string, field: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new CatalogError(
      CATALOG_CORRUPT_ROW,
      `catalog row "${id}" has unparseable ${field} — failing closed, never a partial entry`,
    );
  }
}

function rowToEntry(row: StrategyRow, version: number): CatalogEntry {
  return {
    id: row.id,
    kind: row.kind as CatalogEntryKind,
    name: row.name,
    status: row.status as CatalogEntry["status"],
    version,
    definition: parseJson<CatalogDefinition>(row.definitionJson, row.id, "definition_json"),
    gates: parseJson<CatalogGates>(row.gatesJson, row.id, "gates_json"),
    owner: row.owner,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function rowToVersion(row: VersionRow): CatalogVersion {
  return {
    strategyId: row.strategyId,
    version: row.version,
    definition: parseJson<CatalogDefinition>(row.definitionJson, row.strategyId, "definition_json"),
    gates: parseJson<CatalogGates>(row.gatesJson, row.strategyId, "gates_json"),
    status: row.status as CatalogVersion["status"],
    changeReason: row.changeReason,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

function rowToUsage(row: UsageRow): CatalogUsageRecord {
  return {
    strategyId: row.strategyId,
    strategyVersion: row.strategyVersion,
    runRef: row.runRef,
    tenantId: row.tenantId,
    usedAt: row.usedAt,
  };
}

/** The D1 implementation of the catalog port. */
export class D1CatalogStore implements CatalogStore {
  constructor(readonly db: CatalogDb) {}

  async create(input: CatalogEntryInput): Promise<CatalogEntry> {
    if (await this.get(input.id)) {
      throw new CatalogDuplicateIdError(input.id);
    }
    const definitionJson = JSON.stringify(input.definition);
    const gatesJson = JSON.stringify(input.gates);
    try {
      await this.db.batch([
        this.db.insert(strategies).values({
          id: input.id,
          kind: input.kind,
          name: input.name,
          status: input.status,
          definitionJson,
          gatesJson,
          owner: input.owner,
          createdAt: input.createdAt,
          updatedAt: input.updatedAt,
        }),
        this.db.insert(strategyVersions).values({
          strategyId: input.id,
          version: 1,
          definitionJson,
          gatesJson,
          status: input.status,
          changeReason: input.changeReason ?? "initial version",
          createdBy: input.createdBy ?? null,
          createdAt: input.createdAt,
        }),
      ]);
    } catch (err) {
      // A racing writer's batch fails atomically (nothing lands);
      // the duplicate is named, never a raw constraint error.
      if (err instanceof Error && /UNIQUE|constraint/i.test(err.message)) {
        throw new CatalogDuplicateIdError(input.id);
      }
      throw err;
    }
    const created = await this.get(input.id);
    if (!created) {
      throw new CatalogError(
        CATALOG_CORRUPT_ROW,
        `catalog entry "${input.id}" was not readable after create`,
      );
    }
    return created;
  }

  async get(id: string): Promise<CatalogEntry | null> {
    const rows = await this.db
      .select()
      .from(strategies)
      .where(eq(strategies.id, id))
      .limit(1);
    if (rows.length === 0) return null;
    const versions = await this.db
      .select({ version: strategyVersions.version })
      .from(strategyVersions)
      .where(eq(strategyVersions.strategyId, id))
      .orderBy(desc(strategyVersions.version))
      .limit(1);
    return rowToEntry(rows[0], versions[0]?.version ?? 1);
  }

  async list(kind?: CatalogEntryKind): Promise<CatalogEntry[]> {
    const rows = await (kind
      ? this.db.select().from(strategies).where(eq(strategies.kind, kind))
      : this.db.select().from(strategies)
    ).orderBy(asc(strategies.id));
    const entries: CatalogEntry[] = [];
    for (const row of rows) {
      const versions = await this.db
        .select({ version: strategyVersions.version })
        .from(strategyVersions)
        .where(eq(strategyVersions.strategyId, row.id))
        .orderBy(desc(strategyVersions.version))
        .limit(1);
      entries.push(rowToEntry(row, versions[0]?.version ?? 1));
    }
    return entries;
  }

  async listVersions(strategyId: string): Promise<CatalogVersion[]> {
    const rows = await this.db
      .select()
      .from(strategyVersions)
      .where(eq(strategyVersions.strategyId, strategyId))
      .orderBy(asc(strategyVersions.version));
    return rows.map(rowToVersion);
  }

  async getVersion(
    strategyId: string,
    version: number,
  ): Promise<CatalogVersion | null> {
    const rows = await this.db
      .select()
      .from(strategyVersions)
      .where(
        and(
          eq(strategyVersions.strategyId, strategyId),
          eq(strategyVersions.version, version),
        ),
      )
      .limit(1);
    return rows.length ? rowToVersion(rows[0]) : null;
  }

  async updateDefinition(
    id: string,
    definition: CatalogDefinition,
    gates: CatalogGates,
    opts: {
      changeReason?: string;
      createdBy?: string;
      updatedAt: string;
      status?: CatalogEntryStatus;
    },
  ): Promise<CatalogEntry> {
    const current = await this.get(id);
    if (!current) throw new CatalogUnknownIdError(id);
    const nextVersion = current.version + 1;
    if (await this.getVersion(id, nextVersion)) {
      throw new CatalogError(
        CATALOG_VERSION_CONFLICT,
        `catalog entry "${id}" already has version ${nextVersion} — a concurrent writer won; retry the change`,
      );
    }
    const definitionJson = JSON.stringify(definition);
    const gatesJson = JSON.stringify(gates);
    try {
      await this.db.batch([
        this.db.insert(strategyVersions).values({
          strategyId: id,
          version: nextVersion,
          definitionJson,
          gatesJson,
          status: opts.status ?? current.status,
          changeReason: opts.changeReason ?? null,
          createdBy: opts.createdBy ?? null,
          createdAt: opts.updatedAt,
        }),
        this.db
          .update(strategies)
          .set({
            definitionJson,
            gatesJson,
            status: opts.status ?? current.status,
            updatedAt: opts.updatedAt,
          })
          .where(eq(strategies.id, id)),
      ]);
    } catch (err) {
      if (err instanceof Error && /UNIQUE|constraint/i.test(err.message)) {
        throw new CatalogError(
          CATALOG_VERSION_CONFLICT,
          `catalog entry "${id}" version ${nextVersion} was written by a concurrent writer — retry the change`,
        );
      }
      throw err;
    }
    const updated = await this.get(id);
    if (!updated) {
      throw new CatalogError(
        CATALOG_CORRUPT_ROW,
        `catalog entry "${id}" was not readable after update`,
      );
    }
    return updated;
  }

  async setStatus(
    id: string,
    status: CatalogEntry["status"],
    updatedAt: string,
  ): Promise<CatalogEntry> {
    const current = await this.get(id);
    if (!current) throw new CatalogUnknownIdError(id);
    await this.db.batch([
      this.db
        .update(strategies)
        .set({ status, updatedAt })
        .where(eq(strategies.id, id)),
      this.db
        .update(strategyVersions)
        .set({ status })
        .where(
          and(
            eq(strategyVersions.strategyId, id),
            eq(strategyVersions.version, current.version),
          ),
        ),
    ]);
    const updated = await this.get(id);
    if (!updated) {
      throw new CatalogError(
        CATALOG_CORRUPT_ROW,
        `catalog entry "${id}" was not readable after status change`,
      );
    }
    return updated;
  }

  async recordUsage(
    usage: Omit<CatalogUsageRecord, "usedAt"> & { usedAt?: string },
  ): Promise<boolean> {
    const usedAt = usage.usedAt ?? new Date().toISOString();
    if (
      await this.db
        .select()
        .from(strategyUsage)
        .where(
          and(
            eq(strategyUsage.strategyId, usage.strategyId),
            eq(strategyUsage.strategyVersion, usage.strategyVersion),
            eq(strategyUsage.runRef, usage.runRef),
          ),
        )
        .limit(1)
        .then((rows) => rows.length > 0)
    ) {
      return false;
    }
    await this.db
      .insert(strategyUsage)
      .values({
        strategyId: usage.strategyId,
        strategyVersion: usage.strategyVersion,
        runRef: usage.runRef,
        tenantId: usage.tenantId,
        usedAt,
      })
      .onConflictDoNothing();
    return true;
  }

  async listUsage(strategyId: string): Promise<CatalogUsageRecord[]> {
    const rows = await this.db
      .select()
      .from(strategyUsage)
      .where(eq(strategyUsage.strategyId, strategyId))
      .orderBy(desc(strategyUsage.usedAt));
    return rows.map(rowToUsage);
  }
}
