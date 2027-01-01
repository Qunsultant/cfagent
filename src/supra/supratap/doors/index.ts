/**
 * SupraTap legacy doors barrel (#7631): re-exports the generated
 * operations registry (../operations, #7683 slice C) for existing
 * @supra/tap/doors consumers. Doors are abolished (#8523) — no new
 * hand-built door is added here; definitions live in operations/.
 */
export const SUPRATAP_DOORS = [] as const;
export * from "../operations";
