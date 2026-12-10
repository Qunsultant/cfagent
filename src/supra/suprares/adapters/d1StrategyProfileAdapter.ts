/**
 * Issue #7402 (S3) — the D1 home for saved strategy profiles.
 *
 * SupraRes home (InvHub; #7402 S3, capability-folder ruling
 * 2026-12-10): the D1 adapter for the strategy-profile capability
 * lives in src/supra/suprares/adapters/; the one barrel
 * (src/supra/suprares/index.ts) is the only importable entry.
 *
 * Profiles lived only in DO SQLite (`SqlStrategyProfileStore`); the
 * Worker router has no DO sql handle, so the neutral profiles route
 * (`GET /api/broker/options/profiles[/:id]`, served by
 * `handleBrokerOptionsStoredReads`) reads from this adapter instead.
 * The D1 table `mas_strategy_profiles` has existed since the initial
 * schema; migration 0005 adds the `broker` provenance column (the
 * table was never written through D1 before, so the NOT NULL DEFAULT
 * is safe) and the `mas_strategy_profile_cutover` marker table.
 *
 * The adapter follows the discovery/scan D1 adapters
 * (`d1DiscoveryRunAdapter.ts`, `d1ScanRunAdapter.ts`): Drizzle over
 * the table, schema ensured by the predeploy migrator (no DDL here),
 * sequential check-then-write (D1 has no DO transaction runner —
 * bare-sql-handle legacy behaviour), ADR D-E.2 read-back verification
 * on writes.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { BrokerId } from "../../../trading/brokerCatalog";
import type { StrategyProfile, StrategyProfileSpec } from "../../../trading";
import {
  createDrizzleD1Db,
} from "../../../data/d1QueryLogger";
import {
  masStrategyProfileCutover,
  masStrategyProfiles,
} from "../../../data/drizzleSchema";
import type {
  StrategyProfileStore,
  StrategyProfileStoreOptions,
} from "../ports/strategyProfilePorts";
import {
  compareByName,
  duplicateNameError,
  nameKey,
  newStrategyProfileId,
  normalizeStrategyProfileBroker,
} from "../ports/strategyProfilePorts";

export type D1StrategyProfileDb = DrizzleD1Database<{
  strategyProfiles: typeof masStrategyProfiles;
  strategyProfileCutover: typeof masStrategyProfileCutover;
}>;

export function createD1StrategyProfileDb(
  d1: D1Database,
): D1StrategyProfileDb {
  return createDrizzleD1Db(d1, {
    schema: {
      strategyProfiles: masStrategyProfiles,
      strategyProfileCutover: masStrategyProfileCutover,
    },
  });
}

/** No-op — D1 schema runs through the predeploy migrator (#7279), never from a request. */
export async function ensureStrategyProfileSchema(): Promise<void> {}

interface D1ProfileRow {
  id: string;
  userLogin: string;
  name: string;
  version: number;
  specJson: string;
  broker: string | null;
  createdAt: string;
  updatedAt: string;
}

