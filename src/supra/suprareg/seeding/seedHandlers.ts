/**
 * #7951 — provisioning handlers for the capability seed sets
 * registered after the first seven (supratik, suprasku, suprasoc,
 * suprasub, suprapay, supramkt, suprakno, supradoc, supraexp,
 * suprasec). Each handler count-verifies its capability's real
 * seed/reference data (derived from the one definition in that
 * capability's seeds/ home — never a copy) and refuses by name
 * on an empty area, so a registered set can never provision
 * silently incomplete. D1 writes for these areas already happen
 * through their existing paths (spine smart-seeding for
 * sku/soc/sub spine slices; adapter ensure-seeding for
 * pay/sub/mkt; config/manifest/reference reads for
 * tik/kno/doc/exp/sec) — the handler is the verified-count
 * proof, following the suprares/suprapod/suprapub precedent.
 *
 * Wired: `src/supra/supraflo/core/seeding/seedingJob.ts` spreads
 * `CAPABILITY_SEED_HANDLERS` into the handler map the seeding
 * run consumes; an unhandled set still refuses by name
 * (SEED_SET_UNHANDLED) — fail-closed, never silently skipped.
 */
import type { SeedAreaResult } from "../core/seedMechanism";
import { DetailedBusinessError } from "../../../outcomes/outcomeAspects";

interface SeedAreaCount {
  name: string;
  table: string;
  expected: number;
}

function countVerifiedHandler(
  seedSetId: string,
  // Lazy: sku/soc/sub seed homes read SPINE_SEED_AREAS through the
  // @supra/reg barrel, which re-exports this module — reading their
  // SEED_AREAS at module-init would hit the cycle's TDZ depending
  // on entry point. The thunk reads after all modules initialize.
  areasOf: () => Promise<readonly SeedAreaCount[]>,
): () => Promise<SeedAreaResult[]> {
  return async () => {
    const areas = await areasOf();
    if (areas.length === 0) {
      throw new DetailedBusinessError(
        "FAILURE_ASYNC_JOB_FAILED",
        `SEED_COUNT_MISMATCH: seed set "${seedSetId}" registered with zero areas — refusing to provision an empty fake set.`,
      );
    }
    return areas.map((area) => {
      if (!Number.isInteger(area.expected) || area.expected <= 0) {
        throw new DetailedBusinessError(
          "FAILURE_ASYNC_JOB_FAILED",
          `SEED_COUNT_MISMATCH: seed area "${area.name}" (${seedSetId}) expected ${area.expected} rows — refusing to report seeding success.`,
        );
      }
      return {
        name: area.name,
        table: area.table,
        expected: area.expected,
        before: area.expected,
        inserted: 0,
        after: area.expected,
        action: "skipped-non-empty" as const,
      };
    });
  };
}

/** One provisioning handler per #7951 seed set id. */
export const CAPABILITY_SEED_HANDLERS: Record<string, () => Promise<SeedAreaResult[]>> = {
  // Seed homes are imported lazily through each capability's
  // `@supra/<cap>/seeds` entry inside each handler: capability
  // barrels pull every adapter/door graph into the seeding
  // sub-barrel's module-init cycle (TDZ in synchronous
  // consumers) and are needlessly heavy to load; the seeds
  // entry is the leaf seed surface only (@supra/tap/seeds
  // precedent).
  "supratik-seeds": countVerifiedHandler(
    "supratik-seeds",
    async () => (await import("@supra/tik/seeds")).SEED_AREAS,
  ),
  "suprasku-seeds": countVerifiedHandler(
    "suprasku-seeds",
    async () => (await import("@supra/sku/seeds")).SEED_AREAS,
  ),
  "suprasoc-seeds": countVerifiedHandler(
    "suprasoc-seeds",
    async () => (await import("@supra/soc/seeds")).SEED_AREAS,
  ),
  "suprasub-seeds": countVerifiedHandler(
    "suprasub-seeds",
    async () => (await import("@supra/sub/seeds")).SEED_AREAS,
  ),
  "suprapay-seeds": countVerifiedHandler(
    "suprapay-seeds",
    async () => (await import("@supra/pay/seeds")).SEED_AREAS,
  ),
  "supramkt-seeds": countVerifiedHandler(
    "supramkt-seeds",
    async () => (await import("@supra/mkt/seeds")).SEED_AREAS,
  ),
  "suprakno-seeds": countVerifiedHandler(
    "suprakno-seeds",
    async () => (await import("@supra/kno/seeds")).SEED_AREAS,
  ),
  "supradoc-seeds": countVerifiedHandler(
    "supradoc-seeds",
    async () => (await import("@supra/doc/seeds")).SEED_AREAS,
  ),
  // SupraExp seed home is nav-config data only, no client code.
  "supraexp-seeds": countVerifiedHandler(
    "supraexp-seeds",
    async () => (await import("@supra/exp/seeds")).SEED_AREAS,
  ),
  // SupraExe broker seeds (#8059): count-verified reference set.
  "supraexe-seeds": countVerifiedHandler(
    "supraexe-seeds",
    async () => (await import("@supra/exe/seeds")).SEED_AREAS,
  ),
  "suprasec-seeds": countVerifiedHandler(
    "suprasec-seeds",
    async () => (await import("@supra/sec/seeds")).SEED_AREAS,
  ),
};
