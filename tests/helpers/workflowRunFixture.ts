/**
 * #8371 — WorkflowRun fixture builder for panel tests migrated off
 * the retired Schedules ledger. Mirrors the production
 * runFromJobRunRecord / runFromReportDocument output shape for the
 * fields WorkflowRunsPanel renders, without importing the core
 * mapper (its import chain is not panel-test-safe; existing panel
 * suites hand-build fixtures the same way, e.g.
 * tests/workflow_runs_panel.test.tsx). Type-only import.
 */
import type { WorkflowRun } from "../../src/supra/supraflo/core/workflowRuns";

type RecordLike = {
  jobId?: string;
  operation?: string;
  system?: string;
  started?: string;
  finished?: string;
  outcome?: string;
  trigger?: string;
  scheduleId?: string | null;
  asyncJobId?: string | null;
  workflowId?: string | null;
  descriptor?: string;
  error?: string;
  brokerId?: string | null;
  mode?: string | null;
  accountType?: string | null;
  accountId?: string | null;
  bindingScope?: string | null;
  bindingSource?: string | null;
};

const TRIGGERS = new Set([
  "manual", "scheduled", "triggered", "copilot", "autopilot",
  "webhook", "agent", "unknown",
]);

export function workflowRunFixture(
  record: RecordLike,
  overrides: Partial<WorkflowRun> = {},
): WorkflowRun {
  const jobId =
    typeof record.jobId === "string" &&
    record.jobId.trim() &&
    record.jobId !== "undefined" &&
    record.jobId !== "null"
      ? record.jobId
      : "";
  const failed =
    record.outcome === "failure" ||
    (record.outcome === "success" && Boolean(record.error?.trim()));
  const status = failed
    ? "failed"
    : record.outcome === "skipped"
      ? "skipped"
      : "completed";
  const trigger = TRIGGERS.has(record.trigger ?? "")
    ? (record.trigger as WorkflowRun["trigger"])
    : "unknown";
  const startedAt = record.started ?? "2026-11-05T10:00:00.000Z";
  return {
    id: `${jobId || "run"}:${startedAt}`,
    runId: `${jobId || "run"}:${startedAt}`,
    workflow: "Job workflow",
    family: "other",
    title: `Job ${jobId}`,
    source: "job-outcome",
    trigger,
    triggerDetail:
      trigger === "unknown"
        ? "Not recorded by the source"
        : `${trigger} — recorded on the D1 run record`,
    triggeredBy: null,
    status,
    lifecycle: "done",
    schedule: null,
    ...(jobId ? { engineJobId: jobId } : {}),
    ...(record.scheduleId ? { scheduleId: record.scheduleId } : {}),
    ledgerOperation: record.operation ?? null,
    ledgerSystem: record.system ?? null,
    ledgerSummary: failed
      ? record.error ?? "failed"
      : record.descriptor ?? null,
    ...(record.asyncJobId ? { asyncJobId: record.asyncJobId } : {}),
    ...(record.workflowId ? { workflowId: record.workflowId } : {}),
    ...(record.brokerId ? { brokerId: record.brokerId } : {}),
    ...(record.mode ? { mode: record.mode as WorkflowRun["mode"] } : {}),
    ...(record.accountType ? { accountType: record.accountType } : {}),
    ...(record.accountId ? { accountId: record.accountId } : {}),
    ...(record.bindingScope ? { bindingScope: record.bindingScope } : {}),
    ...(record.bindingSource ? { bindingSource: record.bindingSource } : {}),
    startedAt,
    finishedAt: record.finished ?? startedAt,
    durationMs: 60000,
    stageCount: 0,
    completedStages: 0,
    failedStages: 0,
    stages: [],
    inputs: {},
    outputs: { status },
    artifacts: [],
    deliveryStates: {},
    error: failed ? record.error ?? null : null,
    documents: null,
    fanoutCapReason: null,
    resumedSkippedUnits: [],
    ...overrides,
  } as WorkflowRun;
}

export function workflowReportFixture(doc: {
  id: string;
  runId: string;
  title: string;
  createdAt: string;
  reportUrl: string | null;
  xlsxUrl: string | null;
  csvUrl: string | null;
  pdfStatus: string | null;
  pdfError: string | null;
  xlsxStatus: string | null;
  xlsxError: string | null;
  csvStatus: string | null;
  csvError: string | null;
}): WorkflowRun {
  return workflowRunFixture(
    { jobId: doc.runId, started: doc.createdAt, finished: doc.createdAt, outcome: "success", trigger: "manual" },
    {
      id: doc.runId,
      runId: doc.runId,
      title: doc.title,
      family: "stock",
      source: "report",
      documents: {
        family: "stock",
        pdfUrl: doc.reportUrl,
        pdfStatus: doc.pdfStatus,
        pdfError: doc.pdfError,
        xlsxUrl: doc.xlsxUrl,
        xlsxStatus: doc.xlsxStatus,
        xlsxError: doc.xlsxError,
        csvUrl: doc.csvUrl,
        csvStatus: doc.csvStatus,
        csvError: doc.csvError,
      },
    } as Partial<WorkflowRun>,
  );
}
