/**
 * Issue #6699 — delivery claims on D1 (migration 0097): the
 * first-wins suppression ledger workflow-resident delivery
 * claims through instead of the Orchestrator DO claims door.
 * Same table shape and semantics as the DO store
 * (mas_delivery_claims: key + claimed_at); the claim is one
 * INSERT OR IGNORE, so first-wins holds under concurrency.
 * A run executes in one residency, so the claim home follows
 * the run's residency without splitting one run's suppression.
 */
import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import {
  applyMigrations,
  MIGRATION_0097_WORKFLOW_CLAIMS_AND_QUOTA,
  type MigrationDb,
} from "./migrationRunner";
import { masDeliveryClaims } from "./drizzleSchema";

export type DeliveryClaimsDb = DrizzleD1Database<{
  masDeliveryClaims: typeof masDeliveryClaims;
}>;

export function createD1DeliveryClaimsDb(d1: D1Database): DeliveryClaimsDb {
  return createDrizzleD1Db(d1, { schema: { masDeliveryClaims } });
}

export async function ensureDeliveryClaimsSchema(db: DeliveryClaimsDb): Promise<void> {
  await applyMigrations(db as unknown as MigrationDb, [
    MIGRATION_0097_WORKFLOW_CLAIMS_AND_QUOTA,
  ]);
}

export class D1DeliveryClaims {
  private ensured: Promise<void> | null = null;

  constructor(private readonly db: DeliveryClaimsDb) {}

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureDeliveryClaimsSchema(this.db);
    }
    return this.ensured;
  }

  /** First-wins claim: true when this call inserted the row. */
  async claim(key: string, claimedAtIso: string): Promise<boolean> {
    await this.ensure();
    const result = await this.db
      .insert(masDeliveryClaims)
      .values({ key, claimedAt: claimedAtIso })
      .onConflictDoNothing()
      .run();
    return Number((result as { meta?: { changes?: number } })?.meta?.changes ?? 0) > 0;
  }

  async has(key: string): Promise<boolean> {
    await this.ensure();
    const rows = await this.db
      .select({ key: masDeliveryClaims.key })
      .from(masDeliveryClaims)
      .where(eq(masDeliveryClaims.key, key))
      .limit(1);
    return rows.length > 0;
  }

  async release(key: string): Promise<void> {
    await this.ensure();
    await this.db.delete(masDeliveryClaims).where(eq(masDeliveryClaims.key, key));
  }
}

/** Compose the claims store over a bound D1 client. */
export function createD1DeliveryClaims(d1: D1Database): D1DeliveryClaims {
  return new D1DeliveryClaims(createD1DeliveryClaimsDb(d1));
}
