/** @vitest-environment jsdom */
/**
 * Issue #6048 / #7523 — feeds are a family filter in the one Jobs
 * view (WorkflowJobsPanel), never a page and never a job-id pattern:
 * family membership is the catalogue-declared `family` field, the
 * family list is derived from the seeded jobs (sorted), and selecting
 * a family shows only that family's jobs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { WorkflowJobsPanel, type WorkflowJobRow } from "../src/client/WorkflowJobsPanel";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function job(over: Partial<WorkflowJobRow> & Pick<WorkflowJobRow, "jobId" | "family">): WorkflowJobRow {
  return {
    name: over.jobId,
    providerId: "source-a",
    dataset: "quotes",
    runInputs: [],
    consumers: [],
    universeLabel: null,
    state: "completed",
    stuck: false,
    runStartedAt: null,
    currentRunId: null,
    lastRun: null,
    output: null,
    schedule: null,
    nextScheduledRun: null,
    chain: null,
    ...over,
  };
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  vi.unstubAllGlobals();
});

async function renderJobs(jobs: WorkflowJobRow[]): Promise<void> {
  (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(
    async (input: unknown) => {
      const url = String(input);
      if (url.includes("/api/workflow-runs/catalogue")) {
        return new Response(JSON.stringify({ count: jobs.length, jobs }), { status: 200 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    },
  );
  await act(async () => {
    root = createRoot(container!);
    root.render(<WorkflowJobsPanel />);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function familyPills(): string[] {
  const group = container!.querySelector('[aria-label="Filter jobs by family"]');
  return Array.from(group?.querySelectorAll('[role="radio"]') ?? []).map(
    (b) => (b.textContent ?? "").trim(),
  );
}

async function selectFamily(label: string): Promise<void> {
  const group = container!.querySelector('[aria-label="Filter jobs by family"]');
  const pill = Array.from(group?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? []).find(
    (b) => (b.textContent ?? "").trim() === label,
  );
  expect(pill).toBeDefined();
  await act(async () => {
    pill!.click();
  });
}

function bodyText(): string {
  return (container!.textContent ?? "").replace(/\s+/g, " ");
}

describe("issue #6048 — the stored-index feed family projection", () => {
  it("keeps only jobs the catalog marks with the family", async () => {
    await renderJobs([
      job({ jobId: "quotes-alpha", family: "feed" }),
      job({ jobId: "quotes-wide", family: "stock" }),
      job({ jobId: "quotes-beta", family: "feed", providerId: "source-b" }),
    ]);
    await selectFamily("Feeds");
    const text = bodyText();
    expect(text).toContain("quotes-alpha");
    expect(text).toContain("quotes-beta");
    expect(text).not.toContain("quotes-wide");
    expect(text).toContain("2 of 3 jobs");
  });

  it("does not invent family membership from a job id pattern", async () => {
    await renderJobs([
      job({ jobId: "quotes-alpha", family: "stock" }),
      job({ jobId: "sentiment-alpha", family: "feed" }),
    ]);
    await selectFamily("Feeds");
    const text = bodyText();
    expect(text).toContain("sentiment-alpha");
    expect(text).not.toContain("quotes-alpha");
  });

  it("sorts by job id so the table is stable across provider order", async () => {
    await renderJobs([
      job({ jobId: "universe-alpha", family: "stock" }),
      job({ jobId: "sentiment-alpha", family: "feed" }),
      job({ jobId: "goal-alpha", family: "goal" }),
    ]);
    expect(familyPills()).toEqual(["All jobs", "Feeds", "goal", "stock"]);
  });
});
