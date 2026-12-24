// @vitest-environment node
/**
 * #7523 — one run place, one ledger (owner 2026-12-11).
 * Pins: no Feeds page/route/nav; one ledger surface; feed execution
 * from UX only through the Workflows door; deep links preserved;
 * family/job/schedule filters on the canonical read; never-ran jobs
 * carry uniform status columns in the catalogue shape.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DATA_HUB_VIEWS } from "../src/client/dataHubView";
import {
  legacySchedulesRedirect,
  SCHEDULES_HOME_VIEWS,
} from "../src/client/schedulesHomeView";
import {
  filterWorkflowRuns,
  runFromJobRunRecord,
} from "../src/supra/supraflo/core/workflowRuns";
import { FEED_JOB_SEEDS } from "../src/supra/supratap/seeds/feedJobs";

const read = (p: string) => readFileSync(p, "utf8");
function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const clientTsx = walk("src/client").filter(
  (p) => p.endsWith(".tsx") && !p.includes(".deprecated."),
);

describe("#7523 one run place", () => {
  it("no Feeds page, view, nav entry, or deep link", () => {
    expect(DATA_HUB_VIEWS).not.toContain("feeds");
    expect(read("src/client/DataHubHome.tsx")).not.toContain("FeedsPanel");
    expect(read("src/supra/supraexp/config/nav-config.json")).not.toContain("view=feeds");
    expect(read("src/client/deepLinks.generated.ts")).not.toContain("data-hub:feeds");
    expect(legacySchedulesRedirect("?tab=data-hub&view=feeds")).toEqual({
      tab: "workflow-runs", view: "jobs", params: { family: "feed" },
    });
  });

  it("one ledger surface: Schedules has no runs view; only WorkflowRunsPanel renders the ledger", () => {
    expect(SCHEDULES_HOME_VIEWS).not.toContain("runs");
    expect(read("src/client/SchedulesHome.tsx")).not.toContain("WorkflowRunsPanel");
    // #8371: the retired Schedules ledger is archived; the only
    // ledger mount in src/client is WorkflowRunsPanel itself.
    const ledgerMounts = clientTsx.filter((p) =>
      /import \{ WorkflowRunsPanel \}|<WorkflowRunsPanel/.test(read(p)),
    );
    expect(ledgerMounts.sort()).toEqual([
      "src/client/Chat.tsx",
      "src/client/chat/SchedulerCopilotSurface.tsx",
    ]);
    // The chat scheduler embeds the SAME ledger component.
    expect(read("src/client/chat/SchedulerCopilotSurface.tsx")).toContain("WorkflowRunsPanel");
  });

  it("deep links preserved losslessly", () => {
    expect(legacySchedulesRedirect("?tab=schedules&view=runs&run=job-a")).toEqual({
      tab: "workflow-runs", params: { job: "job-a" },
    });
    expect(legacySchedulesRedirect("?tab=schedules&view=ledger&schedule=s1")).toEqual({
      tab: "workflow-runs", params: { scheduleId: "s1" },
    });
    expect(legacySchedulesRedirect("?tab=schedules&view=runs&kind=reports")).toEqual({
      tab: "workflow-runs", params: { reports: "only" },
    });
    expect(legacySchedulesRedirect("?tab=schedules&view=runs&kind=autopilot")).toEqual({
      tab: "workflow-runs", params: { trigger: "autopilot" },
    });
    expect(legacySchedulesRedirect("?tab=schedules&view=runs&kind=options")).toEqual({
      tab: "workflow-runs", params: { family: "options" },
    });
    expect(legacySchedulesRedirect("?tab=workflow-runs")).toBeNull();
  });

  it("no feed job runnable from UX except the Workflows door (client census)", () => {
    const feedRunSeams = /postFeedRun|postFeedJobAction|postEnrichJobAction|postAnalyzeJobAction|postGenerateJobAction|postDeliverJobAction|postPipelineChainAction|postSeedTrigger/;
    const offenders = clientTsx.filter((p) => feedRunSeams.test(read(p)));
    expect(offenders).toEqual([]);
    const doorUsers = clientTsx.filter((p) => read(p).includes("/api/workflow-runs/run"));
    expect(doorUsers).toEqual(["src/client/WorkflowJobsPanel.tsx"]);
    // Schedule trigger surfaces refuse feed schedules.
    expect(read("src/client/ScheduleTriggerPanel.tsx")).toContain('classifyScheduleKind(s) !== "feeds"');
    expect(read("src/client/JobsPanel.tsx")).toContain('classifyScheduleKind(s) === "feeds"');
    // Data Providers: configuration only.
    expect(read("src/client/DataProvidersPanel.tsx")).not.toMatch(/feedJobs|Run now|Feed Jobs/);
  });

  it("ledger: feed D1 rows are family feed with operation/system/summary; filters apply", () => {
    const feedId = FEED_JOB_SEEDS[0]!.jobId;
    const base = {
      started: "2026-12-11T12:00:00.000Z", finished: "2026-12-11T12:01:00.000Z",
      outcome: "success", trigger: "manual", operation: "run", system: "supraflo",
      descriptor: "101 rows", scheduleId: "sched-1",
    };
    const feed = runFromJobRunRecord({ ...base, jobId: feedId } as never);
    const other = runFromJobRunRecord({ ...base, jobId: "some-other-job", scheduleId: "sched-2" } as never);
    expect(feed.family).toBe("feed");
    expect(feed.ledgerOperation).toBe("run");
    expect(feed.ledgerSystem).toBe("supraflo");
    expect(feed.ledgerSummary).toBe("101 rows");
    expect(filterWorkflowRuns([feed, other], { family: "feed" })).toEqual([feed]);
    expect(filterWorkflowRuns([feed, other], { jobId: feedId })).toEqual([feed]);
    expect(filterWorkflowRuns([feed, other], { scheduleId: "sched-2" })).toEqual([other]);
  });

  it("Jobs view status columns are uniform and never-ran jobs are visible", () => {
    const panel = read("src/client/WorkflowJobsPanel.tsx");
    for (const col of ["State", "Last run", "Output", "Schedule", "Actions"]) {
      expect(panel, col).toContain(col);
    }
    expect(panel).toContain("Never run");
    const route = read("src/api/v2/routes/workflowRunDoorRoutes.ts");
    // Catalogue is every seeded definition, not a feed list; a job with
    // no instance is never-run, with null lastRun/output, still listed.
    expect(route).toContain("listPipelineJobs");
    expect(route).toContain("never-run");
    expect(route).toContain("runPipelineJob");
  });
});
