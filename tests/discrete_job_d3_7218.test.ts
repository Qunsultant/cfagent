// @vitest-environment node
/**
 * Issue #7218 (ADR 0042 D3) — SupraFlo job definitions for the five
 * direct-execution items.
 *
 * Built here (registered, callable through the engine via
 * `runDiscreteJobExecutor` / `dispatchDiscreteJob` → DiscreteJobWorkflow):
 * - `resource.rollup_daily`, `resource.cap_alert`,
 *   `resource.dashboard_comparison` — the tick branches moved verbatim
 *   into executors over the D1 resource projection. The tick still owns
 *   the run record until #7215 re-points the branches at these jobs.
 *
 * Already defined (no new registration — re-registering would reverse
 * #6799): `index.*` — the two retired operations' index sets are
 * exactly the feed universe jobs' sets (`wikipedia-universe` /
 * `holdings-universe`, plus `listings-universe` for the listings
 * operation), each one `feed.universe` step on SupraFlo.
 *
 * NOT registered here (no Worker-side domain-service door exists —
 * open decisions on #7218, not exceptions): `chain.execute` (the leg
 * executor needs a DO/SQL runtime, never constructed in production),
 * `pipeline:social-daily` (all pipeline stores are SessionQuota
 * DO-backed), `autopilot.evaluate` (the evaluate path is an
 * OrchestratorAgent method over DO SQLite state + verdicts). The
 * registry refuses each by name until its door exists.
 */
import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { MockD1Database } from "./mock-d1";
import { d1TableSql } from "../src/data/schemaComponent/d1Catalogue";
import {
  DISCRETE_JOB_IDS,
  executeResourceCapAlertJob,
  executeResourceComparisonJob,
  executeResourceRollupJob,
  runDiscreteJobExecutor,
} from "../src/supra/supraflo/core/discreteJobExecutors";
import { createD1ResourceDb, D1ResourceUsageAdapter } from "../src/data/d1ResourceUsageAdapter";
import {
  ensureResourceRollupTables,
  getAlertState,
  readComparisonReport,
  readDailyRollup,
  writeDailyRollup,
} from "../src/supra/supraobs/core/resourceRollupStore";
import {
  buildAllFeedPipelineJobDefinitions,
  resolveFeedJob,
} from "@supra/tap";
import {
  INDEX_REFRESH_INDICES,
  indicesForRefreshOperation,
} from "../src/services/indexListJob";

const NOW_MS = Date.parse("2026-11-29T12:00:00.000Z");
const PREVIOUS_DAY = "2026-11-28";
const TODAY = "2026-11-29";

async function resourceEnv() {
  const mock = new MockD1Database();
  const db = createD1ResourceDb(mock as unknown as D1Database);
  await ensureResourceRollupTables(db);
  // The projection table is migration 0022's in production; the
  // totals query does NOT self-create it (characterized), so the
  // fixture creates it the adapter's own way — no rows, so totals
  // read empty until a test seeds.
  await db.run(sql.raw(d1TableSql("resource_sql_ops")));
  return { mock, db, env: { AGENT_DB: mock } as never };
}

async function seedProjection(
  db: ReturnType<typeof createD1ResourceDb>,
  over: { timestampMs: number; rowsRead: number; rowsWritten: number },
) {
  await new D1ResourceUsageAdapter(db).record({
    ns: "sessions",
    op: "get",
    rowsRead: over.rowsRead,
    rowsWritten: over.rowsWritten,
    caller: "test-seed",
    trigger: "tick",
    timestampMs: over.timestampMs,
  });
}

describe("resource.rollup_daily executor (#7218)", () => {
  it("refuses without AGENT_DB (named failure)", async () => {
    await expect(
      executeResourceRollupJob({} as never, { nowMs: NOW_MS }),
    ).rejects.toThrow("resource_store_unbound");
  });

  it("rolls the previous UTC day up from the D1 projection", async () => {
    const { db, env } = await resourceEnv();
    await seedProjection(db, {
      timestampMs: Date.parse("2026-11-28T06:00:00.000Z"),
      rowsRead: 100,
      rowsWritten: 10,
    });
    const out = await executeResourceRollupJob(env, { nowMs: NOW_MS });
    expect(out).toMatchObject({
      job: "resource.rollup_daily",
      outcome: "success",
      descriptor: "rollup complete",
      detail: PREVIOUS_DAY,
    });
    const rows = await readDailyRollup(db, PREVIOUS_DAY);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ rowsRead: 100, rowsWritten: 10, ops: 1 });
  });
});

describe("resource.cap_alert executor (#7218)", () => {
  it("refuses without AGENT_DB (named failure)", async () => {
    await expect(
      executeResourceCapAlertJob({} as never, { nowMs: NOW_MS }),
    ).rejects.toThrow("resource_store_unbound");
  });

  it("evaluates below all thresholds with no post and no state", async () => {
    const { db, env } = await resourceEnv();
    const out = await executeResourceCapAlertJob(env, { nowMs: NOW_MS });
    expect(out).toMatchObject({
      job: "resource.cap_alert",
      outcome: "success",
      descriptor: "alert evaluated",
      detail: TODAY,
    });
    expect(await getAlertState(db, "rowsRead", TODAY)).toBeNull();
  });

  it("breach with no Slack destination succeeds, names the undeliverable budget, marks state", async () => {
    const { db, env } = await resourceEnv();
    await seedProjection(db, {
      timestampMs: Date.parse("2026-11-29T06:00:00.000Z"),
      rowsRead: 4_000_000,
      rowsWritten: 0,
    });
    const out = await executeResourceCapAlertJob(env, { nowMs: NOW_MS });
    expect(out.outcome).toBe("success");
    expect(out.descriptor).toContain("rowsRead");
    expect(out.descriptor).toContain("undeliverable");
    expect(out.detail).toBe(TODAY);
    const state = await getAlertState(db, "rowsRead", TODAY);
    expect(state).not.toBeNull();
    expect(state).toMatchObject({ budget: "rowsRead", day: TODAY, delivered: 0 });
  });
});

