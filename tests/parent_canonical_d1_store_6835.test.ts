/**
 * Issue #6835 (convergence programme #6832, slice 2) — the
 * parent canonical recording writes through a D1 service seam
 * directly, never through the OrchestratorAgent door: an
 * R2-started run stays on R2 (owner rule, 2026-11-29).
 *
 * Pins:
 * - `storeParentScreenReportCanonical(env, input)` writes one
 *   D1 canonical row keyed generationId = jobId and adopts on
 *   re-write; an owner-less input is refused with null.
 * - The workflow host's deps builder wires `storeParentReport`
 *   to that service seam — no `recordWorkflowParentScreenReport`
 *   agent-door call remains in the workflow dispatch path.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MockD1Database } from "./mock-d1";
import { storeParentScreenReportCanonical } from "../src/services/parentScreenReportStore";
import {
  getCanonicalReport,
  listScheduledReports,
} from "../src/services/scheduledReports";
import type {
  ParentScreenReportInput,
  WorkflowCollation,
} from "../src/supra/supraflo/adapters/workflowPorts";

type D1Database = any;

function testCollation(): WorkflowCollation {
  return {
    jobId: "job-1",
    workflowId: "wf-job-1",
    lifecycle: "ReportGenerated",
    qualified: true,
    coverage: { considered: 20, evaluated: 18, ratio: 0.9 },
    shards: [
      {
        shardId: "TECH",
        status: "completed",
        totalScanned: 10,
        expectedCount: 10,
        stored: true,
        delivered: true,
      },
      {
        shardId: "HEALTH",
        status: "failed",
        totalScanned: 8,
        expectedCount: 10,
        error: "no quotes",
      },
    ],
    stageTransitions: [
      { stage: "feed", outcome: "completed", atMs: 1 },
      { stage: "deliver", outcome: "completed", atMs: 1 },
    ],
    lifecycleTransitions: [{ lifecycle: "ReportGenerated", atMs: 1 }],
    reportKeys: ["pdf-tech"],
    xlsxKeys: ["xlsx-tech"],
    csvKeys: [],
    storedShards: ["TECH"],
    deliveredShards: ["TECH"],
    childRunIds: ["screener:2026-10-26T12:00:00.000Z"],
    childReportIds: [],
  } as unknown as WorkflowCollation;
}

function input(overrides: Partial<ParentScreenReportInput> = {}): ParentScreenReportInput {
  return {
    jobId: "job-1",
    userLogin: "alice",
    trigger: "manual",
    goalScreen: false,
    collation: testCollation(),
    childRunIds: ["screener:2026-10-26T12:00:00.000Z"],
    childReportIds: [],
    createdAt: "2026-10-26T12:10:00.000Z",
    ...overrides,
  };
}

describe("storeParentScreenReportCanonical (#6835)", () => {
  it("writes one D1 row from env alone and adopts on re-write", async () => {
    const mock = new MockD1Database();
    const env = { AGENT_DB: mock as unknown as D1Database, IAAA_TENANT_ID: "tenant-6835" };
    const first = await storeParentScreenReportCanonical(env as never, input());
    expect(first).not.toBeNull();
    const rows = await listScheduledReports(env as never, { userLogin: "alice", limit: 50 });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.runId).toBe("job-1");
    const stored = await getCanonicalReport(env as never, first!.reportId);
    const body = JSON.parse(stored!.body as string);
    expect(body.parentJobId).toBe("job-1");
    expect(body.pdfKey).toBe("pdf-tech");
    const second = await storeParentScreenReportCanonical(env as never, input());
    expect(second!.reportId).toBe(first!.reportId);
    expect(await listScheduledReports(env as never, { userLogin: "alice", limit: 50 })).toHaveLength(1);
  });

  it("refuses an owner-less input with null, writing nothing", async () => {
    const mock = new MockD1Database();
    const env = { AGENT_DB: mock as unknown as D1Database, IAAA_TENANT_ID: "tenant-6835" };
    const out = await storeParentScreenReportCanonical(env as never, input({ userLogin: "" }));
    expect(out).toBeNull();
    expect(await listScheduledReports(env as never, { userLogin: "alice", limit: 50 })).toHaveLength(0);
  });

  it("workflow deps builder wires the D1 seam, not the Orchestrator door", () => {
    // #6836 retired ScreenerScreenWorkflow; the generic host's
    // screen tail (jobPipelineWorkflow.ts) is the wiring site now.
    const src = readFileSync("src/workflows/jobPipelineWorkflow.ts", "utf8");
    expect(src).toContain("storeParentScreenReportCanonical");
    expect(src).not.toContain("recordWorkflowParentScreenReport");
  });
});
