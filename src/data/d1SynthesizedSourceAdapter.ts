/**
 * Issue #7167 (#6935 S6 pre-work, D7 source home) — Drizzle D1
 * adapter for the synthesized-records source home. This module is
 * the ONLY place source-home code touches a store client: all
 * query-builder code lives here, behind the port interfaces.
 *
 * Transactions: a sync is one D1 batch (upserts + the
 * delete-missing), which the D1 batch executes atomically. A
 * failed sync throws to the composition-root helper, which logs it
 * and never fails the DO save — the next save re-syncs the full
 * array, so a partial sync self-heals.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { and, asc, eq } from "drizzle-orm";
import { agentSynthesizedSource } from "./drizzleSchema";
import type {
  SynthesizedSourceRow,
  SynthesizedSourceStore,
} from "./synthesizedSourcePorts";

/** Drizzle D1 database object carrying the source-home schema. */
export type SynthesizedSourceDb = DrizzleD1Database<{
  agentSynthesizedSource: typeof agentSynthesizedSource;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1SynthesizedSourceDb(
  d1: D1Database,
): SynthesizedSourceDb {
  return createDrizzleD1Db(d1, {
    schema: { agentSynthesizedSource },
  });
}

/** Idempotent schema-ensure: applies pending migrations, if any.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureSynthesizedSourceSchema(
  db: SynthesizedSourceDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

function toSourceRow(
  raw: typeof agentSynthesizedSource.$inferSelect,
): SynthesizedSourceRow {
  return {
    tenantId: raw.tenantId,
    workspaceId: raw.workspaceId,
    id: raw.id,
    status: raw.status as SynthesizedSourceRow["status"],
    kind: raw.kind as SynthesizedSourceRow["kind"],
    cron: raw.cron,
    createdAtMs: raw.createdAtMs,
    updatedAtMs: raw.updatedAtMs,
    provenanceWriter: raw.provenanceWriter,
    provenanceSourceDo: raw.provenanceSourceDo,
    provenanceSourceVersion: raw.provenanceSourceVersion,
    recordJson: raw.recordJson,
  };
}

/**
 * Synthesized-records source home over D1 via Drizzle. Tenancy is
 * enforced here, not by callers: every query predicates on
 * tenant_id, and no unscoped read method exists on this class.
 */
export class D1SynthesizedSourceAdapter implements SynthesizedSourceStore {
  constructor(readonly db: SynthesizedSourceDb) {}

  async listSource(tenantId: string): Promise<SynthesizedSourceRow[]> {
    const rows = await this.db
      .select()
      .from(agentSynthesizedSource)
      .where(eq(agentSynthesizedSource.tenantId, tenantId))
      .orderBy(
        asc(agentSynthesizedSource.createdAtMs),
        asc(agentSynthesizedSource.id),
      );
    return rows.map(toSourceRow);
  }

  async syncRecords(
    tenantId: string,
    rows: SynthesizedSourceRow[],
  ): Promise<void> {
    const upserts = rows.map((row) =>
      this.db
        .insert(agentSynthesizedSource)
        .values({
          id: row.id,
          tenantId: row.tenantId,
          workspaceId: row.workspaceId,
          status: row.status,
          kind: row.kind,
          cron: row.cron,
          createdAtMs: row.createdAtMs,
          updatedAtMs: row.updatedAtMs,
          provenanceWriter: row.provenanceWriter,
          provenanceSourceDo: row.provenanceSourceDo,
          provenanceSourceVersion: row.provenanceSourceVersion,
          recordJson: row.recordJson,
        })
        .onConflictDoUpdate({
          target: agentSynthesizedSource.id,
          set: {
            tenantId: row.tenantId,
            workspaceId: row.workspaceId,
            status: row.status,
            kind: row.kind,
            cron: row.cron,
            createdAtMs: row.createdAtMs,
            updatedAtMs: row.updatedAtMs,
            provenanceWriter: row.provenanceWriter,
            provenanceSourceDo: row.provenanceSourceDo,
            provenanceSourceVersion: row.provenanceSourceVersion,
            recordJson: row.recordJson,
          },
        }),
    );
    // Delete rows this tenant no longer holds. #7523 — one
    // delete statement per stale row, never a bound NOT IN id
    // list (D1 binds at most 100 parameters per statement, and
    // a tenant's source count has no ceiling). Existing ids are
    // read first; the deletes ride the same atomic batch as the
    // upserts, so the sync still lands whole or not at all.
    const held = new Set(rows.map((row) => row.id));
    const existing = await this.db
      .select({ id: agentSynthesizedSource.id })
      .from(agentSynthesizedSource)
      .where(eq(agentSynthesizedSource.tenantId, tenantId));
    const prunes = existing
      .filter((row) => !held.has(row.id))
      .map((row) =>
        this.db
          .delete(agentSynthesizedSource)
          .where(
            and(
              eq(agentSynthesizedSource.tenantId, tenantId),
              eq(agentSynthesizedSource.id, row.id),
            ),
          ),
      );
    // The batch is built dynamically (one upsert per row), so the
    // tuple type cannot be inferred — same cast as d1ProfileAdapter.
    const statements = [...upserts, ...prunes];
    if (statements.length === 0) return;
    await this.db.batch(
      statements as unknown as Parameters<SynthesizedSourceDb["batch"]>[0],
    );
  }
}
