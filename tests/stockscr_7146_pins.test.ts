import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Pin for issue #7146 (fix the D1 read-back gap and the remaining
 * #7131 live-verification failures).
 *
 * The invariants, all static (file-content) so they hold without a
 * live D1 or a running workflow:
 *   1. D1 read-back contract: the Stock Hub read resolves R2-pointer
 *      rows before parsing, and parses the PARENT collation shape
 *      (timestamp from the row, opportunities merged from the
 *      child shard rows) — the two compounding causes of Gap 1.
 *      The engine seam's history read resolves R2 bodies too.
 *   2. /api/jobs resolution: the Worker serves GET /api/jobs and
 *      GET /api/jobs/{jobId} from the D1 run ledger (async-job
 *      rows first, D1 job run records as fallback); 404
 *      FAILURE_NOT_FOUND only for an id unknown in both.
 *   3. Copilot free-screen routing: the mesh door probes free-run
 *      coverage through the ONE shared probe before the paid path;
 *      covered routes free, refused-at-limit refuses coded, and
 *      only uncovered takes the paid path. The UI seam uses the
 *      same probe (no duplicated adapter wiring).
 *   4. Reports 404: the Worker serves GET /api/runs (merged D1
 *      runs, named storeErrors) and routes /api/trading/reports/*
 *      to the reports handler; the pending queue + per-report
 *      confirmations read the D1 store (migration 0110).
 *   5. No DO dependency in the screener path: the screener read,
 *      job-status, reports, and confirmation files make zero DO
 *      calls (the #6928 gate's banned identifiers, comment-
 *      stripped); the confirmations store lives on D1 (migration
 *      0110, table + adapter + factory); the screener config
 *      lives in environment.config.json `defaults.screener` and
 *      resolves through getScreenerConfig (file over literal).
 *   6. Monthly schedule (Gap 5): the scheduled leg runs on the
 *      one engine seam (runStockScreenViaEngine /
 *      submitStockScreenViaEngine) with a coverage-only gate
 *      (uncovered skips, never charged unattended); the dead
 *      `screener:last_runs` DO write is gone.
 *   7. One fix (Dec 9, failures 1–3 are one defect class): the
 *      D1 referential spine's default parents are seeded
 *      (migration 0004: tenant `primary`, platform `cfagent`);
 *      the engine's terminal record is best-effort by contract
 *      (a store failure is logged, never fails the settled run);
 *      the canonical report insert upserts the owning user's row
 *      first (internal id resolved through the IAAA alias
 *      lookup, never invented); and the async-unit path defines
 *      no job (the one-stage-job-per-capability shape stays
 *      withdrawn, #6554 F1).
 *
 * A failure here names the invariant that regressed; fix the code,
 * never weaken the pin.
 */

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

/** Strip line + block comments so a prose mention of a pattern never counts as the pattern. */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1");
}

/** The source block between a start marker and the next marker. */
function blockBetween(src: string, startMarker: string, endMarker: string): string {
  const start = src.indexOf(startMarker);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = src.indexOf(endMarker, start + startMarker.length);
  return end === -1 ? src.slice(start) : src.slice(start, end);
}

/** The #6928 gate's banned DO-call identifiers. */
const BANNED_DO_CALLS = ["actorGateway", "idFromName", "idFromString", "getAgentByName"];

function expectNoDoCalls(file: string, src: string) {
  const code = stripComments(src);
  for (const banned of BANNED_DO_CALLS) {
    expect(code, `${file} must not call ${banned}`).not.toContain(banned);
  }
  expect(code, `${file} must not import an agent DO class module`).not.toMatch(
    /from\s+"[^"]*agents\/(screener-agent|orchestrator|scheduled-agent)\.ts"/,
  );
}