describe("resource.dashboard_comparison executor (#7218)", () => {
  it("refuses without AGENT_DB (named failure)", async () => {
    await expect(
      executeResourceComparisonJob({} as never, { nowMs: NOW_MS }),
    ).rejects.toThrow("resource_store_unbound");
  });

  it("skips when no completed rollup exists yet", async () => {
    const { env } = await resourceEnv();
    const out = await executeResourceComparisonJob(env, { nowMs: NOW_MS });
    expect(out).toMatchObject({
      job: "resource.dashboard_comparison",
      outcome: "skipped",
      descriptor: "no completed rollup yet",
    });
  });

  it("writes the report for the latest completed rollup day", async () => {
    const { db, env } = await resourceEnv();
    await writeDailyRollup(db, PREVIOUS_DAY, [
      {
        day: PREVIOUS_DAY,
        ns: "sessions",
        op: "get",
        caller: "test-seed",
        trigger: "tick",
        ops: 3,
        rowsRead: 300,
        rowsWritten: 30,
      },
    ]);
    const out = await executeResourceComparisonJob(env, { nowMs: NOW_MS });
    expect(out).toMatchObject({
      job: "resource.dashboard_comparison",
      outcome: "success",
      descriptor: "comparison complete",
      detail: PREVIOUS_DAY,
    });
    const report = (await readComparisonReport(
      db,
      PREVIOUS_DAY,
    )) as import("../src/supra/supraobs/core/resourceRollup").ComparisonReport | null;
    expect(report).not.toBeNull();
    expect(report!.grandTotals).toMatchObject({ ops: 3, rowsRead: 300, rowsWritten: 30 });
  });
});

describe("resource.* jobs in the discrete registry (#7218)", () => {
  it("are registered ids, dispatched by runDiscreteJobExecutor", async () => {
    expect(DISCRETE_JOB_IDS).toContain("resource.rollup_daily");
    expect(DISCRETE_JOB_IDS).toContain("resource.cap_alert");
    expect(DISCRETE_JOB_IDS).toContain("resource.dashboard_comparison");
    const { db, env } = await resourceEnv();
    await seedProjection(db, {
      timestampMs: Date.parse("2026-11-28T06:00:00.000Z"),
      rowsRead: 100,
      rowsWritten: 10,
    });
    const rollup = await runDiscreteJobExecutor(env, "resource.rollup_daily", {
      nowMs: NOW_MS,
    });
    expect(rollup).toMatchObject({
      job: "resource.rollup_daily",
      outcome: "success",
    });
    const comparison = await runDiscreteJobExecutor(
      env,
      "resource.dashboard_comparison",
      { nowMs: NOW_MS },
    );
    expect(comparison).toMatchObject({
      job: "resource.dashboard_comparison",
      outcome: "success",
    });
  });

  it("refuses the three door-less D3 items by name (open decisions, not registrations)", async () => {
    const { env } = await resourceEnv();
    for (const job of ["chain.execute", "pipeline:social-daily", "autopilot.evaluate"]) {
      await expect(runDiscreteJobExecutor(env, job)).rejects.toThrow(
        new RegExp(`discrete_job_unknown: no discrete job "${job.replace(".", "\\.")}"`),
      );
    }
  });
});

describe("index.* definition (#7218)", () => {
  it("every index.* operation's index set is a feed universe job's set (SupraFlo, #6799)", () => {
    const defs = buildAllFeedPipelineJobDefinitions({});
    const byId = new Map(
      defs.map((d) => [(d as { jobId: string }).jobId, d as Record<string, any>]),
    );
    const pairs: Array<[string, string]> = [
      ["index.refresh_wikipedia", "wikipedia-universe"],
      ["index.refresh_holdings", "holdings-universe"],
      ["index.refresh_listings", "listings-universe"],
    ];
    for (const [operation, jobId] of pairs) {
      const def = byId.get(jobId);
      expect(def).toBeDefined();
      expect(def.root.steps).toHaveLength(1);
      expect(def.root.steps[0].step).toBe("feed.universe");
      expect(def.root.steps[0].params.indices).toEqual(
        indicesForRefreshOperation(operation),
      );
      const entry = resolveFeedJob(jobId);
      expect(entry).not.toBeNull();
      expect(entry!.dataset).toBe("universe");
      expect(entry!.indices).toEqual(indicesForRefreshOperation(operation));
    }
    // The wikipedia set is the full #1980/#2962 group (not just nasdaq100).
    expect(indicesForRefreshOperation("index.refresh_wikipedia")).toEqual([
      ...INDEX_REFRESH_INDICES.wikipedia,
    ]);
  });
});
