/** @vitest-environment jsdom */
/** #3530 schedule status read-only, re-homed #7523 to Workflows Jobs; controls live only in SupraTik. */
import { describe, it, expect, afterEach } from "vitest";
import { jobRow, renderJobs, cleanupJobs } from "./workflowJobsHarness7523";
afterEach(cleanupJobs);
describe("feed job schedule status, read-only (#3530; #7523 SupraTik only)", () => {
  it("renders stored schedule + next run, no controls", async () => {
    const c = await renderJobs([jobRow({ schedule:{enabled:true,interval:"30m",cron:null}, nextScheduledRun:"2026-12-11T13:00:00.000Z" })]);
    expect(c.textContent).toContain("enabled · 30m"); expect(c.textContent).toContain("Next run");
    expect(c.textContent).not.toContain("Enable schedule");
  });
  it("no stored schedule renders unknown", async () => {
    const c = await renderJobs([jobRow()]); expect(c.textContent).toContain("Schedule: unknown");
  });
  it("disabled renders disabled, no Enable here", async () => {
    const c = await renderJobs([jobRow({ schedule:{enabled:false,interval:null,cron:null} })]);
    expect(c.textContent).toContain("disabled");
  });
});
