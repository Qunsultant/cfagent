/**
 * Issue #7530 DO-exit — stage claims on D1 (mas_stage_claims).
 * One row per claimed key; claim survives eviction/redelivery.
 * Fail closed without AGENT_DB. Schema pre-deploy only.
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { masStageClaims } from "./drizzleSchema";
import type { StageClaimStore } from "../supra/supraflo/adapters/stageReportConsumer";

export const STAGE_CLAIMS_TABLE = "mas_stage_claims";

export type StageClaimsDb = DrizzleD1Database<{
  masStageClaims: typeof masStageClaims;
}>;

export function createD1StageClaimStore(
  db: D1Database | undefined | null,
): StageClaimStore {
  if (!db) {
    throw new BusinessError(
      "STAGE_CLAIMS_D1_UNBOUND: AGENT_DB is not bound, so stage claims cannot be recorded (fail closed, #7530)",
    );
  }
  const drizzle: StageClaimsDb = createDrizzleD1Db(db, {
    schema: { masStageClaims },
  });
  return {
    async has(key) {
      const rows = await drizzle
        .select({ key: masStageClaims.key })
        .from(masStageClaims)
        .where(eq(masStageClaims.key, key))
        .limit(1);
      return rows.length > 0;
    },
    async add(key) {
      await drizzle
        .insert(masStageClaims)
        .values({ key, claimedAt: new Date().toISOString() })
        .onConflictDoNothing()
        .run();
    },
    async delete(key) {
      await drizzle
        .delete(masStageClaims)
        .where(eq(masStageClaims.key, key));
    },
  };
}
