/**
 * Issue #624 (phase-2 P2-3.4) — heartbeat emission during long runs.
 *
 * Research: OrchestratorAgent.runResearchAndPublish heartbeats the
 * task every 2 minutes while dispatch is in flight (both the Think
 * turn and the fallback run are awaited there), cleared in a finally.
 * Screener: runScreen heartbeats its own task at phase checkpoints
 * and during the technicals phase via fetchTechnicalsBatch's onBatch
 * callback, throttled to one write per minute.
 *
 * Source-evidence tests, the repo idiom for Durable Object wiring
 * that vitest cannot instantiate. Ledger heartbeat semantics are
 * covered by the #577/#607/#615 suites.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

function read(rel: string): string {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

/** Slice from a marker to the next top-level method definition. */
function region(src: string, from: string, to = "\n  async "): string {
  const start = src.indexOf(from);
  expect(start, `expected to find: ${from}`).toBeGreaterThanOrEqual(0);
  const end = src.indexOf(to, start + from.length);
  return src.slice(start, end === -1 ? undefined : end);
}

const researchAgent = read("src/supra/suprares/core/researchExecutor.ts");
// #5828: ScreenerAgent DO deleted; the screener task lifecycle
// lives in the stage services (D1 ledger) + doors (list/sweep/prune).
const screenerStage = read("src/services/screenerStageServices.ts");
const screenerDoors = read("src/supra/suprares/doors/screenerDoors.ts");
const orchestrator = read("src/supra/supravia/adapters/orchestratorWorkerHost.ts");
// Issue #992 subset 2: the research-publish bodies moved to this module.
const researchPublish = read("src/supra/suprares/adapters/researchPublish.ts");
const platformHistory = read("src/trading/platformHistory.ts");

describe("task heartbeat wiring (#624)", () => {
  it("ResearchExecutor exposes heartbeatResearchTask delegating to the ledger", () => {
    const m = region(researchAgent, "async heartbeatResearchTask(");
    expect(m).toContain("taskLedger().heartbeat(");
  });

  it("the screener heartbeat endpoint is deleted with the DO; the D1 ledger lifecycle remains (#5828)", () => {
    expect(fs.existsSync(path.join(process.cwd(), "src/agents/screener-agent.ts"))).toBe(false);
    expect(screenerStage).not.toContain("heartbeatScreenerTask");
    expect(screenerDoors).not.toContain("heartbeatScreenerTask");
    // The task is created/claimed/started/completed on the D1
    // ledger in the stage services; doors list/sweep/prune it.
    expect(screenerStage).toContain("await ledger.create({");
    expect(screenerStage).toContain("await ledger.claim(state.taskId)");
    expect(screenerStage).toContain("await ledger.start(state.taskId)");
    expect(screenerStage).toContain("d1TaskLedger(env)?.complete(state.taskId, {");
    expect(screenerDoors).toContain("async listScreenerTasks(");
    expect(screenerDoors).toContain("async sweepStaleScreenerTasks(");
    expect(screenerDoors).toContain("async pruneExpiredScreenerTasks(");
  });

  it("research dispatch heartbeats on a 2-minute timer while in flight", () => {
    expect(orchestrator).toContain("RESEARCH_TASK_HEARTBEAT_MS = 120_000");
    const dispatch = region(researchPublish, "function runResearchAndPublish(");
    expect(dispatch).toContain("setInterval(");
    expect(dispatch).toContain("heartbeatResearchTask(");
  });

  it("the research heartbeat timer is always cleared (finally)", () => {
    const dispatch = region(researchPublish, "function runResearchAndPublish(");
    expect(dispatch).toContain("finally");
    expect(dispatch).toContain("clearInterval(");
    expect(dispatch.indexOf("setInterval(")).toBeLessThan(dispatch.indexOf("clearInterval("));
  });

  it("runScreen phase-checkpoint heartbeats are deleted with the DO (#5828)", () => {
    expect(screenerStage).not.toContain("SCREENER_HEARTBEAT_MIN_MS");
    expect(screenerStage).not.toContain("heartbeatScreenerTask(taskId)");
    expect(screenerStage).not.toContain("await beat()");
    expect(screenerDoors).not.toContain("SCREENER_HEARTBEAT_MIN_MS");
  });

  it("the technicals phase no longer reports progress into a heartbeat (#5828)", () => {
    // The gather stage calls fetchPlatformTechnicalsBatch with no
    // onBatch heartbeat callback; the callback seam itself
    // (platformHistory) is unchanged.
    const gather = region(screenerStage, "async screenGatherStage(", "\n    async screenAnalysisStage(");
    expect(gather).toContain("fetchPlatformTechnicalsBatch(");
    expect(gather).not.toContain("() => beat()");
    expect(gather).not.toContain("onBatch");
    const batch = region(platformHistory, "fetchPlatformTechnicalsBatch(");
    expect(batch).toContain("onBatch?:");
    expect(batch).toContain("await onBatch(");
  });
});
