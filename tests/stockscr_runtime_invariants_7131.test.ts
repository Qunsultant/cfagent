import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Runtime-invariant pin for issue #7131 (retire the three stockscr
 * implementations into one job on JobPipelineWorkflow).
 *
 * The invariants, all static (file-content) so they hold without a
 * live D1 or a running workflow:
 *   1. One implementation per capability: the bespoke screener host
 *      is retired by rename (never deleted, never re-added); the
 *      catalog carries exactly one `job:screener` definition; the
 *      SCREENER_WORKFLOW binding stays retired.
 *   2. Run records live in SupraRec D1 only: GET /api/screener/latest
 *      reads the D1 canonical rows (source "screener"), never the
 *      ScreenerAgent DO history; the engine seam reads its history
 *      back from the same D1 rows.
 *   3. Jobs run on SupraFlo R2 only: the one engine seam starts the
 *      screen through the workflow port (JobPipelineWorkflow), and
 *      the paid path resolves to the same engine.
 *   4. The seam gates through D1: the quota charge goes through the
 *      D1 quota port (the quota ledger's one home), never the DO
 *      agent; the DO in-flight probe is gone.
 *   5. Full deps, no `as never`: the Worker dispatchers pass typed
 *      deps for the screener + reports routes (the DO-bound members
 *      are optional on the handlers and guarded with coded 503s).
 *
 * A failure here names the invariant that regressed; fix the code,
 * never weaken the pin.
 */

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

/** The source block between a start marker and the next `if (path...` / `if (subPath...`. */
function blockBetween(src: string, startMarker: string, endMarker: string): string {
  const start = src.indexOf(startMarker);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = src.indexOf(endMarker, start + startMarker.length);
  return end === -1 ? src.slice(start) : src.slice(start, end);
}

/** Strip line + block comments so a prose mention of a pattern never counts as the pattern. */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1");
}

describe("stockscr runtime invariants (#7131)", () => {
  it("one implementation: the bespoke screener host is retired by rename, never re-added", () => {
    expect(existsSync(join(ROOT, "src/workflows/screenerWorkflow.ts"))).toBe(false);
    expect(existsSync(join(ROOT, "src/workflows/screenerWorkflow.deprecated.ts"))).toBe(true);
    const stub = read("src/workflows/screenerWorkflow.deprecated.ts");
    expect(stub).toContain("DEPRECATED");
    expect(stub).toContain("#7131");
    // The binding stays retired (#6836): no SCREENER_WORKFLOW binding.
    expect(read("wrangler.jsonc")).not.toContain("SCREENER_WORKFLOW");
    // Exactly one job:screener definition in the catalogue.
    const catalog = read("src/config/jobDefinitionCatalog.ts");
    expect(catalog.match(/id: "screener"/g)?.length ?? 0).toBe(1);
    // No live reference to the retired class anywhere in the seam or dispatch.
    expect(read("src/workflows/runStockScreenViaEngine.ts")).not.toContain("ScreenerScreenWorkflow");
    expect(read("src/workflows/screenDispatch.ts")).not.toContain("ScreenerScreenWorkflow");
  });

  it("run records live in SupraRec D1 only: /api/screener/latest reads D1, never the DO history", () => {
    // #7146: one read path — the SupraRes door over D1 canonical
    // rows, served with the StockHub contract; the duplicate
    // legacy handler is retired to archive/.
    const routes = read("src/api/v2/routes/marketDataRoutes.ts");
    expect(routes).toContain('path: "/api/screener/latest"');
    expect(routes).toContain("createScreenerDoors");
    expect(routes).toContain("historyLimit");
    const doors = read("src/supra/suprares/doors/screenerDoors.ts");
    expect(doors).toContain("listScheduledReports");
    expect(doors).toContain("childReportIds");
    const handler = read("src/server/routes/handlers/screenerResearch.ts");
    expect(handler).not.toContain("latestScreenerRunsFromD1");
    expect(handler).not.toContain('path.endsWith("/screener/latest")');
    // The seam reads its history back from the same D1 rows.
    const seam = read("src/workflows/runStockScreenViaEngine.ts");
    expect(seam).toContain("readScreenerRunHistoryFromD1");
    expect(seam).toContain("screenerRunResultFromReportBody");
  });

  it("the engine seam gates through D1 and never calls the DO agent", () => {
    const seam = read("src/workflows/runStockScreenViaEngine.ts");
    // Quota: the D1 port, the async gate, the run-id dedup contract.
    expect(seam).toContain("createD1QuotaPort");
    expect(seam).toContain("checkAndChargeUserRequestQuotaAsync");
    expect(seam).toContain("resolveUserRequestQuota");
    // No DO agent surface anywhere in the seam (comments stripped so a
    // prose mention of the retired probe never counts as a call).
    const seamCode = stripComments(seam);
    expect(seamCode).not.toContain("input.agent.");
    expect(seamCode).not.toContain(".isScreenRunning(");
    expect(seamCode).not.toContain("agent.chargeScreenQuota");
    // The D1 charge helper is the only charge path.
    expect(seam).toContain("chargeScreenQuotaFromD1");
    // The input type no longer carries an agent.
    expect(seam).not.toMatch(/agent:\s*ScreenEngineAgentGates/);
    // The run starts through the workflow port (JobPipelineWorkflow).
    expect(seam).toContain("createWorkflowPorts(env)");
  });

  it("jobs run on the one engine: the paid path resolves to JobPipelineWorkflow", () => {
    const dispatch = read("src/workflows/screenDispatch.ts");
    expect(dispatch).toContain("createJobPipelineWorkflowDeps");
    expect(dispatch).toContain("runJobPipelineWorkflowFlow");
    expect(read("src/services/paymentWorkflowSubmission.ts")).toContain("JobPipelineWorkflow");
  });

  it("full deps, no `as never`: the Worker dispatchers pass typed deps for the screener + reports routes", () => {
    const broker = read("src/server/routes/brokerScreenerWorkerApi.ts");
    const screenerBranch = stripComments(blockBetween(
      broker,
      'subPath === "/screener"',
      'subPath === "/market-data"',
    ));
    expect(screenerBranch).not.toContain("as never");
    expect(screenerBranch).toContain("handleScreenerResearchRoutes");
    const copilot = read("src/server/routes/copilotSchedulesWorkerApi.ts");
    const reportsBranch = stripComments(blockBetween(
      copilot,
      'subPath === "/reports"',
      'subPath === "/schedules"',
    ));
    expect(reportsBranch).not.toContain("as never");
    expect(reportsBranch).toContain("handleReportsRoutes");
    // The handlers' DO-bound deps are optional (mount-provided), so a
    // typed `{ env }` / `{ env, audit }` object satisfies the interface.
    expect(read("src/server/routes/handlers/screenerResearch.ts")).toContain(
      "getScreenerDoors?(userLogin?: string)",
    );
    expect(read("src/server/routes/handlers/reports.ts")).toContain(
      "getScreenerDoors?(userLogin?: string)",
    );
  });
});
