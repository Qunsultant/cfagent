/**
 * Issue #8059 — SupraExe seed files: the broker list, separate from the
 * SupraTap provider list. One list per area, no second shape.
 */
export * from "./brokers";

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "supraexe-seeds",
  owner: "supraexe",
  dependencies: ["suprareg"],
  version: 1,
} as const;
