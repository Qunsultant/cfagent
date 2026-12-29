// @vitest-environment jsdom
/**
 * Issue #3810 — the runs panel distinguishes "none" from
 * "not recorded":
 *  - a run whose trigger is a non-scheduled origin (agent / manual /
 *    webhook) and which carries no schedule shows "Not scheduled",
 *    not "Not recorded";
 *  - a run whose trigger is unknown and which carries no schedule
 *    still shows "Not recorded" (data that should exist is missing);
 *  - a run that produced no documents and no artifacts renders
 *    "None" in the document cells — a tool run's empty cells are
 *    none-produced, not missing data;
 *  - a recorded document failure still renders as a failure badge.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { WorkflowRunsPanel, RunDetail } from "../src/client/WorkflowRunsPanel";
import type { WorkflowRun } from "../src/supra/supraflo/core/workflowRuns";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function run(over: Partial<WorkflowRun> = {}): WorkflowRun {
  return {
    id: "chain-1",
    runId: "chain-1",
    workflow: "Tool run",
    family: "tool",
    title: "MCP: mcp_flo_run_pipeline_chain",
    source: "job-chain",
    trigger: "agent",
    triggerDetail: "Agent — recorded by spr9s",
    triggeredBy: "spr9s",
    status: "running",
    lifecycle: "in-progress",
    startedAt: "2026-11-08T21:14:18.000Z",
    finishedAt: null,
    durationMs: null,
    stageCount: 1,
    completedStages: 0,
    failedStages: 0,
    stages: [
      {
        key: "mcp-1",
        order: 1,
        stage: "mcp_flo_run_pipeline_chain",
        label: "MCP: mcp_flo_run_pipeline_chain",
        status: "running",
        recordedBy: "job",
        startedAt: "2026-11-08T21:14:18.000Z",
        finishedAt: null,
        durationMs: null,
        detail: "MCP: mcp_flo_run_pipeline_chain",
        reason: null,
        error: null,
        capability: "mcp.tool",
        jobKind: "main",
        channel: null,
        input: { toolName: "mcp_flo_run_pipeline_chain" },
        output: null,
      },
    ],
    inputs: { toolName: "mcp_flo_run_pipeline_chain" },
    outputs: {},
    artifacts: [],
    deliveryStates: {},
    error: null,
    fanoutCapReason: null,
    resumedSkippedUnits: [],
    ...over,
  };
}

const realFetch = globalThis.fetch;
let container: HTMLDivElement;
let root: Root;
let payload: unknown = { count: 0, runs: [] };
let status = 200;

function stubFetch() {
  globalThis.fetch = vi.fn(async () => {
    if (status !== 200) return Response.json({ error: "boom" }, { status });
    return Response.json(payload);
  });
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function renderPanel() {
  root = createRoot(container);
  await act(async () => {
    root.render(<WorkflowRunsPanel />);
  });
  await flush();
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  status = 200;
  stubFetch();
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  container.remove();
  globalThis.fetch = realFetch;
});

describe("WorkflowRunsPanel provenance (#3810)", () => {
  it("shows Not scheduled for an agent-triggered run with no schedule", async () => {
    payload = { count: 1, runs: [run({ trigger: "agent", schedule: null })] };
    await renderPanel();
    const text = container.textContent ?? "";
    expect(text).toContain("Agent");
    expect(text).toContain("Not scheduled");
    // The row itself carries no "Not recorded" — the filter
    // dropdowns do list it as an option, so scope the negative
    // assertion to the rendered row.
    const row = container.querySelector("tbody tr");
    expect(row?.textContent ?? "").not.toContain("Not recorded");
  });

  it("shows Not recorded for an unknown-trigger run with no schedule", async () => {
    payload = {
      count: 1,
      runs: [
        run({
          trigger: "unknown",
          triggerDetail: "Not recorded by the source",
          schedule: null,
        }),
      ],
    };
    await renderPanel();
    const text = container.textContent ?? "";
    expect(text).toContain("Not recorded");
  });

  it("shows the schedule identity for a scheduled run", async () => {
    payload = {
      count: 1,
      runs: [
        run({
          trigger: "scheduled",
          triggerDetail: "Scheduled — recorded on the run's job tree",
          schedule: {
            mechanism: "agent-scheduler",
            identity: "goal-7",
            reason: null,
            nextFiringAt: null,
            delaySeconds: null,
          },
        }),
      ],
    };
    await renderPanel();
    const text = container.textContent ?? "";
    expect(text).toContain("goal-7");
  });

  it("renders None in the document cells for a tool run that produced nothing", async () => {
    payload = { count: 1, runs: [run({ documents: null, artifacts: [] })] };
    await renderPanel();
    const text = container.textContent ?? "";
    expect(text).toContain("None");
  });

  it("still renders a recorded document failure as a failure badge", async () => {
    payload = {
      count: 1,
      runs: [
        run({
          family: "stock",
          documents: {
            reportId: "rep-1",
            family: "stock",
            pdfUrl: null,
            pdfStatus: "failed",
            pdfError: "render failed",
            xlsxUrl: null,
            xlsxStatus: null,
            xlsxError: null,
            csvUrl: null,
            csvStatus: null,
            csvError: null,
          },
        }),
      ],
    };
    await renderPanel();
    const text = container.textContent ?? "";
    expect(text).toContain("failed");
  });
});
describe("chain bulk retry affordance (#4416)", () => {
  it("offers Retry failed shards on a failed job-chain run and calls the bulk endpoint", async () => {
    const calls: Array<{ url: string; method?: string }> = [];
    payload = { count: 1, runs: [run({ status: "failed" })] };
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method });
      if (url.includes("/api/job-chains/chain-1/retry")) {
        return Response.json({
          success: true,
          retried: ["a", "b"],
          untouched: 3,
          failures: [],
        });
      }
      return Response.json(payload);
    });
    root = createRoot(container);
    await act(async () => {
      root.render(<RunDetail run={run({ status: "failed" })} />);
    });
    await flush();
    const retry = [...container.querySelectorAll("button")].find((button) =>
      (button.textContent ?? "").includes("Retry failed shards"),
    );
    expect(retry).toBeTruthy();
    await act(async () => {
      retry!.click();
    });
    await flush();
    expect(
      calls.some(
        (call) => call.url.includes("/api/job-chains/chain-1/retry") && call.method === "POST",
      ),
    ).toBe(true);
    expect(container.textContent ?? "").toContain("Retried 2 failed shards");
  });
});
describe("single-job retry affordance (#5242)", () => {
  // A failed single async-job run (e.g. an orphaned MCP tool run): the run
  // id IS the job id, and its one stage stands for that same job.
  const singleJobRun = (over: Partial<WorkflowRun> = {}): WorkflowRun => {
    const base = run({ status: "failed", id: "job-1", runId: "job-1" });
    return {
      ...base,
      stages: [
        {
          ...base.stages[0],
          key: "job-1",
          jobId: "job-1",
          stage: "mcp.tool",
          label: "MCP: broker_account_binding",
          status: "failed",
          capability: "mcp.tool",
          input: { toolName: "broker_account_binding" },
        },
      ],
      ...over,
    };
  };

  it("offers Retry job on a failed single-job run and calls the single-job endpoint", async () => {
    const calls: Array<{ url: string; method?: string }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method });
      if (url.includes("/api/jobs/job-1/retry")) {
        return Response.json({
          success: true,
          jobId: "job-2",
          status: "queued",
          statusUrl: "/api/jobs/job-2",
        });
      }
      return Response.json(payload);
    });
    root = createRoot(container);
    await act(async () => {
      root.render(<RunDetail run={singleJobRun()} />);
    });
    await flush();
    const buttons = [...container.querySelectorAll("button")].map(
      (button) => button.textContent ?? "",
    );
    expect(buttons.some((text) => text.includes("Retry job"))).toBe(true);
    expect(buttons.some((text) => text.includes("Retry failed shards"))).toBe(false);
    const retry = [...container.querySelectorAll("button")].find((button) =>
      (button.textContent ?? "").includes("Retry job"),
    );
    await act(async () => {
      retry!.click();
    });
    await flush();
    expect(
      calls.some((call) => call.url.includes("/api/jobs/job-1/retry") && call.method === "POST"),
    ).toBe(true);
    expect(container.textContent ?? "").toContain("job-2");
  });

  it("does not offer Retry job on a failed chain run", async () => {
    root = createRoot(container);
    await act(async () => {
      root.render(<RunDetail run={run({ status: "failed" })} />);
    });
    await flush();
    const buttons = [...container.querySelectorAll("button")].map(
      (button) => button.textContent ?? "",
    );
    expect(buttons.some((text) => text.includes("Retry failed shards"))).toBe(true);
    expect(buttons.some((text) => text.includes("Retry job"))).toBe(false);
  });

  it("does not offer Retry job on a running single-job run", async () => {
    root = createRoot(container);
    await act(async () => {
      root.render(<RunDetail run={singleJobRun({ status: "running" })} />);
    });
    await flush();
    const buttons = [...container.querySelectorAll("button")].map(
      (button) => button.textContent ?? "",
    );
    expect(buttons.some((text) => text.includes("Retry job"))).toBe(false);
  });
});
describe("stranded chain surface (#4419)", () => {
  it("shows the stranded notice when the chain has no downstream planned", async () => {
    root = createRoot(container);
    await act(async () => {
      root.render(<RunDetail run={run({ status: "failed", stranded: true })} />);
    });
    await flush();
    expect(container.textContent ?? "").toContain("Stranded chain");
  });
});

describe("per-stage last activity (#4418)", () => {
  it("renders the preserved last activity for a stage", async () => {
    root = createRoot(container);
    const base = run({ status: "failed" });
    const stage = {
      ...base.stages[0],
      lastActivityAt: "2026-11-08T21:20:00.000Z",
    };
    await act(async () => {
      root.render(<RunDetail run={{ ...base, stages: [stage] }} />);
    });
    await flush();
    expect(container.textContent ?? "").toContain("Last activity 2026-11-08T21:20:00.000Z");
  });
});
describe("per-shard attempt history surface (#4417)", () => {
  it("renders the attempt count with each attempt's error", async () => {
    root = createRoot(container);
    const base = run({ status: "failed" });
    const stage = {
      ...base.stages[0],
      attempts: [
        { attempt: 1, error: "timeout", at: "2026-11-08T21:14:20.000Z" },
        { attempt: 2, error: "upstream 500", at: "2026-11-08T21:14:22.000Z" },
      ],
    };
    await act(async () => {
      root.render(<RunDetail run={{ ...base, stages: [stage] }} />);
    });
    await flush();
    const text = container.textContent ?? "";
    expect(text).toContain("Attempts 2");
    expect(text).toContain("#1 timeout");
    expect(text).toContain("#2 upstream 500");
  });
});

describe("retry lineage surface (#4421)", () => {
  it("renders the job id and a retry link to the original row", async () => {
    root = createRoot(container);
    const base = run({ status: "queued" });
    const retryRow = {
      ...base.stages[0],
      jobId: "shard-retry-1",
      retryOf: "shard-original-1",
    };
    await act(async () => {
      root.render(<RunDetail run={{ ...base, stages: [retryRow] }} />);
    });
    await flush();
    const text = container.textContent ?? "";
    expect(text).toContain("shard-retry-1");
    expect(text).toContain("Retry of");
    const link = container.querySelector('a[href="#stage-shard-original-1"]');
    expect(link?.textContent).toBe("shard-original-1");
  });

  it("renders no retry marker on an original shard", async () => {
    root = createRoot(container);
    const base = run({ status: "completed" });
    const originalRow = {
      ...base.stages[0],
      jobId: "shard-original-1",
      retryOf: null,
    };
    await act(async () => {
      root.render(<RunDetail run={{ ...base, stages: [originalRow] }} />);
    });
    await flush();
    const text = container.textContent ?? "";
    expect(text).toContain("shard-original-1");
    expect(text).not.toContain("Retry of");
    expect(container.querySelector('a[href^="#stage-"]')).toBeNull();
  });
});
