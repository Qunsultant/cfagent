// @vitest-environment node
/**
 * Issue #6760 — the stock parent run detail projects the engine stage
 * view + D1 checkpoint instead of rendering "Report record only" from
 * synthesized canonical-body stages.
 *
 * Pins:
 *  - a report-backed parent whose engine checkpoint exists renders
 *    engine-checkpoint stages (minted `job:<nodePath>` identity,
 *    checkpoint runId/stageId/unitId, #6763 inputs/outputs/counts/refs);
 *  - completed stages never carry blank outputs; analysis shows its
 *    ranked/screened counts and output ref;
 *  - the canonical row stays the Docs row (documents retained, D1->R2
 *    storage pointer carried) and joins to the engine run record
 *    (workflowId/engineJobId) instead of replacing it;
 *  - identity is enforced: another run's checkpoint is never projected;
 *  - the projection is the common layer: a non-stock engine family
 *    (options) conforms the same way.
 */
import { describe, expect, it } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
  projectStageViews,
  type JobStageView,
} from "../src/supra/supraflo/core/jobPipelineEngine";
import { JobStepRegistry } from "../src/supra/supraflo/core/jobPipelineSteps";
import {
  buildWorkflowRunsPage,
  runFromReportDocument,
  stagesFromEngineViews,
  type WorkflowRunDocuments,
} from "../src/supra/supraflo/core/workflowRuns";
import { handleWorkflowRunsRoutes, reportDocumentsFromCanonicalHit } from "../src/server/routes/handlers/workflowRuns";
import type { ScheduledReportHit } from "../src/services/scheduledReports";
import { DatabaseSync } from "node:sqlite";
import { MockSqlStorage } from "./mock-sql";
import { buildJobRunRecord } from "../src/supra/supraflo/core/jobRunRecords";
import { d1JobRunRecordId } from "../src/supra/supraflo/core/jobRunRecordReads";
import { createRunLedgerAdapter, ensureRunLedgerTables } from "../src/data/createRunLedgerPorts";
import {
  createD1AuditReportDb,
  D1AuditReportAdapter,
  ensureAuditReportSchema,
} from "../src/data/d1AuditReportAdapter";
import type { JobStagesRead } from "../src/supra/supraflo/core/jobPipelineEngine";

const T0 = Date.parse("2026-11-28T19:30:34.235Z");

function tickingClock(startMs: number) {
  let current = startMs;
  return () => {
    const at = new Date(current);
    current += 1000;
    return at;
  };
}

function recordingRegistry(): JobStepRegistry {
  const registry = new JobStepRegistry();
  registry.register("feed.step", async (ctx) => ({
    output: { rows: [1, 2, 3] },
    descriptor: "feed rows",
    counts: { requested: 101, received: 101, failed: 0 },
    refs: { captureIds: [`capture:${ctx.runId}:feed`] },
  }));
  registry.register("analyze.step", async () => ({
    output: { ranked: [1, 2], screenedOut: [3] },
    descriptor: "analyze ranked",
    counts: { totalScanned: 101, ranked: 25, screenedOut: 76, outputRows: 101 },
  }));
  registry.register("generate.step", async (ctx) => ({
    output: { report: true },
    descriptor: "generate report",
    refs: {
      reportId: `report:${ctx.runId}`,
      bodyR2Key: `reports/${ctx.runId}/body.json`,
      formatKeys: { pdf: `reports/${ctx.runId}/report.pdf` },
    },
  }));
  registry.register("plain.step", async (ctx) => ({ output: ctx.input ?? { ok: true } }));
  return registry;
}

function chain(jobId: string) {
  const kinds: Array<{ kind: string; step: string }> = [
    { kind: "feed", step: "feed.step" },
    { kind: "analyze", step: "analyze.step" },
    { kind: "generate", step: "generate.step" },
    { kind: "deliver", step: "plain.step" },
  ];
  let node: Record<string, unknown> | undefined;
  for (let i = kinds.length - 1; i >= 0; i -= 1) {
    node = {
      kind: kinds[i].kind,
      steps: [{ step: kinds[i].step }],
      ...(node ? { children: [node] } : {}),
    };
  }
  return { jobId, name: `Job ${jobId}`, root: node };
}

