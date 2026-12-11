/** @vitest-environment jsdom */
/**
 * #3530 feed status, re-homed #7523 to Workflows Jobs uniform columns.
 * Honest changes: provider-not-configured / no-job provider states were
 * Data Providers provider-row facts, not job rows — a jobless provider
 * has no job row here (provider config stays on Data Providers); run
 * outcomes come from the one door route, coded errors on the row.
 */
import { describe, it, expect, afterEach } from "vitest";
import { act } from "react";
import { jobRow, renderJobs, cleanupJobs, calls } from "./workflowJobsHarness7523";
afterEach(cleanupJobs);
const run=(status:string,over={})=>({status,finishedAt:"2026-12-11T12:00:00.000Z",requested:101,received:101,codedError:null,descriptor:null,...over});
describe("feed status on Workflows (#3530, #7523)", () => {
  it("never-run visible with Run", async () => { const c=await renderJobs([jobRow({state:"never-run"})]);
    expect(c.textContent).toContain("Never run"); expect(c.textContent).toContain("No persisted output yet"); expect(c.textContent).toContain("Run"); });
  it("ready fresh: counts, age, no STALE", async () => { const c=await renderJobs([jobRow({lastRun:run("completed"),output:{rowsPersisted:101,asOf:null,ageSeconds:300,stale:false}})]);
    expect(c.textContent).toContain("101/101 rows"); expect(c.textContent).toContain("101 rows persisted"); expect(c.textContent).not.toContain("STALE"); });
  it("stale marked STALE", async () => { const c=await renderJobs([jobRow({lastRun:run("completed"),output:{rowsPersisted:101,asOf:null,ageSeconds:99999,stale:true}})]);
    expect(c.textContent).toContain("STALE"); });
  it("failed last run shows stable code", async () => { const c=await renderJobs([jobRow({state:"failed",lastRun:run("failed",{received:0,codedError:"FEED_PROVIDER_UNAVAILABLE"})})]);
    expect(c.textContent).toContain("FEED_PROVIDER_UNAVAILABLE"); expect(c.textContent).toContain("Retry"); });
  it("partial never completed", async () => { const c=await renderJobs([jobRow({lastRun:run("partial",{received:50})})]);
    expect(c.textContent).toContain("partial"); expect(c.textContent).toContain("50/101 rows"); });
  it("Run posts the one door route with typed body", async () => {
    const c=await renderJobs([jobRow()]);
    const btn=[...c.querySelectorAll("button")].find(b=>b.textContent==="Run")!;
    await act(async()=>{ btn.click(); });
    const runNow=[...document.querySelectorAll("button")].find(b=>b.textContent==="Run now")!;
    await act(async()=>{ runNow.click(); await new Promise(r=>setTimeout(r,30)); });
    const post=calls.find(x=>x.method==="POST");
    expect(post?.url).toContain("/api/workflow-runs/run");
    expect(JSON.parse(post!.body!)).toEqual({jobId:"yahoo-nasdaq100-quotes"});
  });
});
