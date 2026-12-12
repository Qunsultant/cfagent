/** @vitest-environment jsdom */
/**
 * #7523 pin-failure RCA — the feedsrc chain card (#3540) re-homed
 * losslessly: a pipe:* chain is an ordinary Workflows Jobs row whose
 * Stages column carries the per-stage states, the frontier and its
 * error (also for a never-run chain), and whose frontier-stage
 * controls post the stage verbs to the one control door.
 */
import { describe, it, expect, afterEach } from "vitest";
import { act } from "react";
import { jobRow, renderJobs, cleanupJobs, calls } from "./workflowJobsHarness7523";
afterEach(cleanupJobs);

const chain = {
  label: "feedsrc — Yahoo Finance quotes",
  stages: [
    { stage: "feed", jobId: "yahoo-nasdaq100-quotes", status: "completed", error: null },
    { stage: "enrich", jobId: "yahoo-nasdaq100-quotes-enrich", status: "running", error: "enrich slow" },
    { stage: "analyze", jobId: "yahoo-nasdaq100-quotes-enrich-analyze", status: "not-run", error: null },
    { stage: "generate", jobId: "g", status: "not-run", error: null },
    { stage: "deliver", jobId: "d", status: "not-run", error: null },
  ],
  frontier: "enrich",
  lastError: null,
  lastRunTrigger: "manual",
  lastRunKind: "pipeline",
};

describe("#7523 feedsrc chain on Workflows Jobs", () => {
  it("stages, frontier, errors, trigger/kind render; frontier pause posts stage_pause to the one door", async () => {
    const c = await renderJobs([
      jobRow({
        jobId: "pipe:yahoo-nasdaq100-quotes",
        name: "feedsrc — yahoo quotes (Nasdaq-100)",
        state: "running",
        currentRunId: "r1",
        lastRun: { status: "failed", finishedAt: "2026-12-11T12:00:00.000Z", requested: null, received: null, codedError: null, descriptor: null },
        nextScheduledRun: "2026-12-12T12:00:00.000Z",
        chain,
      }),
      jobRow({ jobId: "plain-job", name: "Plain", family: "ops", providerId: null, dataset: null }),
    ]);
    expect(c.textContent).toContain("feedsrc — Yahoo Finance quotes");
    expect(c.textContent).toContain("feed: completed · enrich: running");
    expect(c.textContent).toContain("Frontier: enrich");
    expect(c.textContent).toContain("enrich slow");
    expect(c.textContent).toContain("manual · pipeline");
    expect(c.textContent).toContain("Per run, in Runs detail");
    const pause = [...c.querySelectorAll("button")].find((b) => b.textContent === "Pause enrich");
    expect(pause, "frontier stage pause").toBeTruthy();
    expect([...c.querySelectorAll("button")].some((b) => b.textContent === "Cancel enrich")).toBe(true);
    await act(async () => { pause!.click(); await new Promise((r) => setTimeout(r, 30)); });
    const post = calls.find((x) => x.url.includes("/api/workflow-runs/control") && x.method === "POST");
    expect(JSON.parse(post!.body!)).toEqual({
      jobId: "pipe:yahoo-nasdaq100-quotes", action: "stage_pause", stage: "enrich",
    });
    expect(c.textContent).toContain('feedsrc chain "pipe:yahoo-nasdaq100-quotes" stage_pause (enrich)');
  });

  it("a never-run chain still shows its frontier, with no stage controls for a not-run frontier", async () => {
    const c = await renderJobs([
      jobRow({
        jobId: "pipe:alpaca-nasdaq100-quotes",
        name: "feedsrc — alpaca quotes (Nasdaq-100)",
        state: "never-run",
        chain: { ...chain, frontier: "feed", lastRunTrigger: null, lastRunKind: null,
          stages: chain.stages.map((s) => ({ ...s, status: "not-run", error: null })) },
      }),
    ]);
    expect(c.textContent).toContain("Never run");
    expect(c.textContent).toContain("Frontier: feed");
    expect([...c.querySelectorAll("button")].some((b) => /^(Pause|Resume|Cancel) feed$/.test(b.textContent ?? ""))).toBe(false);
  });
});
