/**
 * Issue #6503 — the Recreate-registered schedule seeds agree with
 * their automatic paths.
 *
 * The six system schedules + nine built-in goals are seeded twice:
 * automatically (the onStart reconcile / the goals re-seed) and
 * from the catalogued `seed.d1.unified_schedules.*` entries
 * (Recreate phase 3). The five system seeds are Recreate steps
 * only — they are NOT migration-applied (#6503 step 7: a fresh
 * store starts empty; the reconcile seeds them), while the goals
 * seed IS migration-applied (migration 0092). This test is the
 * guard against the two copies drifting: the seed SQL must carry
 * exactly the rows the automatic paths would write.
 *
 * - The goals seed's nine definitions are exactly
 *   `config/builtin-scheduled-goals.json` (id, cron, operation,
 *   enabled → state, whole object as the definition).
 * - The five schedule seeds are exactly `systemScheduleSeedSpecs`
 *   minus the ledger sweep (kind `internal`, live callback, system
 *   provenance) — four created paused on the monthly interval
 *   2,592,000s, and nightly-research created active on the nightly
 *   interval 86,400s (#6798 D5: the reconcile's end state for the
 *   nightly row, after its one-time correction).
 * - There is deliberately NO seed entry for
 *   `sweep-stale-ledger-tasks`: its row is per-user and the handler
 *   skips with no owner, so a payload-less catalogue row would be
 *   dead and would block the reconcile's per-user seeding.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  D1_CATALOGUE_ENTRIES,
  D1_MIGRATION_CODES,
} from "../src/data/schemaComponent/d1Catalogue.deprecated";
import {
  planForLeg,
  resolveRecreatePlan,
  selectSteps,
} from "../src/data/schemaComponent/recreateRunner.deprecated";
import { emptySchemaModel } from "../src/data/schemaComponent/equalityHarness";

const SEED_LITERAL_TS = "2026-11-25T00:00:00.000Z";
const MONTHLY_SECONDS = 2592000;

const GOALS_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "config",
  "builtin-scheduled-goals.json",
);

function findUnifiedScheduleSeed(needle: string) {
  const entry = D1_CATALOGUE_ENTRIES.find(
    (e) =>
      e.kind === "seed" &&
      e.statement.includes("unified_schedules") &&
      e.statement.includes(needle),
  );
  expect(entry).toBeDefined();
  expect(entry!.form).toBe("literal");
  expect(entry!.statement.startsWith("INSERT OR IGNORE")).toBe(true);
  return entry!;
}

/** One VALUES tuple of the goals seed, in column order. */
const GOAL_TUPLE =
  /\('([^']*)', 'goal', '([^']*)', NULL, '([^']*)', '(\{[^']*\})', NULL, NULL, NULL, NULL, '([^']*)', '([^']*)'\)/g;
/** One VALUES tuple of a system-schedule seed, in column order. */
const SCHEDULE_TUPLE =
  /\('([^']*)', 'internal', '([^']*)', '([^']*)', NULL, '(\{[^']*\})', NULL, '(\{[^']*\})', NULL, (NULL|'[^']*'), '([^']*)', '([^']*)'\)/g;

describe("schedule seeds agree with their automatic paths (#6503)", () => {
  it("the goals seed carries exactly config/builtin-scheduled-goals.json", () => {
    const goals = JSON.parse(readFileSync(GOALS_PATH, "utf8")) as Array<
      Record<string, unknown>
    >;
    expect(goals).toHaveLength(7); // #6799: the seed carries exactly the 7 goals in the JSON
    const entry = findUnifiedScheduleSeed("daily-qa-sweep");
    const rows = [...entry.statement.matchAll(GOAL_TUPLE)].map((m) => ({
      id: m[1],
      state: m[2],
      operation: m[3],
      definition: JSON.parse(m[4]) as Record<string, unknown>,
      createdAt: m[5],
      updatedAt: m[6],
    }));
    expect(rows).toHaveLength(7); // #6799: the 0092 seed statement no longer seeds the retired goals
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const goal of goals) {
      const row = byId.get(goal.id as string);
      expect(row).toBeDefined();
      // State follows `enabled`, exactly as `goalToRecord` writes it.
      expect(row!.state).toBe(goal.enabled === true ? "active" : "paused");
      expect(row!.operation).toBe(goal.operation);
      // The definition is the whole goal object, verbatim.
      expect(row!.definition).toEqual(goal);
      // `goalToRecord` never sets pausedAt; the seed mirrors that
      // (the tuple regex only matches when paused_at is NULL).
      expect(row!.createdAt).toBe(SEED_LITERAL_TS);
      expect(row!.updatedAt).toBe(SEED_LITERAL_TS);
    }
  });

  it("the five schedule seeds carry exactly the reconcile specs", () => {
    const expected: Array<{ id: string; callback: string; state: string; intervalSeconds: number; pausedAt: string }> = [
      { id: "token-renewal", callback: "autoRenewETradeTokens", state: "paused", intervalSeconds: MONTHLY_SECONDS, pausedAt: `'${SEED_LITERAL_TS}'` },
      { id: "retention", callback: "retention", state: "paused", intervalSeconds: MONTHLY_SECONDS, pausedAt: `'${SEED_LITERAL_TS}'` },
      // Issue #6798 (D5) — the nightly seed is the reconcile's end
      // state for the row (active/nightly, no pausedAt), not the
      // generic paused/monthly shape the reconcile seeds first.
      { id: "nightly-research", callback: "runResearchSchedule", state: "active", intervalSeconds: 86400, pausedAt: "NULL" },
      { id: "sweep-stale-async-jobs", callback: "sweepStaleAsyncJobs", state: "paused", intervalSeconds: MONTHLY_SECONDS, pausedAt: `'${SEED_LITERAL_TS}'` },
      { id: "schedule-watchdog", callback: "watchdogMissedSchedules", state: "paused", intervalSeconds: MONTHLY_SECONDS, pausedAt: `'${SEED_LITERAL_TS}'` },
    ];
    for (const { id, callback, state, intervalSeconds, pausedAt } of expected) {
      const entry = findUnifiedScheduleSeed(`'${id}'`);
      const rows = [...entry.statement.matchAll(SCHEDULE_TUPLE)];
      expect(rows).toHaveLength(1);
      const m = rows[0];
      expect(m[1]).toBe(id);
      expect(m[2]).toBe(state);
      expect(m[3]).toBe(callback);
      expect(JSON.parse(m[4])).toEqual({
        type: "interval",
        intervalSeconds,
        callback,
      });
      expect(JSON.parse(m[5])).toEqual({
        origin: "system",
        createdBy: "system",
        reason: id,
        createdAt: SEED_LITERAL_TS,
      });
      expect(m[6]).toBe(pausedAt);
      expect(m[7]).toBe(SEED_LITERAL_TS);
      expect(m[8]).toBe(SEED_LITERAL_TS);
    }
  });

  it("there is no seed entry for the per-user ledger sweep", () => {
    // The guard is about SCHEDULE seeds (unified_schedules rows): the
    // ledger sweep row is per-user, so a payload-less catalogue
    // schedule row would be dead and would block the reconcile's
    // per-user seeding. Job-definition seeds (#7146 migration 0007)
    // are a different table — the definition rows the instance /
    // run-record FKs require — so they are out of this guard's scope.
    const scheduleSeeds = D1_CATALOGUE_ENTRIES.filter(
      (e) => e.kind === "seed" && e.statement.includes("unified_schedules"),
    );
    const codes = scheduleSeeds.map((e) => e.code);
    expect(codes.filter((c) => c.includes("sweep-stale-ledger"))).toEqual([]);
    expect(
      scheduleSeeds.filter((e) =>
        e.statement.includes("sweep-stale-ledger-tasks"),
      ),
    ).toEqual([]);
  });

  it("externalized DDL & seeds include unified_schedules schema, indexes, and the built-in goals seed", () => {
    // #7279 retired migration 0092 into Drizzle 0000_initial_schema.sql + 0001_seeds.sql.
    expect(D1_MIGRATION_CODES[1]).toContain("schema.d1.unified_schedules.create_table");
    expect(D1_MIGRATION_CODES[1]).toContain(
      "schema.d1.unified_schedules.create_index_unified_schedules_kind_idx",
    );
    expect(D1_MIGRATION_CODES[1]).toContain(
      "schema.d1.unified_schedules.create_index_unified_schedules_state_idx",
    );
    expect(D1_MIGRATION_CODES[1]).toContain(
      "schema.d1.unified_schedules.create_index_unified_schedules_created_idx",
    );
    const goalSeed = findUnifiedScheduleSeed("daily-qa-sweep");
    expect(D1_MIGRATION_CODES[2]).toContain(goalSeed.code);
  });

  it("on a fresh store the Recreate selection picks the table creation and all six seeds", () => {
    const plan = planForLeg(resolveRecreatePlan(), "d1");
    const { schema, seeds } = selectSteps(plan, emptySchemaModel());
    expect(schema.map((s) => s.code)).toContain(
      "schema.d1.unified_schedules.create_table",
    );
    const seedCodes = new Set(seeds.map((s) => s.code));
    for (const id of [
      "token-renewal",
      "retention",
      "nightly-research",
      "sweep-stale-async-jobs",
      "schedule-watchdog",
      "daily-qa-sweep",
    ]) {
      expect(seedCodes.has(findUnifiedScheduleSeed(`'${id}'`).code)).toBe(true);
    }
  });
});
