// @vitest-environment node
/**
 * Issue #7009 — harmonize dispatch-mode vocabularies (#3214 family).
 *
 * TDD red→green pins for the harmonize, NOT a delete:
 *  - the display vocabulary keeps every mode (record, display,
 *    async-job, saga) — autopilot/autonomous reconcile to the ONE
 *    name, "autopilot" (the record's name, #5028 ruling); the legacy
 *    stored value "autonomous" still reads as "autopilot", never
 *    dropped and never rendered under the old name;
 *  - PRECEDENCE: the Runs display reads the recorded trigger FIRST
 *    whenever one exists; the inference (reportTrigger's legacy
 *    fallbacks, the goalId inference, the origin regex) stays as
 *    FALLBACK ONLY for runs with no recorded trigger;
 *  - the record path renders a recorded "autopilot" instead of
 *    "unknown" / "Not recorded" (runFromReportDocument,
 *    runFromJobRunRecord, outcome-only runs, the Docs Run Type);
 *  - the async-job vocabulary reconciles the same way, and the
 *    queue→engine bridge passes "autopilot" through (it has an
 *    engine counterpart — JOB_RUN_TRIGGERS includes it) instead of
 *    dropping it to the manual default;
 *  - audit outcome (no new mode): goal firings reconcile to
 *    "autopilot"; external API calls stamp no dispatch identity, so
 *    "unknown" stays the honest rendering; no inbound-email dispatch
 *    path exists, so no mode is invented for one.
 */
import { describe, it, expect } from "vitest";
import {
  buildWorkflowRuns,
  runFromJobRunRecord,
  runFromReportDocument,
  summarizeWorkflowRuns,
  triggerLabel,
  type WorkflowRunJobRow,
  type WorkflowRunOutcomeRow,
} from "../src/supra/supraflo/core/workflowRuns";
import { buildJobRunRecord } from "../src/supra/supraflo/core/jobRunRecords";
import {
  resolveJobProvenance,
  asyncJobTriggerToRunTrigger,
  asyncJobTriggerFromStored,
} from "../src/supra/supraflo/index";
import type { AsyncJobSubmission, AsyncJobTrigger } from "../src/types";
import { documentRunType } from "../src/client/docsAndReports";

function job(overrides: Partial<WorkflowRunJobRow> & { job_id: string }): WorkflowRunJobRow {
  return {
    capability: "http.request",
    display_name: "Stock screen — NASDAQ100",
    status: "completed",
    created_at: "2026-11-17T12:00:00.000Z",
    completed_at: "2026-11-17T12:01:00.000Z",
    ...overrides,
  };
}

function outcome(overrides: Partial<WorkflowRunOutcomeRow> & { trigger: string }): WorkflowRunOutcomeRow {
  return {
    id: "workflow:orphan-run:shard-1",
    kind: "options",
    status: "completed",
    scanned: 10,
    matched: 2,
    origin: "options_scanner",
    createdAt: "2026-11-17T12:00:00.000Z",
    ...overrides,
  };
}

function reportDoc(trigger: string | null) {
  return runFromReportDocument({
    reportId: "rep-7009",
    runId: "run-7009-1",
    title: "Options analysis — autopilot",
    engineFamily: "options",
    documents: {
      reportId: "rep-7009",
      family: "options",
      pdfUrl: "/api/screening/options/report.pdf?key=o.pdf",
      pdfStatus: "generated",
      pdfError: null,
      xlsxUrl: null,
      xlsxStatus: null,
      xlsxError: null,
      csvUrl: null,
      csvStatus: null,
      csvError: null,
    },
    trigger,
    status: "completed",
    createdAt: "2026-11-17T12:00:00.000Z",
  });
}

function mcpSubmission(trigger: unknown): AsyncJobSubmission {
  return {
    capability: "mcp.tool",
    payload: { toolName: "t", arguments: {} },
    trigger,
  } as unknown as AsyncJobSubmission;
}