function rowToProfile(row: D1ProfileRow): StrategyProfile {
  const spec = JSON.parse(row.specJson) as StrategyProfileSpec;
  return {
    ...spec,
    id: row.id,
    userLogin: row.userLogin,
    name: row.name,
    version: row.version,
    broker: normalizeStrategyProfileBroker(row.broker),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class D1StrategyProfileStore implements StrategyProfileStore {
  private readonly db: D1StrategyProfileDb;
  private readonly idFactory: () => string;
  private readonly now: () => Date;

  constructor(db: D1StrategyProfileDb, options: StrategyProfileStoreOptions = {}) {
    this.db = db;
    this.idFactory = options.idFactory ?? newStrategyProfileId;
    this.now = options.now ?? (() => new Date());
  }

  async create(
    userLogin: string,
    name: string,
    spec: StrategyProfileSpec,
    options?: { broker?: BrokerId },
  ): Promise<StrategyProfile> {
    const trimmed = name.trim();
    const key = nameKey(trimmed);
    const existing = await this.db
      .select()
      .from(masStrategyProfiles)
      .where(eq(masStrategyProfiles.userLogin, userLogin));
    if (existing.some((row) => nameKey(row.name) === key)) {
      throw duplicateNameError(trimmed);
    }
    const id = this.idFactory();
    const stamp = this.now().toISOString();
    const broker = options?.broker ?? "etrade";
    await this.db.insert(masStrategyProfiles).values({
      id,
      userLogin,
      name: trimmed,
      version: 1,
      specJson: JSON.stringify(spec),
      broker,
      createdAt: stamp,
      updatedAt: stamp,
    });
    // ADR D-E.2: read back the row we just wrote.
    const written = await this.db
      .select()
      .from(masStrategyProfiles)
      .where(eq(masStrategyProfiles.id, id))
      .limit(1);
    if (written.length === 0) {
      throw new Error(`D1 strategy profile ${id} was not persisted`);
    }
    return rowToProfile(written[0]);
  }

  async list(
    userLogin: string,
    options?: { broker?: BrokerId },
  ): Promise<StrategyProfile[]> {
    const rows = await this.db
      .select()
      .from(masStrategyProfiles)
      .where(eq(masStrategyProfiles.userLogin, userLogin));
    const profiles = rows.map(rowToProfile);
    if (options?.broker === undefined) return profiles.sort(compareByName);
    return profiles.filter((p) => p.broker === options.broker).sort(compareByName);
  }

  async get(
    userLogin: string,
    id: string,
    options?: { broker?: BrokerId },
  ): Promise<StrategyProfile | null> {
    const rows = await this.db
      .select()
      .from(masStrategyProfiles)
      .where(
        and(
          eq(masStrategyProfiles.id, id),
          eq(masStrategyProfiles.userLogin, userLogin),
        ),
      )
      .limit(1);
    if (rows.length === 0) return null;
    const profile = rowToProfile(rows[0]);
    if (options?.broker !== undefined && profile.broker !== options.broker) return null;
    return profile;
  }

  async getByName(userLogin: string, name: string): Promise<StrategyProfile | null> {
    const key = nameKey(name);
    const profiles = await this.list(userLogin);
    return profiles.find((profile) => nameKey(profile.name) === key) ?? null;
  }

  async update(
    userLogin: string,
    id: string,
    spec: StrategyProfileSpec,
    name?: string,
  ): Promise<StrategyProfile | null> {
    const rows = await this.db
      .select()
      .from(masStrategyProfiles)
      .where(
        and(
          eq(masStrategyProfiles.id, id),
          eq(masStrategyProfiles.userLogin, userLogin),
        ),
      )
      .limit(1);
    if (rows.length === 0) return null;
    const row = rows[0];
    const nextName = name !== undefined ? name.trim() : row.name;
    const key = nameKey(nextName);
    const siblings = await this.db
      .select()
      .from(masStrategyProfiles)
      .where(eq(masStrategyProfiles.userLogin, userLogin));
    if (siblings.some((other) => other.id !== id && nameKey(other.name) === key)) {
      throw duplicateNameError(nextName);
    }
    const stamp = this.now().toISOString();
    await this.db
      .update(masStrategyProfiles)
      .set({ name: nextName, version: row.version + 1, specJson: JSON.stringify(spec), updatedAt: stamp })
      .where(eq(masStrategyProfiles.id, id));
    // ADR D-E.2: read back the row we just wrote.
    const written = await this.db
      .select()
      .from(masStrategyProfiles)
      .where(eq(masStrategyProfiles.id, id))
      .limit(1);
    if (written.length === 0) {
      throw new Error(`D1 strategy profile ${id} was not persisted after update`);
    }
    return rowToProfile(written[0]);
  }

  async delete(userLogin: string, id: string): Promise<boolean> {
    const rows = await this.db
      .select()
      .from(masStrategyProfiles)
      .where(
        and(
          eq(masStrategyProfiles.id, id),
          eq(masStrategyProfiles.userLogin, userLogin),
        ),
      )
      .limit(1);
    if (rows.length === 0) return false;
    await this.db
      .delete(masStrategyProfiles)
      .where(eq(masStrategyProfiles.id, id));
    // ADR D-E.2: verify the row is gone.
    const gone = await this.db
      .select()
      .from(masStrategyProfiles)
      .where(eq(masStrategyProfiles.id, id))
      .limit(1);
    if (gone.length > 0) {
      throw new Error(`D1 strategy profile ${id} was not deleted`);
    }
    return true;
  }

  /**
   * Issue #7402 (S3) — the cutover seam: copy one live DO profile into
   * D1 with its original id/version/stamps, stamped with the owner's
   * current selected broker. INSERT OR IGNORE by id: an already-copied
   * row (or a concurrent copy) is a no-op. Returns true when a row was
   * inserted.
   */
  async insertCopy(profile: StrategyProfile, broker: BrokerId): Promise<boolean> {
    const result = await this.db
      .insert(masStrategyProfiles)
      .values({
        id: profile.id,
        userLogin: profile.userLogin,
        name: profile.name,
        version: profile.version,
        specJson: JSON.stringify(profileSpecOf(profile)),
        broker,
        createdAt: profile.createdAt,
        updatedAt: profile.updatedAt,
      })
      .onConflictDoNothing()
      .returning({ id: masStrategyProfiles.id });
    return result.length > 0;
  }
}

function profileSpecOf(profile: StrategyProfile): StrategyProfileSpec {
  const { id: _id, userLogin: _userLogin, name: _name, version: _version, broker: _broker, createdAt: _createdAt, updatedAt: _updatedAt, ...spec } =
    profile;
  return spec;
}
