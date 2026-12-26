/**
 * SupraSet (#7627) — settings store port.
 *
 * The one persistence seam every settings family reads/writes
 * through: per-scope stored values (`pipeline.*`, `quota.*`),
 * validated by name before they reach the store. Adapters bind
 * the port to a store; core and doors never name a database.
 *
 * #7827 item 5: the port also carries smart-seeding provenance —
 * seed rows and operator rows in the SAME table, operator writes
 * marked, planner-driven seed application. No second table.
 */
import type { SmartSeedPlan } from "@supra/reg/seeding";

export interface SettingSeedRow {
  key: string;
  value: string;
  /** Hash of seed content last applied; null = operator-created. */
  seedHash: string | null;
  seedVersion: number | null;
  operatorModified: boolean;
}

export interface SupraSetSettingsStore {
  listSettings(scopeId: string): Promise<Record<string, string>>;
  /** Single-key bounded read (#7916): never load-all for one key. */
  getSetting(scopeId: string, key: string): Promise<string | null>;
  setSetting(
    scopeId: string,
    key: string,
    value: string,
    options?: { updatedBy?: string },
  ): Promise<void>;
  /** Live provenance rows for one scope (smart seeding read). */
  listSettingSeedRows(scopeId: string): Promise<SettingSeedRow[]>;
  /**
   * Smart-seed desired defaults into one scope through the
   * SupraReg planner: insert new, update seed-owned unmodified,
   * delete removed unmodified, preserve operator rows.
   */
  applySeedSettings(
    scopeId: string,
    desired: ReadonlyArray<{ key: string; value: string }>,
    seedVersion: number,
  ): Promise<SmartSeedPlan>;
}
