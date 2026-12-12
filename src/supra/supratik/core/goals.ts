/**
 * SupraTik core — watchdog first-seen + goal-firing markers
 * (#7215 ports, #7424 D1 home).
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
 * The D1 factories below are the live path (#7424): the tables
 * live in D1 (`schedule_watchdog_first_seen`,
 * `goal_firing_markers` in `src/data/drizzleSchema.ts`, schema
 * file 0010) and start empty — no rows are copied from DO
 * storage (the #6861 no-copy rule). The orphaned DO keys
 * (SCHEDULE_WATCHDOG_FIRST_SEEN_KEY, goalFiring:<goalId>) become
 * unreachable dead data. The DO-backed factories from #7215 stay
 * deprecated in place behind the same interfaces, superseded by
 * createFirstSeenStoreD1 / createGoalFiringMarkerStoreD1 in this
 * file; no call site uses them.
 */
import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "../../../data/d1QueryLogger";
import {
  goalFiringMarkers,
  scheduleWatchdogFirstSeen,
} from "../../../data/drizzleSchema";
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

/** Drizzle D1 database object carrying the watchdog marker tables. */
export type WatchdogMarkerDb = DrizzleD1Database<{
  scheduleWatchdogFirstSeen: typeof scheduleWatchdogFirstSeen;
  goalFiringMarkers: typeof goalFiringMarkers;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createWatchdogMarkerDb(d1: D1Database): WatchdogMarkerDb {
  return createDrizzleD1Db(d1, {
    schema: { scheduleWatchdogFirstSeen, goalFiringMarkers },
  });
}

/**
 * The D1-backed first-seen store. Load fails closed to "unseen"
 * (empty map, same as #7215's DO-backed factory): no finding can be
 * attributed, but the sweep still runs. Save diffs against the
 * stored rows — upserts new/changed stamps, deletes pruned ids.
 */
export function createFirstSeenStoreD1(db: WatchdogMarkerDb): FirstSeenStore {
  return {
    load: async () => {
      try {
        const rows = await db.select().from(scheduleWatchdogFirstSeen);
        const out: Record<string, string> = {};
        for (const row of rows) {
          if (typeof row.firstSeenAt === "string" && row.firstSeenAt) {
            out[row.id] = row.firstSeenAt;
          }
        }
        return out;
      } catch {
        return {};
      }
    },
    save: async (firstSeen) => {
      const existing = await db.select().from(scheduleWatchdogFirstSeen);
      const existingIds = new Set(existing.map((row) => row.id));
      for (const id of existingIds) {
        if (!(id in firstSeen)) {
          await db
            .delete(scheduleWatchdogFirstSeen)
            .where(eq(scheduleWatchdogFirstSeen.id, id));
        }
      }
      for (const [id, firstSeenAt] of Object.entries(firstSeen)) {
        await db
          .insert(scheduleWatchdogFirstSeen)
          .values({ id, firstSeenAt })
          .onConflictDoUpdate({
            target: scheduleWatchdogFirstSeen.id,
            set: { firstSeenAt },
          });
      }
    },
  };
}

function isMarkerRow(value: unknown): value is GoalFiringMarker {
  if (typeof value !== "object" || value === null) return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m.runId === "string" &&
    m.runId.length > 0 &&
    typeof m.startedMs === "number" &&
    Number.isFinite(m.startedMs) &&
    (m.triggeredBy === "manual" || m.triggeredBy === "scheduled") &&
    (m.status === "running" || m.status === "completed")
  );
}

/**
 * The D1-backed goal-firing marker store. A malformed row reads as
 * "no marker" (the pure claim treats a non-marker the same way —
 * fail-closed toward "no claim", never toward a silent duplicate).
 */
export function createGoalFiringMarkerStoreD1(
  db: WatchdogMarkerDb,
): GoalFiringMarkerStore {
  return {
    readMarker: async (goalId) => {
      const rows = await db
        .select()
        .from(goalFiringMarkers)
        .where(eq(goalFiringMarkers.goalId, goalId))
        .limit(1);
      const row = rows[0];
      if (!row) return undefined;
      const marker: GoalFiringMarker = {
        runId: row.runId,
        startedMs: row.startedMs,
        triggeredBy: row.triggeredBy as GoalFiringMarker["triggeredBy"],
        status: row.status as GoalFiringMarker["status"],
      };
      return isMarkerRow(marker) ? marker : undefined;
    },
    writeMarker: async (goalId, marker) => {
      await db
        .insert(goalFiringMarkers)
        .values({
          goalId,
          runId: marker.runId,
          startedMs: marker.startedMs,
          triggeredBy: marker.triggeredBy,
          status: marker.status,
        })
        .onConflictDoUpdate({
          target: goalFiringMarkers.goalId,
          set: {
            runId: marker.runId,
            startedMs: marker.startedMs,
            triggeredBy: marker.triggeredBy,
            status: marker.status,
          },
        });
    },
  };
}

/**
 * The DO-storage-backed first-seen store.
 *
 * @deprecated #7424 — superseded by createFirstSeenStoreD1 above,
 * the live path; this stays in place, unused, per the
 * deprecated-never-deleted rule.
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
 * The DO-storage-backed goal-firing marker store.
 *
 * @deprecated #7424 — superseded by createGoalFiringMarkerStoreD1
 * above, the live path; this stays in place, unused, per the
 * deprecated-never-deleted rule.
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
