// @vitest-environment jsdom
/**
 * Issue #6760 — the Workflow Runs detail for an engine-backed stock
 * parent: not "Report record only", no "No engine checkpoint" claim,
 * per-stage checkpoint entries expand to the #6763 record
 * (inputs/outputs/counts/refs/errorCode), and the D1->R2 linkage
 * (canonical row, storage pointer, format/capture refs, and which
 * checkpoint entry points at each object) is visible.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { RunDetail } from "../src/client/WorkflowRunsPanel";
import type { JobStageView } from "../src/supra/supraflo/core/jobPipelineEngine";
import { stagesFromEngineViews, type WorkflowRun } from "../src/supra/supraflo/core/workflowRuns";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root | null = null;

const RUN_ID = "run-6760-engine";
const JOB_ID = "screener:manual:NASDAQ100:2026-11-28T19:30:34.235Z";

function views(): JobStageView[] {
  return [
    {
      stageId: "job:feed",
      nodePath: "feed",
      kind: "feed",
      executionMode: null,
      startedAt: "2026-11-28T19:30:34.235Z",
      endedAt: "2026-11-28T19:30:40.235Z",
      durationMs: 5000,
      resultRef: "feed rows",
      checkpointRunId: RUN_ID,
      checkpointKind: "original",
      units: [
        {
          unitId: RUN_ID,
          status: "completed",
          attempt: 1,
          startedAt: "2026-11-28T19:30:34.235Z",
          endedAt: "2026-11-28T19:30:40.235Z",
          resultRef: "feed rows",
          outputRef: `${JOB_ID}/${RUN_ID}/job:feed/stage-output`,
          counts: { requested: 101, received: 101 },
          refs: { captureIds: [`capture:${RUN_ID}:feed`], artifactIds: [`${JOB_ID}/${RUN_ID}/job:feed/stage-output`] },
        },
      ],
    },
    {
      stageId: "job:analyze",
      nodePath: "analyze",
      kind: "analyze",
      executionMode: null,
      startedAt: "2026-11-28T19:30:40.235Z",
      endedAt: "2026-11-28T19:30:45.235Z",
      durationMs: 5000,
      resultRef: "analyze ranked",
      checkpointRunId: RUN_ID,
      checkpointKind: "original",
      units: [
        {
          unitId: RUN_ID,
          status: "completed",
          attempt: 1,
          startedAt: "2026-11-28T19:30:40.235Z",
          endedAt: "2026-11-28T19:30:45.235Z",
          resultRef: "analyze ranked",
          inputRef: `${JOB_ID}/${RUN_ID}/job:feed/stage-output`,
          outputRef: `${JOB_ID}/${RUN_ID}/job:analyze/stage-output`,
          counts: { totalScanned: 101, ranked: 25, screenedOut: 76, outputRows: 101 },
          refs: { artifactIds: [`${JOB_ID}/${RUN_ID}/job:analyze/stage-output`] },
        },
      ],
    },
    {
      stageId: "job:generate",
      nodePath: "generate",
      kind: "generate",
      executionMode: null,
      startedAt: "2026-11-28T19:30:45.235Z",
      endedAt: "2026-11-28T19:30:50.235Z",
      durationMs: 5000,
      resultRef: "generate report",
      checkpointRunId: RUN_ID,
      checkpointKind: "original",
      units: [
        {
          unitId: RUN_ID,
          status: "completed",
          attempt: 1,
          startedAt: "2026-11-28T19:30:45.235Z",
          endedAt: "2026-11-28T19:30:50.235Z",
          resultRef: "generate report",
          inputRef: `${JOB_ID}/${RUN_ID}/job:analyze/stage-output`,
          outputRef: `${JOB_ID}/${RUN_ID}/job:generate/stage-output`,
          refs: {
            reportId: "rep-6760",
            bodyR2Key: "reports/parent/body.json",
            formatKeys: { pdf: "reports/parent/report.pdf" },
            artifactIds: [`${JOB_ID}/${RUN_ID}/job:generate/stage-output`],
          },
        },
      ],
    },
  ] as JobStageView[];
}

function run(): WorkflowRun {
  const stages = stagesFromEngineViews(views(), JOB_ID);
  return {
    id: JOB_ID,
    runId: JOB_ID,
    workflow: "Stock screen",
    family: "stock",
    title: "NASDAQ100 stock screen",
    source: "report",
    trigger: "manual",
    triggerDetail: "Manual — recorded on the canonical row",
    triggeredBy: "owner",
    status: "completed",
    startedAt: "2026-11-28T19:30:34.235Z",
    finishedAt: "2026-11-28T19:30:50.235Z",
    durationMs: 16000,
    stageCount: stages.length,
    completedStages: stages.length,
    failedStages: 0,
    stages,
    inputs: { engineJobId: JOB_ID },
    outputs: { status: "completed" },
    artifacts: [],
    deliveryStates: {},
    error: null,
    documents: {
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
    },
    workflowId: RUN_ID,
    engineJobId: JOB_ID,
    fanoutCapReason: null,
    resumedSkippedUnits: [],
  } as WorkflowRun;
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ error: "not in test" }), { status: 404 })),
  );
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  container.remove();
  root = null;
  vi.unstubAllGlobals();
});

describe("#6760 — engine-backed parent detail", () => {
  it("is not Report record only and shows the checkpoint record + D1->R2 linkage", async () => {
    root = createRoot(container);
    await act(async () => {
      root!.render(<RunDetail run={run()} />);
    });
    await act(async () => {
      await Promise.resolve();
    });
    const text = container.textContent ?? "";
    expect(text).not.toContain("Report record only");
    expect(text).toContain("Unified run record");
    expect(text).not.toContain("No engine checkpoint was recorded");
    // Checkpoint identity + #6763 fields expand per stage.
    expect(text).toContain(RUN_ID);
    expect(text).toContain("job:analyze");
    expect(text).toContain("ranked");
    expect(text).toContain("25");
    expect(text).toContain("stage-output");
    expect(text).toContain(`capture:${RUN_ID}:feed`);
    // Per-stage inputs & outputs render (completed stages are not blank).
    expect(text).toContain("Per-stage inputs & outputs");
    // D1->R2 linkage: canonical row, storage pointer, format key.
    expect(text).toContain("rep-6760");
    expect(text).toContain("reports/parent/body.json");
    expect(text).toContain("reports/parent/report.pdf");
  });
});
