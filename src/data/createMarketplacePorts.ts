/**
 * src/data/createMarketplacePorts.ts — #7530 DO-exit: the
 * composition root for the marketplace ports over D1
 * (AGENT_DB). A missing binding fails closed — there is no
 * Durable Object fallback. Construction schema-ensures and
 * seeds the fleet tables (ensureD1Marketplace is idempotent);
 * buildMarketplacePorts.ts remains the memoized per-instance
 * production build over the same seam.
 *
 * #CDO-mha7
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import {
  createD1MarketplaceDb,
  createD1MarketplacePorts,
  ensureD1Marketplace,
} from "./d1MarketplaceAdapter";
import type { MarketplacePorts } from "./marketplacePorts";

/** Compose the marketplace ports over the bound AGENT_DB. */
export async function createMarketplacePorts(
  d1: D1Database | undefined | null,
): Promise<MarketplacePorts> {
  if (!d1) {
    throw new BusinessError(
      "Marketplace storage requires the D1 AGENT_DB binding " +
        "(fail closed, no DO fallback, #7530)",
    );
  }
  const db = createD1MarketplaceDb(d1);
  await ensureD1Marketplace(db);
  return createD1MarketplacePorts(db);
}
