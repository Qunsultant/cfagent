/**
 * Issue #6503 / #7654 — schedule seed rows agree with their
 * automatic paths. The one seeding mechanism inserts the spine
 * schedule rows (seedRows.ts) smart-seeded; migration is
 * DDL-only and the Recreate catalogue carries no schedule seeds.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SPINE_SEED_AREAS } from "../src/supra/suprareg/core/seedRows";
import { D1_CATALOGUE_ENTRIES, D1_MIGRATION_CODES } from "../src/data/schemaComponent/d1Catalogue";
import {
  planForLeg,
  resolveRecreatePlan,
  selectSteps,
} from "../src/data/schemaComponent/recreateRunner";
import { emptySchemaModel } from "../src/data/schemaComponent/equalityHarness";

const SEED_LITERAL_TS = "2026-11-25T00:00:00.000Z";
const MONTHLY_SECONDS = 2592000;
const GOALS_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "src",
  "supra",
  "supratik",
  "config",
  "builtin-scheduled-goals.json",
);

const schedules = SPINE_SEED_AREAS.find((a) => a.table === "unified_schedules")!;
const col = (name: string) => schedules.columns.indexOf(name);
const rows = schedules.rows.map((r) => ({
  id: r[col("id")] as string,
  kind: r[col("kind")] as string,
  state: r[col("state")] as string,
  callback: r[col("callback")] as string | null,
  operation: r[col("operation")] as string | null,
  definition: JSON.parse(r[col("definition_json")] as string) as Record<string, unknown>,
  provenance: r[col("provenance_json")]
    ? (JSON.parse(r[col("provenance_json")] as string) as Record<string, unknown>)
    : null,
  pausedAt: r[col("paused_at")] as string | null,
  createdAt: r[col("created_at")] as string,
  updatedAt: r[col("updated_at")] as string,
}));
const byId = new Map(rows.map((r) => [r.id, r]));

describe("schedule seeds agree with their automatic paths (#6503, #7654)", () => {
  it("the goals seed carries exactly src/supra/supratik/config/builtin-scheduled-goals.json", () => {
    const goals = JSON.parse(readFileSync(GOALS_PATH, "utf8")) as Array<Record<string, unknown>>;
    expect(goals).toHaveLength(7);
    for (const goal of goals) {
      const row = byId.get(goal.id as string);
      expect(row).toBeDefined();
      expect(row!.kind).toBe("goal");
      expect(row!.state).toBe(goal.enabled === true ? "active" : "paused");
      expect(row!.operation).toBe(goal.operation);
      expect(row!.definition).toEqual(goal);
      expect(row!.createdAt).toBe(SEED_LITERAL_TS);
      expect(row!.updatedAt).toBe(SEED_LITERAL_TS);
    }
  });

  it("the five internal schedule seeds carry exactly the reconcile specs", () => {
    const expected = [
      {
        id: "token-renewal",
        callback: "autoRenewETradeTokens",
        state: "paused",
        intervalSeconds: MONTHLY_SECONDS,
        pausedAt: SEED_LITERAL_TS,
      },
      {
        id: "retention",
        callback: "retention",
        state: "paused",
        intervalSeconds: MONTHLY_SECONDS,
        pausedAt: SEED_LITERAL_TS,
      },
      {
        id: "nightly-research",
        callback: "runResearchSchedule",
        state: "active",
        intervalSeconds: 86400,
        pausedAt: null,
      },
      {
        id: "sweep-stale-async-jobs",
        callback: "sweepStaleAsyncJobs",
        state: "paused",
        intervalSeconds: MONTHLY_SECONDS,
        pausedAt: SEED_LITERAL_TS,
      },
      {
        id: "schedule-watchdog",
        callback: "watchdogMissedSchedules",
        state: "paused",
        intervalSeconds: MONTHLY_SECONDS,
        pausedAt: SEED_LITERAL_TS,
      },
    ];
    for (const e of expected) {
      const row = byId.get(e.id);
      expect(row).toBeDefined();
      expect(row!.kind).toBe("internal");
      expect(row!.state).toBe(e.state);
      expect(row!.callback).toBe(e.callback);
      expect(row!.definition).toEqual({
        type: "interval",
        intervalSeconds: e.intervalSeconds,
        callback: e.callback,
      });
      expect(row!.provenance).toEqual({
        origin: "system",
        createdBy: "system",
        reason: e.id,
        createdAt: SEED_LITERAL_TS,
      });
      expect(row!.pausedAt).toBe(e.pausedAt);
    }
  });

  it("13 schedule rows: 7 goals + screen restore + 5 internal; no per-user ledger sweep", () => {
    expect(rows).toHaveLength(13);
    expect(byId.has("36T9yF2WQ")).toBe(true);
    expect(byId.has("sweep-stale-ledger-tasks")).toBe(false);
  });

  it("migration/catalogue carry no schedule seed SQL (#7654 DDL-only)", () => {
    const scheduleSeeds = D1_CATALOGUE_ENTRIES.filter(
      (e) => e.kind === "seed" && e.statement.includes("unified_schedules"),
    );
    expect(scheduleSeeds).toEqual([]);
  });
});
