/**
 * SupraTik core — watchdog first-seen + goal-firing markers (#7215).
 *
 * The ports the watchdog and the firing guard read through.
 * Both markers are small durable maps keyed by goal/schedule id:
 *
 * - first-seen: the watchdog stamps each live goal once, prunes
 *   dead ids, and never flags a goal for a tick that predates its
 *   first observation (`findMissedGoalFiring`).
 * - goal-firing markers: the in-flight guard's durable half
 *   (`goalFiring:<id>`), claimed before a firing and released in
 *   its finally, so a crashed isolate's marker goes stale after
 *   `GOAL_FIRING_STALE_MS` instead of double-firing.
 *
 * The ports are the seam the D1 swap lands on — `claimGoalFiring`
 * and the watchdog already take `readMarker` / `writeMarker` /
 * load-save callbacks, so no call site reads storage directly
 * anymore. The implementations below are still backed by the
 * host's DO storage: there is NO D1 home table for either marker
 * today (no `first_seen` / `goal_firing` table in
 * `src/data/drizzleSchema.ts`), and adding one is a migration —
 * migrations are #7393's scope, explicitly out of this slice.
 * That is recorded as an open decision in the #7215 PR body, not
 * as an exception: the markers move to D1 when their table
 * lands, behind these ports, with zero call-site changes.
 */
import {
  claimGoalFiring,
  goalFiringKey,
  releaseGoalFiring,
  type GoalFiringMarker,
} from "../../../services/goalFiringClaims";
import { SCHEDULE_WATCHDOG_FIRST_SEEN_KEY } from "../../../services/scheduleWatchdog";

export { claimGoalFiring, goalFiringKey, releaseGoalFiring };
export type { GoalFiringMarker };

/** Minimal KV surface the marker stores need (the host's ctx.storage). */
export interface MarkerKv {
  get: <T>(key: string) => Promise<T | undefined>;
  put: <T>(key: string, value: T) => Promise<void>;
}

/** The first-seen map store: load once per sweep, save when changed. */
export interface FirstSeenStore {
  load: () => Promise<Record<string, string>>;
  save: (firstSeen: Record<string, string>) => Promise<void>;
}

/** The goal-firing marker store: one marker per goal id. */
export interface GoalFiringMarkerStore {
  readMarker: (goalId: string) => Promise<GoalFiringMarker | undefined>;
  writeMarker: (goalId: string, marker: GoalFiringMarker) => Promise<void>;
}

/**
 * The DO-storage-backed first-seen store (deprecated path — see
 * the module header; the D1 swap lands behind this interface).
 */
export function createFirstSeenStore(kv: MarkerKv): FirstSeenStore {
  return {
    load: async () => {
      try {
        const stored = await kv.get<Record<string, string>>(
          SCHEDULE_WATCHDOG_FIRST_SEEN_KEY,
        );
        if (!stored || typeof stored !== "object") return {};
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(stored)) {
          if (typeof v === "string" && v) out[k] = v;
        }
        return out;
      } catch {
        // A first-seen failure fails closed to "unseen": no
        // finding can be attributed, but the sweep still runs.
        return {};
      }
    },
    save: async (firstSeen) => {
      await kv.put(SCHEDULE_WATCHDOG_FIRST_SEEN_KEY, firstSeen);
    },
  };
}

/**
 * The DO-storage-backed goal-firing marker store (deprecated
 * path — see the module header; the D1 swap lands behind this
 * interface).
 */
export function createGoalFiringMarkerStore(
  kv: MarkerKv,
): GoalFiringMarkerStore {
  return {
    readMarker: async (goalId) => kv.get<GoalFiringMarker>(goalFiringKey(goalId)),
    writeMarker: async (goalId, marker) => {
      await kv.put(goalFiringKey(goalId), marker);
    },
  };
}
