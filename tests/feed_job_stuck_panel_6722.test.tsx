/** @vitest-environment jsdom */
/** #6722 stuck rendering, re-homed #7523: the one surface is Workflows Jobs (Feeds/Data Providers job badges are gone). State stays running, so Cancel shows. */
import { describe, it, expect, afterEach } from "vitest";
import { jobRow, renderJobs, cleanupJobs } from "./workflowJobsHarness7523";
afterEach(cleanupJobs);
describe("#6722 stuck job on Workflows", () => {
  it("stuck running job shows Stuck age + Cancel; idle job unchanged", async () => {
    const c = await renderJobs([
      jobRow({ jobId:"stuck-job", state:"running", stuck:true, currentRunId:"r1", runStartedAt:new Date(Date.now()-45*60000).toISOString() }),
      jobRow({ jobId:"idle-job", state:"idle" }),
    ]);
    expect(c.textContent).toContain("Stuck — running 45m old");
    expect(c.textContent).toContain("Cancel");
    expect(c.textContent).toContain("idle");
  });
});