async function engineViews(jobId: string): Promise<{ views: JobStageView[]; runId: string }> {
  const stores = createInMemoryJobPipelineStores();
  const runStore = new InMemoryJobRunRecordStore();
  const control = new JobPipelineControl({
    stores,
    runRecorder: jobRunRecorderFromStore(runStore),
    publisher: null,
    steps: recordingRegistry(),
    now: tickingClock(T0),
  });
  const config = chain(jobId);
  await control.defineJob(config);
  const dispatch = await control.runJob(jobId, { trigger: "manual" });
  const outcome = dispatch.completion ? await dispatch.completion : null;
  expect(outcome?.state).toBe("completed");
  const view = await control.getJob(jobId);
  const instance = await stores.instances.getInstance(jobId);
  const views = projectStageViews(view.definition, instance);
  const runId = instance?.stageCheckpoint?.runId ?? "";
  expect(runId).toBeTruthy();
  return { views, runId };
}

const STOCK_JOB_ID = "screener:manual:NASDAQ100:2026-11-28T19:30:34.235Z";

function documents(over: Partial<WorkflowRunDocuments> = {}): WorkflowRunDocuments {
  return {
    reportId: "rep-6760",
    family: "stock",
    pdfUrl: "/api/reports/report.pdf?key=reports%2Fparent%2Freport.pdf",
    pdfStatus: "generated",
    pdfError: null,
    xlsxUrl: null,
    xlsxStatus: null,
    xlsxError: null,
    csvUrl: null,
    csvStatus: null,
    csvError: null,
    bodyR2Key: "reports/parent/body.json",
    ...over,
  } as WorkflowRunDocuments;
}

function reportPage(input: {
  jobId: string;
  views: JobStageView[];
  workflowId: string | null;
  family?: "stock" | "options";
  source?: string;
}) {
  return buildWorkflowRunsPage({
    jobs: [],
    outcomes: [],
    transitions: [],
    engineStages: new Map([[input.jobId, input.views]]),
    reportDocs: [
      {
        documents: documents({ family: input.family ?? "stock" }),
        matchKeys: [input.jobId],
        stages: [
          { stage: "feed", status: "completed" },
          { stage: "analysis", status: "completed" },
        ],
        summary: {
          runId: input.jobId,
          title: "NASDAQ100 stock screen",
          source: input.source ?? "screener",
          trigger: "manual",
          status: "completed",
          userLogin: "owner",
          createdAt: "2026-11-28T19:30:34.235Z",
        },
        engineJobId: input.jobId,
        workflowId: input.workflowId,
      } as never,
    ],
  });
}

