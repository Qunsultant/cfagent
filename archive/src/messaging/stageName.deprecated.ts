/** @deprecated superseded-by: src/supra/supraque/ports/stageName.ts (#7665 residency slice 1; consumers import @supra/que; zero callers of this path). Archived path-mirrored, content preserved. */
/** Pipeline stage identity (leaf, owner stage-architecture spec). */
export type StageName = "feed" | "gather" | "analysis" | "store" | "serve" | "deliver";

export const STAGE_NAMES: readonly StageName[] = [
  "feed",
  "gather",
  "analysis",
  "store",
  "serve",
  "deliver",
];
