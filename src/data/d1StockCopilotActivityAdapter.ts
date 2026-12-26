/**
 * #7577 (Thin Orchestrator slice 3, #7456) — D1 stock-copilot
 * activity append. One responsibility: writing activity records to
 * the D1 stock_copilot_activity table (the async twin of the DO
 * StockCopilotActivityPort.appendActivity).
 *
 * The DO port is sync; D1 is async, so this is a standalone
 * function, not a port implementation. Same contract: append one
 * record, then prune the login's log to the newest
 * COPILOT_ACTIVITY_RETENTION (100) records.
 */
import { desc, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { stockCopilotActivity } from "./drizzleSchema";
import {
  COPILOT_ACTIVITY_RETENTION,
  type CopilotCycleActivityRecord,
} from "./stockCopilotStorePorts";

/** Drizzle D1 database object carrying only stock_copilot_activity. */
export type StockCopilotActivityD1Db = DrizzleD1Database<{
  stockCopilotActivity: typeof stockCopilotActivity;
}>;

/** Build the Drizzle D1 database object for the activity table. */
export function createStockCopilotActivityD1Db(
  d1: D1Database,
): StockCopilotActivityD1Db {
  return createDrizzleD1Db(d1, { schema: { stockCopilotActivity } });
}

/**
 * Append one activity record to D1 and prune the login's log to
 * the newest COPILOT_ACTIVITY_RETENTION records.
 */
export async function appendStockCopilotActivityD1(
  db: StockCopilotActivityD1Db,
  record: CopilotCycleActivityRecord,
): Promise<void> {
  await db.insert(stockCopilotActivity).values({
    id: record.id,
    userLogin: record.userLogin,
    cycleAt: record.cycleAt,
    outcome: record.outcome,
    entriesJson: JSON.stringify(record.entries),
    exitsJson: JSON.stringify(record.exits),
    detail: record.detail ?? null,
    session: record.session ?? null,
    mode: record.mode ?? null,
    criticVerdictJson: record.criticVerdict ? JSON.stringify(record.criticVerdict) : null,
    tenantId: null,
  });
  const rows = await db
    .select({ id: stockCopilotActivity.id })
    .from(stockCopilotActivity)
    .where(eq(stockCopilotActivity.userLogin, record.userLogin))
    .orderBy(desc(stockCopilotActivity.cycleAt), desc(stockCopilotActivity.id))
    .limit(COPILOT_ACTIVITY_RETENTION + 1);
  // The limit above bounds overflow to at most one row; delete by
  // id one at a time so no bound id list is ever built (#7523).
  for (const row of rows.slice(COPILOT_ACTIVITY_RETENTION)) {
    await db
      .delete(stockCopilotActivity)
      .where(eq(stockCopilotActivity.id, row.id));
  }
}