describe("#6760 engine stage view on the report-backed parent", () => {
  it("stock parent: projects engine stages with checkpoint identity and non-blank outputs", async () => {
    const { views, runId } = await engineViews(STOCK_JOB_ID);
    const page = reportPage({ jobId: STOCK_JOB_ID, views, workflowId: runId });
    const run = page.runs.find((r) => r.runId === STOCK_JOB_ID);
    expect(run).toBeTruthy();
    // The canonical row stays the Docs row and joins to the engine record.
    expect(run!.documents?.reportId).toBe("rep-6760");
    expect((run!.documents as WorkflowRunDocuments).bodyR2Key).toBe("reports/parent/body.json");
    expect(run!.workflowId).toBe(runId);
    expect(run!.engineJobId).toBe(STOCK_JOB_ID);
    // Every stage is the engine's, minted identity only.
    expect(run!.stages.length).toBe(views.length);
    for (const stage of run!.stages) {
      expect(stage.recordedBy).toBe("engine-checkpoint");
      expect(stage.key.startsWith("job:")).toBe(true);
      expect(stage.checkpoint?.runId).toBe(runId);
      expect(stage.checkpoint?.stageId).toBe(stage.key);
      expect(stage.checkpoint!.units.length).toBeGreaterThan(0);
      if (stage.status === "completed") {
        expect(stage.output, `${stage.stage} output`).not.toBeNull();
        expect(JSON.stringify(stage.output)).not.toBe("{}");
      }
    }
    // Analysis shows ranked/screened counts + its output ref.
    const analysis = run!.stages.find((s) => s.stage === "analyze");
    expect(analysis).toBeTruthy();
    expect(JSON.stringify(analysis!.output)).toContain("ranked");
    expect(analysis!.checkpoint!.units[0].counts).toMatchObject({ ranked: 25, screenedOut: 76 });
    expect(analysis!.checkpoint!.units[0].outputRef).toBeTruthy();
    // Run-level inputs/outputs are the engine's record, not {} / {status}.
    expect(run!.inputs).not.toEqual({});
    expect(run!.outputs).not.toEqual({ status: "completed" });
  });

  it("non-stock family (options): the same common projection conforms", async () => {
    const jobId = "options:manual:6760";
    const { views, runId } = await engineViews(jobId);
    const page = reportPage({ jobId, views, workflowId: runId, family: "options", source: "options_scanner" });
    const run = page.runs.find((r) => r.runId === jobId);
    expect(run).toBeTruthy();
    expect(run!.stages.every((s) => s.recordedBy === "engine-checkpoint")).toBe(true);
    expect(run!.stages.every((s) => s.checkpoint?.runId === runId)).toBe(true);
    expect(run!.stages.filter((s) => s.status === "completed").every((s) => s.output !== null)).toBe(true);
  });

  it("identity: another run's checkpoint is never projected onto the parent", async () => {
    const { views } = await engineViews(STOCK_JOB_ID);
    const page = reportPage({ jobId: STOCK_JOB_ID, views, workflowId: "run-OTHER" });
    const run = page.runs.find((r) => r.runId === STOCK_JOB_ID);
    expect(run).toBeTruthy();
    expect(run!.stages.some((s) => s.checkpoint)).toBe(false);
    expect(run!.stages.every((s) => s.recordedBy === "unified-record")).toBe(true);
  });

  it("stagesFromEngineViews: completed stages carry outputs from their checkpoint units", async () => {
    const { views, runId } = await engineViews(STOCK_JOB_ID);
    const rows = stagesFromEngineViews(views, STOCK_JOB_ID);
    for (const row of rows) {
      expect(row.checkpoint?.stageId).toBe(row.key);
      expect(row.checkpoint?.runId).toBe(runId);
      if (row.status === "completed") expect(row.output).not.toBeNull();
    }
    const feed = rows.find((r) => r.stage === "feed");
    expect(JSON.stringify(feed!.output)).toContain("capture:");
    const analyze = rows.find((r) => r.stage === "analyze");
    expect(JSON.stringify(analyze!.input)).toContain("stage-output");
  });

  it("runFromReportDocument: engine stages replace the {} / {status} placeholders", async () => {
    const { views, runId } = await engineViews(STOCK_JOB_ID);
    const run = runFromReportDocument({
      reportId: "rep-6760",
      runId: STOCK_JOB_ID,
      title: "NASDAQ100 stock screen",
      engineFamily: "stock",
      documents: documents(),
      trigger: "manual",
      status: "completed",
      createdAt: "2026-11-28T19:30:34.235Z",
      engineStages: views,
      engineJobId: STOCK_JOB_ID,
      workflowId: runId,
    } as never);
    expect(run.stages.every((s) => s.recordedBy === "engine-checkpoint")).toBe(true);
    expect(run.inputs).not.toEqual({});
    expect(run.outputs).not.toEqual({ status: "completed" });
    expect(run.workflowId).toBe(runId);
  });

  it("reportDocumentsFromCanonicalHit: the D1 storage pointer rides the documents", () => {
    const hit: ScheduledReportHit = {
      id: "rep-6760",
      runId: STOCK_JOB_ID,
      title: "NASDAQ100 stock screen",
      source: "screener",
      summary: "summary",
      body: JSON.stringify({ pdfKey: "reports/parent/report.pdf", pdfStatus: "generated" }),
      createdAt: "2026-11-28T19:30:34.235Z",
      bodyR2Key: "reports/parent/body.json",
      fanoutOutcome: null,
    };
    const out = reportDocumentsFromCanonicalHit(hit);
    expect(out).not.toBeNull();
    expect((out!.documents as WorkflowRunDocuments).bodyR2Key).toBe("reports/parent/body.json");
  });
});

/** Minimal D1Database stand-in over node:sqlite (the #2786 suite's double). */
class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor() {
    initTestD1Sqlite(this.sqlite);
  }
  prepare(sql: string) {
    const db = this.sqlite;
    return {
      bind(...params: unknown[]) {
        return {
          async run() {
            const info = db.prepare(sql).run(...(params as any[]));
            return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid }, results: [] };
          },
          async all() {
            return { results: db.prepare(sql).all(...(params as any[])) };
          },
          async first() {
            return db.prepare(sql).get(...(params as any[])) ?? null;
          },
          async raw() {
            return db.prepare(sql).all(...(params as any[])).map((row: any) => Object.values(row));
          },
        };
      },
    };
  }
  async batch(statements: any[]) {
    const results: any[] = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const stmt of statements) results.push(await stmt.run());
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
}

