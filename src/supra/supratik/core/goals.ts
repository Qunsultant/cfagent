/**
 * SupraTik core — goal + watchdog marker stores (#7424).
 *
 * The marker stores behind the FirstSeenStore / GoalFiringMarkerStore
 * ports. The interfaces are the same shapes #7215's core/goals.ts
 * defines (its DO-backed factories arrive with PR #7419); the D1
 * factories here are the live path. When #7419 merges, the rebase
 * unions the two: the interfaces stay single, the DO-backed
 * factories stay deprecated in place, and these D1 factories stay
 * the implementation the call sites use.
 *
 * Tables live in D1 (src/data/drizzleSchema.ts) and start empty —
 * no rows are copied from DO storage (the #6861 no-copy rule). The
 * orphaned DO keys (SCHEDULE_WATCHDOG_FIRST_SEEN_KEY,
 * goalFiring:<goalId>) become unreachable dead data.
 */
import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "../../../data/d1QueryLogger";
import {
  goalFiringMarkers,
  scheduleWatchdogFirstSeen,
} from "../../../data/drizzleSchema";
import type { GoalFiringMarker } from "../../../services/goalFiringClaims";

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
