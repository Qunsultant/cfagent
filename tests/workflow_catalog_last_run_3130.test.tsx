/** @vitest-environment jsdom */
/**
 * Issue #3130 (#3069 S4) - the catalog joins each workflow to its family's
 * most recent run so a stage shows its last outcome next to its contract.
 * A stage with no row renders "never attempted"; a failed load leaves the
 * contract intact.
 */
import { describe, expect, it, afterEach, beforeEach, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { WorkflowCatalogPanel } from "../src/client/WorkflowCatalogPanel";
import type { WorkflowRun } from "../src/supra/supraflo/core/workflowRuns";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const realFetch = globalThis.fetch;
let container: HTMLDivElement;
let root: Root;

function run(over: Partial<WorkflowRun> = {}): WorkflowRun {
  return {
    id: "chain-1",
    runId: "chain-1",
    workflow: "Stock screening workflow",
    family: "stock",
    title: "Stock screen - NASDAQ100",
    source: "job-chain",
    trigger: "scheduled",
    triggerDetail: "Scheduled",
    triggeredBy: null,
    status: "completed",
    startedAt: "2026-11-04T00:00:00.000Z",
    finishedAt: "2026-11-04T00:01:00.000Z",
    durationMs: 60000,
    stageCount: 2,
    completedStages: 1,
    failedStages: 1,
    stages: [
      {
        key: "job-feed",
        order: 1,
        stage: "feed",
        label: "Feed",
        status: "completed",
        recordedBy: "job",
        startedAt: "2026-11-04T00:00:00.000Z",
        finishedAt: "2026-11-04T00:00:30.000Z",
        durationMs: 30000,
        detail: null,
        reason: null,
        error: null,
        capability: null,
        jobKind: null,
        channel: null,
        input: null,
        output: null,
      } as never,
      {
        key: "job-generate",
        order: 2,
        stage: "generate",
        label: "Generate",
        status: "failed",
        recordedBy: "job",
        startedAt: null,
        finishedAt: null,
        durationMs: null,
        detail: null,
        reason: null,
        error: "boom",
        capability: null,
        jobKind: null,
        channel: null,
        input: null,
        output: null,
      } as never,
    ],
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

async function renderWith(payload: unknown, ok = true) {
  globalThis.fetch = vi.fn(async () =>
    ok ? Response.json(payload) : Response.json({ error: "boom" }, { status: 500 }),
  ) as never;
  root = createRoot(container);
  await act(async () => {
    root.render(<WorkflowCatalogPanel />);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  container.remove();
  globalThis.fetch = realFetch;
});

describe("catalog last-run column (#3130)", () => {
  it("shows the family's latest run and its per-stage status", async () => {
    await renderWith({ runs: [run()] });
    const text = container.textContent ?? "";
    expect(text).toContain("Last run:");
    expect(text).toContain("chain-1");
    expect(text).toContain("completed"); // feed
    expect(text).toContain("failed"); // generate -> analysis
    expect(text).toContain("never attempted"); // stages with no row
  });

  it("says 'no run recorded' when the family has no run", async () => {
    await renderWith({ runs: [] });
    expect(container.textContent).toContain("no run recorded");
  });

  it("keeps the stage contract when the run state cannot be loaded", async () => {
    await renderWith({ error: "boom" }, false);
    const text = container.textContent ?? "";
    expect(text).toContain("Run state unavailable");
    expect(text).toContain("Delivery:");
    expect(text).toContain("Feed (quotes)");
  });

  it("shows the recorded detail, error and window for each stage of that run", async () => {
    await renderWith({
      runs: [
        run({
          stages: [
            {
              key: "job-feed",
              order: 1,
              stage: "feed",
              label: "Feed",
              status: "completed",
              recordedBy: "job",
              startedAt: "2026-11-04T00:00:00.000Z",
              finishedAt: "2026-11-04T00:00:30.000Z",
              durationMs: 30000,
              detail: "NASDAQ listings fetched (5,012 symbols)",
              reason: null,
              error: null,
              capability: "marketdata.feed",
              jobKind: "main",
              channel: null,
              input: { universe: "NASDAQ100" },
              output: { pdfKey: "stocks/report.pdf", matchedCount: 12 },
            } as never,
          ],
        }),
      ],
    });
    const text = container.textContent ?? "";
    expect(text).toContain("Stage detail (last run)");
    expect(text).toContain("NASDAQ listings fetched");
    expect(text).toContain("marketdata");
    expect(text).toContain("pdfKey");
  });

  it("states plainly when a stage has no detail or did not run", async () => {
    await renderWith({ runs: [] });
    expect(container.textContent).toContain("Run the workflow to see stage detail.");
  });

  it("maps the run's generate verb onto the catalog's analysis stage", async () => {
    await renderWith({ runs: [run()] });
    // The stock card is the one with a run; its analysis row must carry the
    // failed generate status, not a phantom "never attempted".
    const analysisRows = [...container.querySelectorAll("tr")].filter((tr) =>
      (tr.querySelector("strong")?.textContent ?? "").startsWith("Analysis"),
    );
    expect(analysisRows.length).toBeGreaterThan(0);
    expect(analysisRows.some((tr) => (tr.textContent ?? "").includes("failed"))).toBe(true);
  });
});
