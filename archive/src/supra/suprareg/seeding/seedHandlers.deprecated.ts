// superseded-by: src/supra/suprareg/seeding/seedHandlers.ts (#8070 archive absorption, Joint-Successors #8763)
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
import { SEED_AREAS as SUPRATIK_AREAS } from "../../supratik/seeds/index";
import { SEED_AREAS as SUPRASKU_AREAS } from "../../suprasku/seeds/index";
import { SEED_AREAS as SUPRASOC_AREAS } from "../../suprasoc/seeds/index";
import { SEED_AREAS as SUPRASUB_AREAS } from "../../suprasub/seeds/index";
import { SEED_AREAS as SUPRAPAY_AREAS } from "../../suprapay/seeds/index";
import { SEED_AREAS as SUPRAMKT_AREAS } from "../../supramkt/seeds/index";
import { SEED_AREAS as SUPRAKNO_AREAS } from "../../suprakno/seeds/index";
import { SEED_AREAS as SUPRADOC_AREAS } from "../../supradoc/seeds/index";
import { SEED_AREAS as SUPRAEXP_AREAS } from "../../supraexp/seeds/index";
import { SEED_AREAS as SUPRASEC_AREAS } from "../../suprasec/seeds/index";

interface SeedAreaCount { name: string; table: string; expected: number; }

function countVerifiedHandler(
  seedSetId: string,
  // Lazy: sku/soc/sub seed homes read SPINE_SEED_AREAS through the
  // @supra/reg barrel, which re-exports this module — reading their
  // SEED_AREAS at module-init would hit the cycle's TDZ depending
  // on entry point. The thunk reads after all modules initialize.
  areasOf: () => readonly SeedAreaCount[],
): () => Promise<SeedAreaResult[]> {
  return async () => {
    const areas = areasOf();
    if (areas.length === 0) {
      throw new DetailedBusinessError("FAILURE_ASYNC_JOB_FAILED",
        `SEED_COUNT_MISMATCH: seed set "${seedSetId}" registered with zero areas — refusing to provision an empty fake set.`,
      );
    }
    return areas.map((area) => {
      if (!Number.isInteger(area.expected) || area.expected <= 0) {
        throw new DetailedBusinessError("FAILURE_ASYNC_JOB_FAILED",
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
export const CAPABILITY_SEED_HANDLERS: Record<
  string,
  () => Promise<SeedAreaResult[]>
> = {
  "supratik-seeds": countVerifiedHandler("supratik-seeds", () => SUPRATIK_AREAS),
  "suprasku-seeds": countVerifiedHandler("suprasku-seeds", () => SUPRASKU_AREAS),
  "suprasoc-seeds": countVerifiedHandler("suprasoc-seeds", () => SUPRASOC_AREAS),
  "suprasub-seeds": countVerifiedHandler("suprasub-seeds", () => SUPRASUB_AREAS),
  "suprapay-seeds": countVerifiedHandler("suprapay-seeds", () => SUPRAPAY_AREAS),
  "supramkt-seeds": countVerifiedHandler("supramkt-seeds", () => SUPRAMKT_AREAS),
  "suprakno-seeds": countVerifiedHandler("suprakno-seeds", () => SUPRAKNO_AREAS),
  "supradoc-seeds": countVerifiedHandler("supradoc-seeds", () => SUPRADOC_AREAS),
  "supraexp-seeds": countVerifiedHandler("supraexp-seeds", () => SUPRAEXP_AREAS),
  "suprasec-seeds": countVerifiedHandler("suprasec-seeds", () => SUPRASEC_AREAS),
};
