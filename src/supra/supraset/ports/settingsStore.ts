/**
 * SupraSet (#7627) — settings store port.
 *
 * The one persistence seam every settings family reads/writes
 * through: per-scope stored values (`pipeline.*`, `quota.*`),
 * validated by name before they reach the store. Adapters bind
 * the port to a store; core and doors never name a database.
 */
export interface SupraSetSettingsStore {
  listSettings(scopeId: string): Promise<Record<string, string>>;
  setSetting(
    scopeId: string,
    key: string,
    value: string,
    options?: { updatedBy?: string },
  ): Promise<void>;
}
