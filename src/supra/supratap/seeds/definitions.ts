/**
 * SupraTap seed definitions entry (leaf): provider/broker and
 * universe definition lists only — no feed-job graph. Catalogue
 * and vocabulary consumers read definitions here; importing the
 * full seeds index would pull feedJobs (and its catalogue
 * back-edge) into their module evaluation.
 */
export * from "./providers";
export * from "./universes";

/**
 * The one SupraTap seed definition declaration (#7827/#8695):
 * identity, operations, data, ui and test invariants for the
 * provider/broker + universe seed definitions re-exported above.
 * Seed rows are generated into D1 by the SupraReg seeding engine
 * from these definitions; no hand catalogue beside them.
 */
export const SUPRATAP_SEED_DEFINITION = {
  identity: { capability: "supratap", slug: "tap", kind: "seed-definitions" },
  operations: ["seed.providers", "seed.universes"],
  data: { tables: ["providers", "universes"], source: "src/supra/supratap/seeds" },
  ui: { surface: "supraexp", picker: "universe" },
  test: { invariants: ["definitions unique by id", "sector universes derive from definitions"] },
} as const;
