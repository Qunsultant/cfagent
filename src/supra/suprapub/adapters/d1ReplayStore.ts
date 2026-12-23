/**
 * #7884 one job — webhook replay claims on D1 only.
 *
 * The memory replay fallback is deleted: a nonce claim is a
 * first-wins row in mas_delivery_claims (run_id = nonce,
 * destination = `replay:<source>`, claimed_at = claim instant),
 * the same D1 claim store delivery suppression uses. An unbound
 * AGENT_DB fails closed by name — an unverifiable replay state
 * never admits the event. Expired claims are released and
 * re-claimed; pruneExpired is a no-op report (rows are released
 * on re-claim, retention sweep is the claims store's concern).
 */
import { createD1DeliveryClaims } from "../../../data/d1DeliveryClaimsAdapter";
import type { ReplayStore } from "@supra/sec/throttle/webhookReplay";
import { BusinessError } from "../../../outcomes/outcomeAspects";

const DEFAULT_TTL_MS = 5 * 60 * 1000;

export function createD1ReplayStore(env: unknown): ReplayStore {
  const claims = () => {
    const d1 = (env as { AGENT_DB?: D1Database } | null | undefined)?.AGENT_DB;
    if (!d1) {
      throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", {
        reason: "REPLAY_CLAIMS_D1_UNBOUND: event refused (fail-closed, no memory fallback)",
      });
    }
    return createD1DeliveryClaims(d1);
  };
  // Claim instants seen by this isolate, for TTL expiry of rows
  // this process claimed; a row claimed elsewhere with no local
  // instant is treated as live (conservative: replay rejected).
  const claimedAtMs = new Map<string, number>();
  return {
    async claim(nonce, source, ttlMs = DEFAULT_TTL_MS) {
      const destination = `replay:${source}`;
      const now = Date.now();
      const inserted = await claims().claim(
        nonce,
        destination,
        new Date(now).toISOString(),
      );
      if (inserted) {
        claimedAtMs.set(`${nonce}::${destination}`, now);
        return false;
      }
      const at = claimedAtMs.get(`${nonce}::${destination}`);
      if (at !== undefined && now - at > ttlMs) {
        await claims().release(nonce, destination);
        const reinserted = await claims().claim(
          nonce,
          destination,
          new Date(now).toISOString(),
        );
        if (reinserted) {
          claimedAtMs.set(`${nonce}::${destination}`, now);
          return false;
        }
      }
      return true;
    },
    async pruneExpired() {
      return 0;
    },
  };
}