describe("dispatch-mode harmonize (#7009)", () => {
  it("a canonical report carrying autopilot renders autopilot, recorded", () => {
    const run = reportDoc("autopilot");
    expect(run.trigger).toBe("autopilot");
    expect(run.triggerDetail).toMatch(/Autopilot/);
    expect(run.triggerDetail).toMatch(/recorded on the canonical row/);
    expect(triggerLabel("autopilot")).toBe("Autopilot");
  });

  it("a canonical report carrying the legacy autonomous value renders autopilot", () => {
    const run = reportDoc("autonomous");
    expect(run.trigger).toBe("autopilot");
    expect(run.triggerDetail).toMatch(/Autopilot/);
  });

  it("a canonical report carrying webhook or agent renders that mode, not unknown", () => {
    expect(reportDoc("webhook").trigger).toBe("webhook");
    expect(reportDoc("agent").trigger).toBe("agent");
    expect(reportDoc("worker-cron").trigger).toBe("scheduled");
    expect(reportDoc("garbage-value").trigger).toBe("unknown");
  });

  it("an engine run record with an autopilot dispatch renders autopilot, recorded", () => {
    const record = buildJobRunRecord({
      system: "job-pipeline",
      jobId: "job-7009-1",
      operation: "job",
      started: "2026-11-17T12:00:00.000Z",
      finished: "2026-11-17T12:01:00.000Z",
      outcome: "success",
      triggeredBy: "autopilot",
    });
    const run = runFromJobRunRecord(record);
    expect(run.trigger).toBe("autopilot");
    expect(run.triggerDetail).toMatch(/Autopilot — recorded on the D1 run record/);
  });

  it("a stamped autopilot job wins over a payload that would infer scheduled", () => {
    const runs = buildWorkflowRuns({
      jobs: [
        job({
          job_id: "auto-1",
          trigger: "autopilot",
          triggered_by: "autopilot-loop",
          payload_json: JSON.stringify({ scheduleName: "sched-1" }),
        }),
      ],
      outcomes: [],
      transitions: [],
    });
    expect(runs).toHaveLength(1);
    expect(runs[0].trigger).toBe("autopilot");
    expect(runs[0].triggerDetail).toMatch(/Autopilot/);
    expect(runs[0].triggerDetail).toMatch(/recorded/);
  });

  it("a legacy stamped autonomous job renders autopilot, not the old name", () => {
    const runs = buildWorkflowRuns({
      jobs: [job({ job_id: "legacy-1", trigger: "autonomous" })],
      outcomes: [],
      transitions: [],
    });
    expect(runs[0].trigger).toBe("autopilot");
    expect(triggerLabel(runs[0].trigger)).toBe("Autopilot");
  });

  it("an unstamped goal job still infers autopilot with the goal named (fallback)", () => {
    const runs = buildWorkflowRuns({
      jobs: [
        job({
          job_id: "goal-job",
          payload_json: JSON.stringify({ goalId: "goal-42", capability: "nlq" }),
        }),
      ],
      outcomes: [],
      transitions: [],
    });
    expect(runs[0].trigger).toBe("autopilot");
    expect(runs[0].triggerDetail).toContain("goal-42");
  });

  it("an unstamped job with no evidence stays unknown (fallback never invents)", () => {
    const runs = buildWorkflowRuns({
      jobs: [job({ job_id: "plain", payload_json: JSON.stringify({ method: "POST" }) })],
      outcomes: [],
      transitions: [],
    });
    expect(runs[0].trigger).toBe("unknown");
    expect(runs[0].triggerDetail).toMatch(/Not recorded/);
  });

  it("an outcome-only autopilot run renders autopilot, not unknown", () => {
    const runs = buildWorkflowRuns({
      jobs: [],
      outcomes: [outcome({ trigger: "autopilot" })],
      transitions: [],
    });
    expect(runs).toHaveLength(1);
    expect(runs[0].trigger).toBe("autopilot");
  });

  it("an outcome-only legacy autonomous run renders autopilot", () => {
    const runs = buildWorkflowRuns({
      jobs: [],
      outcomes: [outcome({ trigger: "autonomous" })],
      transitions: [],
    });
    expect(runs[0].trigger).toBe("autopilot");
  });

  it("the by-trigger counts carry autopilot, never autonomous", () => {
    const runs = buildWorkflowRuns({
      jobs: [job({ job_id: "auto-1", trigger: "autopilot" })],
      outcomes: [],
      transitions: [],
    });
    const summary = summarizeWorkflowRuns(runs);
    expect(summary.byTrigger.autopilot).toBe(1);
    expect("autonomous" in summary.byTrigger).toBe(false);
  });

  it("the async-job vocabulary reconciles autonomous to autopilot", () => {
    expect(asyncJobTriggerFromStored("autonomous")).toBe("autopilot");
    expect(asyncJobTriggerFromStored("autopilot")).toBe("autopilot");
    expect(asyncJobTriggerFromStored("bogus")).toBeNull();
    const legacy = resolveJobProvenance(mcpSubmission("autonomous" as unknown as AsyncJobTrigger));
    expect(legacy.trigger).toBe("autopilot");
    const current = resolveJobProvenance(mcpSubmission("autopilot"));
    expect(current.trigger).toBe("autopilot");
  });

  it("the queue-to-engine bridge passes autopilot through (it has a counterpart)", () => {
    expect(asyncJobTriggerToRunTrigger("autopilot")).toBe("autopilot");
    expect(asyncJobTriggerToRunTrigger("scheduled")).toBe("scheduled");
    expect(asyncJobTriggerToRunTrigger("manual")).toBe("manual");
    expect(asyncJobTriggerToRunTrigger("webhook")).toBeUndefined();
    expect(asyncJobTriggerToRunTrigger("agent")).toBeUndefined();
    expect(asyncJobTriggerToRunTrigger(null)).toBeUndefined();
  });

  it("the Docs Run Type reads autopilot for an autopilot run", () => {
    expect(documentRunType({ trigger: "autopilot" })).toBe("autopilot");
    expect(documentRunType({ trigger: "autonomous" })).toBe("autopilot");
    expect(documentRunType({ trigger: "manual" })).toBe("manual");
  });
});
