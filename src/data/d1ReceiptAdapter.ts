/**
 * #7530 DO-exit — D1 receipt reads behind an adapter.
 *
 * Owns the raw D1 prepare() sites receiptSurface.ts used to run
 * inline: meter rows from `usage_events` (the D1 metering store
 * of record written by D1UsageEventStore, supralin) and
 * tier-decision rows from `mas_events` (the D1 audit log).
 * receiptSurface keeps composition/provenance only.
 */
export const METER_RECEIPTS_SQL =
  "SELECT id, user_login, run_id, category, created_at, detail_json FROM usage_events WHERE user_login = ? ORDER BY created_at DESC LIMIT ?";

export const METER_RECEIPTS_BY_TENANT_SQL =
  "SELECT id, user_login, run_id, category, created_at, detail_json FROM usage_events WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?";

export const TIER_DECISIONS_SQL =
  "SELECT * FROM mas_events WHERE session_id = ? AND type = ? ORDER BY created_at DESC LIMIT ?";

export async function listMeterReceiptRows(
  db: D1Database,
  userLogin: string,
  limit: number,
): Promise<Array<Record<string, unknown>>> {
  const { results } = await db
    .prepare(METER_RECEIPTS_SQL)
    .bind(userLogin, limit)
    .all<Record<string, unknown>>();
  return results;
}

export async function listMeterReceiptRowsByTenant(
  db: D1Database,
  tenantId: string,
  limit: number,
): Promise<Array<Record<string, unknown>>> {
  const { results } = await db
    .prepare(METER_RECEIPTS_BY_TENANT_SQL)
    .bind(tenantId, limit)
    .all<Record<string, unknown>>();
  return results;
}

export async function listTierDecisionRows(
  db: D1Database,
  userLogin: string,
  type: string,
  limit: number,
): Promise<Array<Record<string, unknown>>> {
  const { results } = await db
    .prepare(TIER_DECISIONS_SQL)
    .bind(userLogin, type, limit)
    .all<Record<string, unknown>>();
  return results;
}
