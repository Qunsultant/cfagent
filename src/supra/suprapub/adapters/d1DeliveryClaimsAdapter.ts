/**
 * Issue #6699 — delivery claims on D1 (migration 0097): the
 * first-wins suppression ledger workflow-resident delivery
 * claims through instead of the Orchestrator DO claims door.
 * Same table shape and semantics as the DO store
 * (mas_delivery_claims: run_id + destination + claimed_at,
 * #6117); the claim is one INSERT OR IGNORE, so first-wins
 * holds under concurrency.
 * A run executes in one residency, so the claim home follows
 * the run's residency without splitting one run's suppression.
 */
import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "../../../data/d1QueryLogger";
import { masDeliveryClaims } from "../../../data/drizzleSchema";

export type DeliveryClaimsDb = DrizzleD1Database<{
  masDeliveryClaims: typeof masDeliveryClaims;
}>;

export function createD1DeliveryClaimsDb(d1: D1Database): DeliveryClaimsDb {
  return createDrizzleD1Db(d1, { schema: { masDeliveryClaims } });
}

/**
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureDeliveryClaimsSchema(db: DeliveryClaimsDb): Promise<void> {
  void db;
  // D1 DDL runs pre-deployment (#7331)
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
  async claim(runId: string, destination: string, claimedAtIso: string): Promise<boolean> {
    await this.ensure();
    const result = await this.db
      .insert(masDeliveryClaims)
      .values({ runId, destination, claimedAt: claimedAtIso })
      .onConflictDoNothing()
      .run();
    return Number((result as { meta?: { changes?: number } })?.meta?.changes ?? 0) > 0;
  }

  async has(runId: string, destination: string): Promise<boolean> {
    await this.ensure();
    const rows = await this.db
      .select({ runId: masDeliveryClaims.runId })
      .from(masDeliveryClaims)
      .where(
        and(
          eq(masDeliveryClaims.runId, runId),
          eq(masDeliveryClaims.destination, destination),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async release(runId: string, destination: string): Promise<void> {
    await this.ensure();
    await this.db
      .delete(masDeliveryClaims)
      .where(
        and(
          eq(masDeliveryClaims.runId, runId),
          eq(masDeliveryClaims.destination, destination),
        ),
      );
  }
}

/** Compose the claims store over a bound D1 client. */
export function createD1DeliveryClaims(d1: D1Database): D1DeliveryClaims {
  return new D1DeliveryClaims(createD1DeliveryClaimsDb(d1));
}