describe("stockscr #7146 pins", () => {
  it("Gap 1 — the D1 read resolves R2-pointer rows and parses the parent collation shape", () => {
    // #7146 fix slice: the ONE read path is the SupraRes door; the
    // duplicate legacy reader is archived, never a second home.
    const doors = read("src/supra/suprares/doors/screenerDoors.ts");
    expect(doors).toContain("resolveCanonicalReportBody");
    expect(doors).toContain("childReportIds");
    expect(doors).toContain("childIds");
    const parser = read("src/services/runSummaries.ts");
    expect(parser).toContain("parentJobId");
    expect(parser).toContain("fallbackTimestamp");
    const handler = read("src/server/routes/handlers/screenerResearch.ts");
    expect(handler).not.toContain("latestScreenerRunsFromD1");
    expect(handler).not.toContain('path.endsWith("/screener/latest")');
    expect(
      existsSync(
        join(ROOT, "archive/src/server/routes/handlers/screenerLatestD1Read.deprecated.ts"),
      ),
    ).toBe(true);
    // The HTTP contract StockHub consumes, behind worker auth.
    const routes = read("src/api/v2/routes/marketDataRoutes.ts");
    expect(routes).toContain("screenerDoorHandler");
    expect(routes).toContain("historyLimit");
    expect(routes).toContain("authenticateWorkerApiRequest");
    // The engine seam's history read resolves R2 bodies before parsing.
    const seam = read("src/workflows/runStockScreenViaEngine.ts");
    expect(seam).toContain("resolveCanonicalReportBody");
    expect(seam).toContain("projectedReportHit");
    expect(seam).toContain("row.bodyR2Key");
  });

  it("Gap 2 — GET /api/jobs and GET /api/jobs/{jobId} resolve from the D1 run ledger", () => {
    const privacy = read("src/server/routes/privacy.ts");
    expect(privacy).toContain('path === "/api/jobs"');
    expect(privacy).toContain("/api/jobs/");
    expect(privacy).toContain("listProjectedWorkflowRunJobs");
    expect(privacy).toContain("getAsyncJob");
    expect(privacy).toContain("listD1JobRunRecords");
    expect(privacy).toContain("FAILURE_NOT_FOUND");
    // The single-job lookup tries the id with and without the job: prefix.
    expect(privacy).toContain('startsWith("job:")');
    // The D1 adapter serves one async job by id.
    expect(read("src/data/d1RunLedgerAdapter.ts")).toContain("async getAsyncJob(");
  });

  it("Gap 3 — the mesh door probes free-run coverage through the one shared probe", () => {
    const door = read("src/agents/orchestrator/meshScreenDoor.ts");
    expect(door).toContain("probeDoorFreeCoverage");
    expect(door).toContain("probePaidScreenCoverage");
    expect(door).toContain("probe?.covered");
    expect(door).toContain("probe?.refusedAtLimit");
    expect(door).toContain("approved_free_quota_exhausted");
    // Covered routes to the free path; the paid path is only the uncovered fall-through.
    const branch = blockBetween(
      door,
      "if (await screenMonetizationOn(",
      "return runFreeScreen(execution, universal, deps, { filters, userLogin: login, universeId, ...modeFields, ...execFields, ...presetFields, ...dispatchFields }, asyncJobSessionId, asyncJobId);\n}",
    );
    expect(branch).toContain("probeDoorFreeCoverage");
    // The shared probe lives in one module; the UI seam imports it (no local copy).
    expect(existsSync(join(ROOT, "src/services/paidScreenCoverageProbe.ts"))).toBe(true);
    expect(read("src/services/paidScreenCoverageProbe.ts")).toContain(
      "export async function probePaidScreenCoverage(",
    );
    const seam = read("src/server/routes/handlers/paidStockScreenSeam.ts");
    expect(seam).toContain(
      'import { probePaidScreenCoverage } from "../../../services/paidScreenCoverageProbe";',
    );
    expect(stripComments(seam)).not.toContain("async function probePaidScreenCoverage(");
    // The quota-exhausted code exists on the door error type.
    expect(read("src/agents/orchestrator/meshDoors.ts")).toContain(
      '"approved_free_quota_exhausted"',
    );
  });

  it("Gap 4a — GET /api/runs is served from the merged D1 runs, and /api/trading/reports/* is routed", () => {
    const reports = read("src/server/routes/handlers/reports.ts");
    expect(reports).toContain('"/runs"');
    expect(reports).toContain("mergeRunSummaries");
    expect(reports).toContain("listProjectedReportSummaries");
    expect(reports).toContain("storeErrors");
    const dispatch = read("src/server/routes/copilotSchedulesWorkerApi.ts");
    expect(dispatch).toContain('"/api/runs"');
    expect(dispatch).toContain('"/api/trading/reports"');
    expect(dispatch).toContain('subPath.startsWith("/runs/")');
    expect(dispatch).toContain('subPath.startsWith("/trading/reports/")');
    // Narrow prefix, not /api/trading: the unauthenticated trading
    // webhooks must never hit this function's auth gate.
    expect(dispatch).not.toContain('"/api/trading",');
  });

  it("Gap 4b — the confirmations store lives on D1 (Drizzle schema) and the reads use it", () => {
    expect(read("src/data/migrations/0000_initial_schema.sql")).toContain(
      "mas_report_confirmations",
    );
    expect(read("src/data/drizzleSchema.ts")).toContain("mas_report_confirmations");
    expect(read("src/data/drizzleSchema.ts")).toContain("agentReportConfirmations");
    expect(existsSync(join(ROOT, "src/data/d1ReportConfirmationAdapter.ts"))).toBe(true);
    expect(existsSync(join(ROOT, "src/data/createReportConfirmationPorts.ts"))).toBe(true);
    expect(read("src/data/d1ReportConfirmationAdapter.ts")).toContain(
      "class D1ReportConfirmationAdapter",
    );
    // The handler reads the D1 store when no DO sql handle is present.
    const reports = read("src/server/routes/handlers/reports.ts");
    expect(reports).toContain("reportConfirmationStore");
    expect(reports).toContain("pendingConfirmationToItem");
    expect(reports).toContain("runConfirmationToItem");
    // Creation writes D1-first (async) with the DO port only as fallback.
    const dispatch = read("src/supra/suprapub/adapters/reportDispatch.ts");
    expect(dispatch).toContain("async function createReportConfirmation(");
    expect(dispatch).toContain("reportConfirmationStore");
    expect(read("src/agents/orchestrator.ts")).toContain("createReportConfirmationAdapter");
  });

  it("no DO dependency — the screener path files make zero DO calls", () => {
    expectNoDoCalls(
      "src/server/routes/handlers/screenerResearch.ts",
      read("src/server/routes/handlers/screenerResearch.ts"),
    );
    expectNoDoCalls(
      "src/workflows/runStockScreenViaEngine.ts",
      read("src/workflows/runStockScreenViaEngine.ts"),
    );
    expectNoDoCalls(
      "src/agents/orchestrator/meshScreenDoor.ts",
      read("src/agents/orchestrator/meshScreenDoor.ts"),
    );
    expectNoDoCalls(
      "src/data/d1ReportConfirmationAdapter.ts",
      read("src/data/d1ReportConfirmationAdapter.ts"),
    );
    // The /api/jobs branches in privacy.ts (the file has allowlisted
    // DO uses elsewhere — scope the assertion to the new branches).
    const privacy = read("src/server/routes/privacy.ts");
    const jobsBlock = blockBetween(
      privacy,
      "// --- Async-job status (issue #7146, Gap 2) ---",
      "// --- Mesh trace read (issue #2000, Phase 5 slice 3) ---",
    );
    expectNoDoCalls("src/server/routes/privacy.ts (/api/jobs branches)", jobsBlock);
    // No ScreenerAgent DO reads in the /screener/latest read path:
    // the door read path itself makes zero DO calls.
    expectNoDoCalls(
      "src/supra/suprares/doors/screenerDoors.ts",
      read("src/supra/suprares/doors/screenerDoors.ts"),
    );
    expectNoDoCalls(
      "src/api/v2/routes/marketDataRoutes.ts",
      read("src/api/v2/routes/marketDataRoutes.ts"),
    );
    // The dead DO write for the scheduled last-runs list is gone.
    expect(stripComments(read("src/agents/orchestrator/scheduledCallbacks.ts"))).not.toContain(
      "screener:last_runs",
    );
  });

  it("config — the screener config lives in environment.config.json defaults.screener", () => {
    const config = JSON.parse(read("src/config/environment.config.json")) as {
      defaults?: { screener?: Record<string, unknown> };
    };
    const section = config.defaults?.screener;
    expect(section).toBeDefined();
    expect(Object.keys(section ?? {})).toEqual([
      "acquisition",
      "retry",
      "indicators",
      "grades",
      "yahoo",
      "universes",
    ]);
    const resolver = read("src/trading/screenerConfig.ts");
    expect(resolver).toContain("fileScreenerConfig");
    expect(resolver).toContain("defaults.screener");
    expect(resolver).toContain("mergeScreenerConfig");
    // The live consumers resolve through getScreenerConfig, not the literal.
    expect(stripComments(read("src/trading/factorGrades.ts"))).not.toContain(
      "DEFAULT_SCREENER_CONFIG",
    );
    expect(stripComments(read("src/services/screenerStageServices.ts"))).not.toContain(
      "DEFAULT_SCREENER_CONFIG",
    );
    // #5828: screener-agent.ts deleted with the DO; the doors
    // live home carries no literal config either.
    expect(existsSync(join(ROOT, "src/agents/screener-agent.ts"))).toBe(false);
    expect(
      stripComments(read("src/supra/suprares/doors/screenerDoors.ts")),
    ).not.toContain("DEFAULT_SCREENER_CONFIG");
  });

  it("Gap 5 — the scheduled leg runs on the one engine seam with a coverage-only gate", () => {
    const scheduled = read("src/services/scheduledTasks.ts");
    expect(scheduled).toContain("runStockScreenViaEngine");
    expect(scheduled).toContain("submitStockScreenViaEngine");
    expect(scheduled).toContain("Uncovered runs");
    // The scheduled stock screen kind exists with its callbacks.
    const kinds = read("src/services/scheduleKinds.ts");
    expect(kinds).toContain('kind: "stocks"');
    expect(kinds).toContain('"marketscreen"');
  });

  it("one fix — migration 0004 seeds the spine parents the ledger attribution stamps", () => {
    expect(existsSync(join(ROOT, "src/data/migrations/0004_spine_default_parents.sql"))).toBe(
      true,
    );
    const migration = read("src/data/migrations/0004_spine_default_parents.sql");
    expect(migration).not.toContain("INSERT INTO"); // #7654 DDL-only
    const seedRows = read("src/supra/suprareg/core/seedRows.ts");
    expect(seedRows).toContain('"primary"');
    expect(seedRows).toContain('"cfagent"');
    // The journal carries the new migration and the index maps it,
    // so the runner applies it to existing databases (appending to
    // 0001_seeds.sql would not re-apply — per-tag application).
    const journal = JSON.parse(read("src/data/migrations/meta/_journal.json")) as {
      entries: Array<{ tag: string }>;
    };
    expect(journal.entries.map((e) => e.tag)).toContain("0004_spine_default_parents");
    expect(read("src/data/migrations/index.deprecated.ts")).toContain("0004_spine_default_parents"); // S4 (#6118) renamed migrations/index.ts → index.deprecated.ts (gitops §22).
  });

  it("one fix — the engine terminal record is best-effort by contract, never fatal", () => {
    const engine = read("src/services/jobPipelineEngine.ts");
    // Both ledger-write call sites guard the record call and log
    // the failure with the run's ids (the #6028 stage-row contract).
    expect(engine).toContain("jobPipeline.run_record_write_failed");
    const terminalBlock = blockBetween(
      engine,
      "private async recordTerminal(",
      "private async buildContext(",
    );
    expect(terminalBlock).toContain("try {");
    expect(terminalBlock).toContain("await this.deps.runRecorder.recordRun(record);");
    expect(terminalBlock).toContain("jobPipeline.run_record_write_failed");
    const asyncBlock = blockBetween(
      engine,
      "async runAsyncUnit(",
      "async replayRun(",
    );
    expect(asyncBlock).toContain("try {");
    expect(asyncBlock).toContain("await this.deps.runRecorder.recordRun(record);");
    expect(asyncBlock).toContain("jobPipeline.run_record_write_failed");
    // The async-unit path defines no job: the one-stage-job-per-
    // capability shape stays withdrawn (#6554 F1).
    expect(stripComments(asyncBlock)).not.toContain("defineJob");
  });

  it("one fix — the canonical report insert upserts the owning users row first", () => {
    const adapter = read("src/data/d1AuditReportAdapter.ts");
    expect(adapter).toContain("insert(users)");
    expect(adapter).toContain("ownerInternalUserId");
    // The users row precedes the identity + report rows in the
    // batch that carries it (the FK parent lands before the child):
    // the users-first branch lists them in that order.
    const reportBlock = blockBetween(
      adapter,
      "async recordReport(",
      "async latestReport(",
    );
    const usersBranch = blockBetween(
      reportBlock,
      "if (row.userLogin && row.ownerInternalUserId)",
      "await this.db.batch([identityInsert, reportInsert])",
    );
    const usersAt = usersBranch.indexOf("insert(users)");
    const identityAt = usersBranch.indexOf("identityInsert");
    const reportsAt = usersBranch.indexOf("reportInsert");
    expect(usersAt).toBeGreaterThanOrEqual(0);
    expect(identityAt).toBeGreaterThanOrEqual(0);
    expect(reportsAt).toBeGreaterThanOrEqual(0);
    expect(usersAt).toBeLessThan(identityAt);
    expect(usersAt).toBeLessThan(reportsAt);
    // The writer resolves the internal id through the IAAA alias
    // lookup (never invented) and passes it on the fresh write.
    const service = read("src/services/scheduledReports.ts");
    expect(service).toContain("lookupInternalUserIdByLogin");
    expect(service).toContain("ownerInternalUserId");
    expect(read("src/data/auditReportPorts.ts")).toContain("ownerInternalUserId");
  });
});
