/**
 * SupraRes seeds (#8055) — declarative screen/research definitions
 * that are seed data land here; catalogue content stays in assets/
 * and taxonomy/ until its owning slice moves it. Structure only.
 */
export const SUPRARES_SEEDS = [] as const;
export const SEED_SET = {
  id: "suprares-seeds",
  owner: "suprares",
  dependencies: ["suprareg"],
  version: 1,
} as const;
