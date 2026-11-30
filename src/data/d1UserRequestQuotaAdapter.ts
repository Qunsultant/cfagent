/**
 * Issue #6699 — the user-request-quota ledger on D1 (migration
 * 0097): the async port every residency charges through, so the
 * #2842 one pool (screen + goalScreen share one per-user pool)
 * holds across the DO and workflow residencies. Statements
 * mirror the DO adapter's (same tables, same idempotency PK);
 * the charge is a single conditional INSERT … SELECT so the
 * window limit holds under concurrency without a DO thread.
 * Per the no-copy rule (#6609 estate), DO counters are not
 * migrated: windows restart from the D1 ledger at cutover.
 */
import { and, desc, eq, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import {
  applyMigrations,
  MIGRATION_0097_WORKFLOW_CLAIMS_AND_QUOTA,
  type MigrationDb,
} from "./migrationRunner";
import { userRequestQuotaCharges, userRequestQuotaOverrides } from "./drizzleSchema";
import type {
  UserRequestQuotaAsyncPort,
  UserRequestQuotaChargeInput,
  UserRequestQuotaOverride,
  UserRequestQuotaOverrideInput,
  UserRequestQuotaProbe,
  UserRequestQuotaProbeInput,
} from "./userRequestQuotaPorts";

export type UserRequestQuotaDb = DrizzleD1Database<{
  userRequestQuotaCharges: typeof userRequestQuotaCharges;
  userRequestQuotaOverrides: typeof userRequestQuotaOverrides;
}>;

export function createD1UserRequestQuotaDb(d1: D1Database): UserRequestQuotaDb {
  return createDrizzleD1Db(d1, {
    schema: { userRequestQuotaCharges, userRequestQuotaOverrides },
  });
}

export async function ensureUserRequestQuotaSchema(db: UserRequestQuotaDb): Promise<void> {
  await applyMigrations(db as unknown as MigrationDb, [
    MIGRATION_0097_WORKFLOW_CLAIMS_AND_QUOTA,
  ]);
}

function toOverride(row: typeof userRequestQuotaOverrides.$inferSelect): UserRequestQuotaOverride {
  return {
    id: row.id,
    tenantId: row.tenantId,
    userLogin: row.userLogin,
    windowKind: row.windowKind as UserRequestQuotaOverride["windowKind"],
    windowKey: row.windowKey,
    extraRuns: row.extraRuns,
    grantedBy: row.grantedBy,
    reason: row.reason,
    createdMs: row.createdMs,
    expiresMs: row.expiresMs ?? null,
  };
}

export class D1UserRequestQuota implements UserRequestQuotaAsyncPort {
  private ensured: Promise<void> | null = null;

  constructor(private readonly db: UserRequestQuotaDb) {}

  ensureSchema(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureUserRequestQuotaSchema(this.db);
    }
    return this.ensured;
  }

  private scope(input: { tenantId: string; userLogin: string; windowKind: string; windowKey: string }) {
    return and(
      eq(userRequestQuotaCharges.tenantId, input.tenantId),
      eq(userRequestQuotaCharges.userLogin, input.userLogin),
      eq(userRequestQuotaCharges.windowKind, input.windowKind),
      eq(userRequestQuotaCharges.windowKey, input.windowKey),
    );
  }

  private async usage(input: UserRequestQuotaProbeInput): Promise<number> {
    const rows = await this.db
      .select({ n: sql<number>`COUNT(*)` })
      .from(userRequestQuotaCharges)
      .where(this.scope(input));
    return Number(rows[0]?.n ?? 0);
  }

  async probe(input: UserRequestQuotaProbeInput): Promise<UserRequestQuotaProbe> {
    await this.ensureSchema();
    const usage = await this.usage(input);
    let alreadyCounted = false;
    if (input.runId !== undefined) {
      const hit = await this.db
        .select({ runId: userRequestQuotaCharges.runId })
        .from(userRequestQuotaCharges)
        .where(and(this.scope(input), eq(userRequestQuotaCharges.runId, input.runId)))
        .limit(1);
      alreadyCounted = hit.length > 0;
    }
    const overrideRows = await this.db
      .select()
      .from(userRequestQuotaOverrides)
      .where(
        and(
          eq(userRequestQuotaOverrides.tenantId, input.tenantId),
          eq(userRequestQuotaOverrides.userLogin, input.userLogin),
          eq(userRequestQuotaOverrides.windowKind, input.windowKind),
          eq(userRequestQuotaOverrides.windowKey, input.windowKey),
        ),
      )
      .orderBy(desc(userRequestQuotaOverrides.createdMs));
    return { usage, overrides: overrideRows.map(toOverride), alreadyCounted };
  }

  async chargeWindowIfBelowLimit(
    input: UserRequestQuotaChargeInput & { limit: number },
  ): Promise<{ usage: number; charged: boolean }> {
    await this.ensureSchema();
    const result = await this.db.run(sql`
      INSERT OR IGNORE INTO user_request_quota_charges
        (tenant_id, user_login, window_kind, window_key, kind, run_id, charged_at)
      SELECT ${input.tenantId}, ${input.userLogin}, ${input.windowKind}, ${input.windowKey},
             ${input.kind}, ${input.runId}, ${input.nowMs}
      WHERE EXISTS (
              SELECT 1 FROM user_request_quota_charges
              WHERE tenant_id = ${input.tenantId} AND user_login = ${input.userLogin}
                AND window_kind = ${input.windowKind} AND window_key = ${input.windowKey}
                AND run_id = ${input.runId}
            )
         OR (SELECT COUNT(*) FROM user_request_quota_charges
             WHERE tenant_id = ${input.tenantId} AND user_login = ${input.userLogin}
               AND window_kind = ${input.windowKind} AND window_key = ${input.windowKey})
            < ${input.limit}
    `);
    const changes = Number(
      (result as { meta?: { changes?: number } })?.meta?.changes ?? 0,
    );
    if (changes > 0) return { usage: await this.usage(input), charged: true };
    // INSERT OR IGNORE landed nothing: either the window is at
    // its limit (a genuine refusal) or a concurrent duplicate
    // of this same run already counted it (idempotent success —
    // the gate's probe raced the duplicate's charge).
    const counted = await this.db
      .select({ runId: userRequestQuotaCharges.runId })
      .from(userRequestQuotaCharges)
      .where(and(this.scope(input), eq(userRequestQuotaCharges.runId, input.runId)))
      .limit(1);
    return { usage: await this.usage(input), charged: counted.length > 0 };
  }

  async grantOverride(input: UserRequestQuotaOverrideInput): Promise<UserRequestQuotaOverride> {
    await this.ensureSchema();
    const id = crypto.randomUUID();
    await this.db.insert(userRequestQuotaOverrides).values({
      id,
      tenantId: input.tenantId,
      userLogin: input.userLogin,
      windowKind: input.windowKind,
      windowKey: input.windowKey,
      extraRuns: input.extraRuns,
      grantedBy: input.grantedBy,
      reason: input.reason,
      createdMs: input.createdMs,
      expiresMs: input.expiresMs,
    });
    return { id, ...input };
  }

  async listOverrides(input: {
    tenantId: string;
    userLogin: string;
  }): Promise<UserRequestQuotaOverride[]> {
    await this.ensureSchema();
    const rows = await this.db
      .select()
      .from(userRequestQuotaOverrides)
      .where(
        and(
          eq(userRequestQuotaOverrides.tenantId, input.tenantId),
          eq(userRequestQuotaOverrides.userLogin, input.userLogin),
        ),
      )
      .orderBy(desc(userRequestQuotaOverrides.createdMs));
    return rows.map(toOverride);
  }
}

/** Compose the async quota port over a bound D1 client. */
export function createD1UserRequestQuotaPort(d1: D1Database): D1UserRequestQuota {
  return new D1UserRequestQuota(createD1UserRequestQuotaDb(d1));
}
