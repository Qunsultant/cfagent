/** Issue #7743 — one catalogue, split per picker kind. Definitions only; see ./index.ts. */

export type PickerKind =
  | "broker" | "provider" | "channel" | "mode" | "universe" | "index"
  | "sector" | "job" | "pattern" | "strategy" | "researchService"
  | "assetType" | "accountType" | "session" | "horizon"
  | "reportFormat" | "tierPlan" | "navSurface";
export type PickerLifecycle = "registered" | "configured" | "enabled" | "deprecated" | "retired";
export interface PickerEntry {
  id: string; kind: PickerKind; shortName: string; description: string;
  capability: string; lifecycle: PickerLifecycle; precedence: number;
}
/**
 * Issue #8016 — the picker constructor preserves the literal kind, id and
 * capability spellings in the type, so consumers derive typed vocabularies
 * (sector ids, stock-screen providers, capability tokens) from the one
 * catalogue definition instead of restating a literal list beside it.
 */
export const picker = <
  const K extends PickerKind,
  const I extends string,
  const C extends string,
>(
  kind: K, id: I, shortName: string, description: string,
  capability: C, precedence: number, lifecycle: PickerLifecycle = "configured",
): PickerEntry & { kind: K; id: I; capability: C } =>
  ({ id, kind, shortName, description, capability, lifecycle, precedence });
