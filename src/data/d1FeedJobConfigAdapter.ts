/**
 * Issue #6799 — Drizzle D1 adapter for the feed-job config port. This module
 * is the ONLY place feed-job config code touches a store client: all
 * SQL-adjacent code (the Drizzle query builder) lives here, behind the port
 * interface. Every operation is a single statement, which is atomic on any
 * store (same rule as the other D1 adapters; see migrationRunner.ts).
 *
 * Ensure discipline: `ensureFeedJobConfigSchema` creates ONLY the table
 * (idempotent CREATE from the catalogue). It deliberately does NOT apply
 * migration 0099: the migration's two tombstone UPDATEs must run in version
 * order with the full migration run (after 0092 plants the goal rows) — a
 * targeted ensure could mark 0099 applied before 0092 runs on a fresh DB
 * and the goals would stay live. The tombstones ride the standard
 * deploy-time migration application, like every other migration.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { sql } from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { eq } from "drizzle-orm";
import { agentFeedJobConfig } from "./drizzleSchema";
import { d1TableSql } from "./schemaComponent/d1Catalogue";
import type {
  FeedJobConfigRow,
  FeedJobConfigStore,
} from "./feedJobConfigPorts";

/** Drizzle D1 database object carrying the feed-job config schema. */
export type FeedJobConfigDb = DrizzleD1Database<{
  agentFeedJobConfig: typeof agentFeedJobConfig;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1FeedJobConfigDb(d1: D1Database): FeedJobConfigDb {
  return createDrizzleD1Db(d1, {
    schema: {
      agentFeedJobConfig,
    },
  });
}

/**
 * Idempotent schema-ensure: creates the table when missing. Seeds NOTHING —
 * a missing row reads as its file default (the otel-overrides precedent).
 */
export async function ensureFeedJobConfigSchema(
  db: FeedJobConfigDb,
): Promise<void> {
  await db.run(sql.raw(d1TableSql("agent_feed_job_config")));
}

/** Feed-job config over D1 via Drizzle. */
export class D1FeedJobConfigAdapter implements FeedJobConfigStore {
  constructor(readonly db: FeedJobConfigDb) {}

  async getAll(): Promise<FeedJobConfigRow[]> {
    const rows = await this.db.select().from(agentFeedJobConfig);
    return rows
      .map((row) => ({
        key: row.key,
        valueJson: row.valueJson,
        updatedAtMs: row.updatedAtMs,
      }))
      .sort((a, b) => (a.key < b.key ? -1 : 1));
  }

  async get(key: string): Promise<FeedJobConfigRow | null> {
    const rows = await this.db
      .select()
      .from(agentFeedJobConfig)
      .where(eq(agentFeedJobConfig.key, key));
    const row = rows[0];
    if (!row) return null;
    return { key: row.key, valueJson: row.valueJson, updatedAtMs: row.updatedAtMs };
  }

  async set(key: string, valueJson: string): Promise<FeedJobConfigRow> {
    const now = Date.now();
    try {
      await this.db
        .insert(agentFeedJobConfig)
        .values({ key, valueJson, updatedAtMs: now });
    } catch {
      await this.db
        .update(agentFeedJobConfig)
        .set({ valueJson, updatedAtMs: now })
        .where(eq(agentFeedJobConfig.key, key));
    }
    return { key, valueJson, updatedAtMs: now };
  }

  async delete(key: string): Promise<void> {
    await this.db
      .delete(agentFeedJobConfig)
      .where(eq(agentFeedJobConfig.key, key));
  }
}
