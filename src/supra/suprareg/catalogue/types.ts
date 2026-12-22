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
export const picker = (
  kind: PickerKind, id: string, shortName: string, description: string,
  capability: string, precedence: number, lifecycle: PickerLifecycle = "configured",
): PickerEntry => ({ id, kind, shortName, description, capability, lifecycle, precedence });
