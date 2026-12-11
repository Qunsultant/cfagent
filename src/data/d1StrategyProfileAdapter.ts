import { and, asc, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { masStrategyProfiles } from "./drizzleSchema";
import type { StrategyProfile, StrategyProfileSpec } from "../trading";
import type {
  StrategyProfileStore,
  StrategyProfileStoreOptions,
} from "./strategyProfilePorts";

export type StrategyProfileDb = DrizzleD1Database<{ masStrategyProfiles: typeof masStrategyProfiles }>;

export function createD1StrategyProfileDb(d1: D1Database): StrategyProfileDb {
  return createDrizzleD1Db(d1, { schema: { masStrategyProfiles } });
}

function rowToProfile(row: typeof masStrategyProfiles.$inferSelect): StrategyProfile {
  const spec = JSON.parse(row.specJson) as StrategyProfileSpec;
  return {
    ...spec,
    id: row.id,
    userLogin: row.userLogin,
    name: row.name,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class D1StrategyProfileStore implements StrategyProfileStore {
  private readonly idFactory: () => string;
  private readonly now: () => Date;

  constructor(private readonly db: StrategyProfileDb, options: StrategyProfileStoreOptions = {}) {
    this.idFactory = options.idFactory ?? (() => `profile_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`);
    this.now = options.now ?? (() => new Date());
  }

  private normalized(name: string): string {
    return name.trim().toLowerCase();
  }

  async create(userLogin: string, name: string, spec: StrategyProfileSpec): Promise<StrategyProfile> {
    const trimmed = name.trim();
    const rows = await this.db.select().from(masStrategyProfiles).where(eq(masStrategyProfiles.userLogin, userLogin));
    if (rows.some((row) => this.normalized(row.name) === this.normalized(trimmed))) {
      throw new Error(`A profile named "${trimmed}" already exists`);
    }
    const stamp = this.now().toISOString();
    const profile: StrategyProfile = {
      ...spec,
      id: this.idFactory(),
      userLogin,
      name: trimmed,
      version: 1,
      createdAt: stamp,
      updatedAt: stamp,
    };
    await this.db.insert(masStrategyProfiles).values({
      id: profile.id,
      userLogin,
      name: trimmed,
      version: 1,
      specJson: JSON.stringify(spec),
      createdAt: stamp,
      updatedAt: stamp,
    });
    return profile;
  }

  async list(userLogin: string): Promise<StrategyProfile[]> {
    const rows = await this.db
      .select()
      .from(masStrategyProfiles)
      .where(eq(masStrategyProfiles.userLogin, userLogin))
      .orderBy(asc(masStrategyProfiles.name));
    return rows.map(rowToProfile);
  }

  async get(userLogin: string, id: string): Promise<StrategyProfile | null> {
    const rows = await this.db
      .select()
      .from(masStrategyProfiles)
      .where(and(eq(masStrategyProfiles.userLogin, userLogin), eq(masStrategyProfiles.id, id)))
      .limit(1);
    return rows[0] ? rowToProfile(rows[0]) : null;
  }

  async getByName(userLogin: string, name: string): Promise<StrategyProfile | null> {
    const rows = await this.db.select().from(masStrategyProfiles).where(eq(masStrategyProfiles.userLogin, userLogin));
    const found = rows.find((row) => this.normalized(row.name) === this.normalized(name));
    return found ? rowToProfile(found) : null;
  }

  async update(userLogin: string, id: string, spec: StrategyProfileSpec, name?: string): Promise<StrategyProfile | null> {
    const existing = await this.get(userLogin, id);
    if (!existing) return null;
    const nextName = name === undefined ? existing.name : name.trim();
    const rows = await this.db.select().from(masStrategyProfiles).where(eq(masStrategyProfiles.userLogin, userLogin));
    if (rows.some((row) => row.id !== id && this.normalized(row.name) === this.normalized(nextName))) {
      throw new Error(`A profile named "${nextName}" already exists`);
    }
    const stamp = this.now().toISOString();
    const version = existing.version + 1;
    await this.db
      .update(masStrategyProfiles)
      .set({ name: nextName, version, specJson: JSON.stringify(spec), updatedAt: stamp })
      .where(and(eq(masStrategyProfiles.userLogin, userLogin), eq(masStrategyProfiles.id, id)));
    return { ...spec, id, userLogin, name: nextName, version, createdAt: existing.createdAt, updatedAt: stamp };
  }

  async delete(userLogin: string, id: string): Promise<boolean> {
    const existing = await this.get(userLogin, id);
    if (!existing) return false;
    await this.db
      .delete(masStrategyProfiles)
      .where(and(eq(masStrategyProfiles.userLogin, userLogin), eq(masStrategyProfiles.id, id)));
    return true;
  }
}
