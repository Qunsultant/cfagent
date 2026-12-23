/** @vitest-environment jsdom */
/**
 * Issue #6926 — the one ledger (WorkflowRunsPanel, #7523) shows a
 * job's LATEST run first, with its real outcome.
 *
 * The retired Schedules run ledger showed the two FAILED feed jobs as
 * "success": its per-job collapse kept the OLDEST run instead of the
 * latest. The one ledger lists one row per run, newest first, so the
 * latest run's failure leads and the stale success cannot mask it;
 * a contradictory success+error record still reads as failure on the
 * ledger merge/normalize path.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import { WorkflowRunsPanel, mergeLedgerRuns } from "../src/client/WorkflowRunsPanel";
import type { JobRunRecord } from "../src/services/jobRunRecords";

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  vi.stubGlobal("fetch", vi.fn());
  window.history.replaceState({}, "", "/?tab=schedules&view=runs");
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  vi.unstubAllGlobals();
});

async function render(element: React.ReactElement): Promise<void> {
  await act(async () => {
    root = createRoot(container!);
    root.render(element);
  });
}

function ledgerStub(rows: readonly unknown[]): void {
  (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(
    async (input: unknown) => {
      const url = String(input);
      if (url.includes("/api/workflow-runs")) {
        return new Response(JSON.stringify({ runs: rows }), { status: 200 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    },
  );
}

function bodyText(): string {
  return (container!.textContent ?? "").replace(/\s+/g, " ");
}

function workflowRun(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "run-1",
    runId: "run-1",
    workflow: "Workflow",
    family: "stock",
    title: "Run",
    source: "job-outcome",
    trigger: "manual",
    triggerDetail: "Manual",
    triggeredBy: null,
    status: "completed",
    startedAt: "2026-11-12T10:00:00.000Z",
    finishedAt: "2026-11-12T10:01:00.000Z",
    durationMs: 60000,
    stageCount: 0,
    completedStages: 0,
    failedStages: 0,
    stages: [],
    inputs: {},
    outputs: {},
    artifacts: [],
    deliveryStates: {},
    error: null,
    fanoutCapReason: null,
    resumedSkippedUnits: [],
    ...over,
  };
}

const OLD_SUCCESS = workflowRun({
  id: "etrade-quotes-old",
  runId: "etrade-quotes-old",
  engineJobId: "etrade-quotes",
  family: "feed",
  title: "Feed run",
  status: "completed",
  startedAt: "2026-11-20T10:00:00.000Z",
  finishedAt: "2026-11-20T10:00:30.000Z",
  ledgerSummary: "Captured 101 quotes",
});

const NEW_FAILURE = workflowRun({
  id: "etrade-quotes-new",
  runId: "etrade-quotes-new",
  engineJobId: "etrade-quotes",
  family: "feed",
  title: "Feed run",
  status: "failed",
  startedAt: "2026-11-30T11:19:00.000Z",
  finishedAt: "2026-11-30T11:19:30.000Z",
  error: "FEED_FETCH_FAILED: 101 requested, 0 received",
});

describe("run ledger newest row per job (#6926)", () => {
  it("shows the latest run's failure first, not the oldest run's success", async () => {
    // Oldest-first from the server: the panel's newest-first sort must
    // still lead with the latest run.
    ledgerStub([OLD_SUCCESS, NEW_FAILURE]);
    await render(<WorkflowRunsPanel />);
    await settle();
    await settle();
    const text = bodyText();
    expect(text).toContain("FEED_FETCH_FAILED: 101 requested, 0 received");
    expect(text).toContain("Failed");
    // The latest run leads: its failure precedes the stale success row.
    expect(text.indexOf("FEED_FETCH_FAILED")).toBeLessThan(
      text.indexOf("Captured 101 quotes"),
    );
  });

  it("a success row carrying a failure error reads as failure", () => {
    // The contradictory record itself (success + error) is corrected on
    // the ledger merge/normalize read: failure, never stored success.
    const merged = mergeLedgerRuns(
      [
        {
          system: "orchestrator-schedule",
          jobId: "etrade-quotes",
          operation: "feed",
          started: "2026-11-30T11:19:00.000Z",
          finished: "2026-11-30T11:19:30.000Z",
          outcome: "success",
          triggeredBy: "manual",
          trigger: "manual",
          scheduleId: null,
          asyncJobId: null,
          workflowId: null,
          error: "FEED_FETCH_FAILED: 101 requested, 0 received",
        } as JobRunRecord,
      ],
      [],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].outcome).toBe("failure");
    expect(merged[0].error).toContain("FEED_FETCH_FAILED");
  });
});
