/** @vitest-environment jsdom */
/**
 * Issue #6926 — the run ledger shows one row per job, and that row
 * is the job's LATEST run.
 *
 * The Schedules run ledger showed the two FAILED E*TRADE feed jobs as
 * "success": the table collapsed each job to one row, but the collapse
 * kept the LAST row per jobId on a newest-first list — the OLDEST run
 * (e.g. a fold row created by an early completed fold) — instead of
 * the latest run. A job whose latest runs failed therefore still
 * showed the stale "success" of its earliest row in the window.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import { ScheduleRunLedgerPanel } from "../src/client/ScheduleRunLedgerPanel.deprecated";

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
      if (url.includes("/api/ledger/runs")) {
        return new Response(JSON.stringify({ runs: rows }), { status: 200 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    },
  );
}

function bodyText(): string {
  return (container!.textContent ?? "").replace(/\s+/g, " ");
}

const OLD_SUCCESS = {
  system: "orchestrator-schedule",
  jobId: "etrade-nasdaq100-quotes",
  operation: "feed",
  started: "2026-11-20T10:00:00.000Z",
  finished: "2026-11-20T10:00:30.000Z",
  outcome: "success",
  triggeredBy: "manual",
  trigger: "manual",
  scheduleId: null,
  asyncJobId: null,
  workflowId: null,
  descriptor: "Captured 101 quotes",
};

const NEW_FAILURE = {
  system: "orchestrator-schedule",
  jobId: "etrade-nasdaq100-quotes",
  operation: "feed",
  started: "2026-11-30T11:19:00.000Z",
  finished: "2026-11-30T11:19:30.000Z",
  outcome: "failure",
  triggeredBy: "manual",
  trigger: "manual",
  scheduleId: null,
  asyncJobId: null,
  workflowId: null,
  error: "FEED_FETCH_FAILED: 101 requested, 0 received",
};

describe("run ledger newest row per job (#6926)", () => {
  it("shows the latest run's failure, not the oldest run's success", async () => {
    // Newest-first, as the server returns it.
    ledgerStub([NEW_FAILURE, OLD_SUCCESS]);
    await render(<ScheduleRunLedgerPanel kind="all" />);
    await settle();
    await settle();
    const text = bodyText();
    // One row for the job: the job id appears once (its Job cell).
    expect(text.match(/etrade-nasdaq100-quotes/g)?.length).toBe(1);
    // The shown row is the latest run: its failure error is visible…
    expect(text).toContain("FEED_FETCH_FAILED: 101 requested, 0 received");
    // …and the stale success row's descriptor is not.
    expect(text).not.toContain("Captured 101 quotes");
  });

  it("a success row carrying a failure error reads as failure", async () => {
    // The contradictory row itself (success + error) is corrected on
    // the read: the table shows failure, never the stored success.
    ledgerStub([
      {
        ...NEW_FAILURE,
        outcome: "success",
        started: "2026-11-30T11:19:00.000Z",
      },
    ]);
    await render(<ScheduleRunLedgerPanel kind="all" />);
    await settle();
    await settle();
    const text = bodyText();
    expect(text).toContain("FEED_FETCH_FAILED: 101 requested, 0 received");
    expect(text).toContain("failure");
  });
});
