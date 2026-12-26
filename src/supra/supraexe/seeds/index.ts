/**
 * Issue #8059 — SupraExe seed files: the broker list, separate from the
 * SupraTap provider list. One list per area, no second shape.
 */
export * from "./brokers";
import { BROKER_SEEDS } from "./brokers";

/** Provisioning count-verification areas (#7951 handler contract). */
export const SEED_AREAS: readonly { name: string; table: string; expected: number }[] = [
  { name: "brokers", table: "supraexe/seeds/brokers.ts", expected: BROKER_SEEDS.length },
];

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "supraexe-seeds",
  owner: "supraexe",
  dependencies: ["suprareg"],
  version: 1,
} as const;
