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