describe("#6760 route linkage: the absorbed engine record joins its canonical row", () => {
  it("reads the parent checkpoint and projects it onto the report run (one run, one row)", async () => {
    const { views, runId } = await engineViews(STOCK_JOB_ID);
    const record = buildJobRunRecord({
      system: "job-pipeline",
      jobId: STOCK_JOB_ID,
      operation: "stock-screen",
      started: "2026-11-28T19:30:34.235Z",
      finished: "2026-11-28T19:30:50.235Z",
      outcome: "success",
      triggeredBy: "manual",
      workflowId: runId,
      asyncJobId: STOCK_JOB_ID,
    });
    const mock = new MockD1Database();
    const env = { AGENT_DB: mock as never, IAAA_TENANT_ID: "primary" };
    const ledger = createRunLedgerAdapter(env)!;
    await ensureRunLedgerTables(ledger);
    const auditDb = createD1AuditReportDb(mock as never);
    await ensureAuditReportSchema(auditDb);
    const audit = new D1AuditReportAdapter(auditDb);
    const createdAtMs = Date.parse("2026-11-28T19:30:34.235Z");
    await audit.recordReport({
      tenantId: "primary",
      workspaceId: "primary",
      reportId: "rep-6760-route",
      runId: STOCK_JOB_ID,
      generationId: STOCK_JOB_ID,
      title: "NASDAQ100 stock screen",
      source: "screener",
      summary: "summary",
      body: JSON.stringify({
        pdfKey: "reports/parent/report.pdf",
        pdfStatus: "generated",
        stages: [
          { stage: "analysis", status: "completed", evidence: { rankedCount: 25, screenedOutCount: 76 } },
        ],
      }),
      createdAtMs,
      updatedAtMs: createdAtMs,
      version: 1,
      provenanceWriter: "test-d1-seed",
      provenanceSourceDo: "test",
      provenanceSourceVersion: "1",
      linkedJobRunId: d1JobRunRecordId(record),
      userLogin: "analyst",
      bodyR2Key: "reports/parent/body.json",
    });

    const requested: string[] = [];
    const sql = new MockSqlStorage();
    const res = await handleWorkflowRunsRoutes(undefined, undefined, {
        ensureTables: () => sql,
        userLogin: "analyst",
        env,
        scheduleReader: async () => [],
        scanRunReader: async () => [],
        jobRunRecordReader: async () => [record],
        jobStageReader: async (ids: string[]) => {
          requested.push(...ids);
          return new Map<string, JobStagesRead>([
            [STOCK_JOB_ID, { stages: views, checkpointRunId: runId, checkpointKind: "original" }],
          ]);
        },
      }, new Request("https://agent.internal/workflow-runs?limit=50", { method: "GET" }), new URL("https://agent.internal/workflow-runs?limit=50"), "/workflow-runs", "session-1");
    expect(res).not.toBeNull();
    const body = (await res!.json()) as any;
    // The parent's engine job id was read even though its D1 record
    // was absorbed into the canonical row.
    expect(requested).toContain(STOCK_JOB_ID);
    const matches = body.runs.filter((r: any) => r.runId === STOCK_JOB_ID);
    expect(matches).toHaveLength(1);
    const run = matches[0];
    expect(run.documents?.reportId).toBe("rep-6760-route");
    expect(run.documents?.bodyR2Key).toBe("reports/parent/body.json");
    expect(run.workflowId).toBe(runId);
    expect(run.stages.length).toBeGreaterThan(0);
    expect(run.stages.every((s: any) => s.recordedBy === "engine-checkpoint")).toBe(true);
    expect(run.stages.every((s: any) => s.checkpoint?.runId === runId)).toBe(true);
    const analysis = run.stages.find((s: any) => s.stage === "analyze");
    expect(analysis?.checkpoint?.units[0]?.counts).toMatchObject({ ranked: 25, screenedOut: 76 });
    expect(analysis?.output).not.toBeNull();
  });
});
