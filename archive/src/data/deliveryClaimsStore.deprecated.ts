/** @deprecated superseded by src/data/d1DeliveryClaimsAdapter.ts (#7530); archived path-mirrored, content preserved. #CDO-mha7 */
/**
 * @deprecated Issue #6117 (S3 key atomization) — this DO store is
 * dead code (no agent writes to DO; the D1 claims store is the
 * live one) and is removed by the schema cleanup. Superseded by
 * src/data/d1DeliveryClaimsAdapter.ts (the D1 claims store is the
 * live one). It is updated here to the atomic (run_id, destination)
 * shape only so it compiles against the new DeliverySuppressionStore
 * interface; its table DDL resolves from the latest D1 DDL, so the
 * table it ensures is the atomized one. It must never be re-enabled
 * — the schema cleanup deletes it.
 *
 * Issue #2913 (G6) — the data-layer home for delivery claims.
 *
 * The suppression DEFINITION (what a duplicate is, the key
 * shape, the claim/release discipline) lives in
 * src/supra/suprapub/core/suppression.ts; this module
 * owns only the SQL: one row per claimed (runId,
 * destination) pair in the DO SQLite store, so a claim
 * survives an instance eviction and a resubmitted deliver
 * job is suppressed across instances. It lives here, not in
 * the workflow module, because the global D-D census
 * (tests/global_dd_census_2356.test.ts) pins storage-shaped
 * exec sites above the data layer as a shrink-only
 * allow-list — new SQL belongs in src/data/.
 *
 * Lazily ensured on first use, so wiring a context never
 * eagerly touches SQL. Check-then-act is correct under the
 * per-instance serialization the DO residency provides
 * (repositoryPorts D-0(b)); INSERT OR IGNORE additionally
 * makes a re-add a no-op instead of a throw, so a claim
 * can never fail on a key that is already present.
 */
import type { SqlStorage } from "./repositoryPorts";
import type { DeliverySuppressionStore } from "@supra/pub";
import { remainderTableSql } from "./schemaComponent/remainderCatalogue.deprecated";

/** One row per claimed (runId, destination) pair. */
export const DELIVERY_CLAIMS_TABLE = "mas_delivery_claims";

export function ensureDeliveryClaimsTable(sql: SqlStorage): void {
  sql.exec(remainderTableSql("mas_delivery_claims"));
}

/**
 * A DeliverySuppressionStore backed by the claims table. The
 * sql getter is lazy (same shape as ensureTables on the job
 * contexts), so the table is ensured only on first use.
 */
export function createSqlDeliverySuppressionStore(
  getSql: () => SqlStorage,
): DeliverySuppressionStore {
  let ensured = false;
  const sql = (): SqlStorage => {
    const s = getSql();
    if (!ensured) {
      ensureDeliveryClaimsTable(s);
      ensured = true;
    }
    return s;
  };
  return {
    has: (runId, destination) =>
      [...sql().exec(
        `SELECT run_id FROM ${DELIVERY_CLAIMS_TABLE} WHERE run_id = ? AND destination = ?`,
        runId,
        destination,
      )].length > 0,
    add: (runId, destination) => {
      sql().exec(
        `INSERT OR IGNORE INTO ${DELIVERY_CLAIMS_TABLE} (run_id, destination, claimed_at) VALUES (?, ?, ?)`,
        runId,
        destination,
        new Date().toISOString(),
      );
    },
    delete: (runId, destination) => {
      sql().exec(
        `DELETE FROM ${DELIVERY_CLAIMS_TABLE} WHERE run_id = ? AND destination = ?`,
        runId,
        destination,
      );
    },
  };
}
